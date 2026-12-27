-- All helpers run as the caller of the function (the owner of place_order).
create schema checkout_private;
revoke all on schema checkout_private from public, anon, authenticated, service_role;

create function checkout_private._compute_order_quote(
  v_subtotal integer, v_main_subtotal integer, v_eligible integer,
  v_coupon public.coupons, p_promotion integer, p_addon integer,
  p_member_points integer, p_use_points boolean,
  out promotion_discount integer, out addon_discount integer,
  out discount integer, out points_used integer, out total integer, out error jsonb
)
language plpgsql
immutable
security invoker
set search_path = public, pg_temp
as $$
declare
  v_base integer;
begin
  promotion_discount := coalesce(p_promotion, 0);
  addon_discount := p_addon;
  v_base := v_subtotal - promotion_discount - addon_discount;
  discount := 0;
  if v_coupon.id is not null then
    if v_main_subtotal < v_coupon.min_subtotal then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID',
        'message', '這張優惠券要消費滿 NT$' || v_coupon.min_subtotal || ' 才能使用');
      return;
    end if;
    if v_eligible = 0 then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '購物車裡沒有這張優惠券適用的商品');
      return;
    end if;
    discount := least(public._coupon_discount(v_coupon.kind, v_coupon.value, v_coupon.max_discount, v_eligible),
      v_base);
  end if;
  -- Apply the existing points cap before the coupon, then cap redemption at the balance.
  select least(q.points_used, v_base - discount) into points_used
    from public._compute_order_quote(v_base, p_member_points, p_use_points) q;
  total := v_base - discount - points_used;
end;
$$;

create function checkout_private._checkout_options(
  p_options jsonb, v_location text,
  out invoice_type text, out carrier text, out tax_id text, out donation_code text,
  out slot_id uuid, out member_coupon_id uuid, out coupon public.coupons, out error jsonb
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_invoice record;
  v_slot public.pickup_slots%rowtype;
  v_slot_id uuid;
  v_mc public.member_coupons%rowtype;
  v_coupon public.coupons%rowtype;
  v_mc_id uuid;
begin
  select * into v_invoice from public._order_invoice(coalesce(p_options, '{}'::jsonb) -> 'invoice');
  if v_invoice.error is not null then
    error := jsonb_build_object('ok', false, 'code', 'INVALID_INVOICE', 'message', v_invoice.error);
    return;
  end if;

  -- Spec 31.7: an optional pickup slot, booked in the same transaction.
  if nullif(coalesce(p_options, '{}'::jsonb) ->> 'slot_id', '') is not null then
    begin
      v_slot_id := (p_options ->> 'slot_id')::uuid;
    exception when invalid_text_representation then
      error := jsonb_build_object('ok', false, 'code', 'SLOT_INVALID', 'message', '請重新選擇取貨時段');
      return;
    end;
    select * into v_slot from public.pickup_slots where id = v_slot_id for update;
    if not found or v_slot.location_id <> v_location or not public._slot_bookable(v_slot.starts_at, now()) then
      error := jsonb_build_object('ok', false, 'code', 'SLOT_INVALID', 'message', '這個取貨時段已無法選擇，請重新選擇');
      return;
    end if;
    if v_slot.booked >= v_slot.capacity then
      error := jsonb_build_object('ok', false, 'code', 'SLOT_FULL', 'message', '這個取貨時段已額滿，請改選其他時段');
      return;
    end if;
  end if;

  -- Spec 21.15: an optional coupon from the member's own wallet, locked so two
  -- orders cannot use it at the same time.
  if nullif(coalesce(p_options, '{}'::jsonb) ->> 'member_coupon_id', '') is not null then
    begin
      v_mc_id := (p_options ->> 'member_coupon_id')::uuid;
    exception when invalid_text_representation then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '找不到這張優惠券');
      return;
    end;
    select * into v_mc from public.member_coupons where id = v_mc_id and member_id = auth.uid() for update;
    if not found then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '找不到這張優惠券');
      return;
    end if;
    select * into v_coupon from public.coupons where id = v_mc.coupon_id;
    if v_mc.status <> 'available' then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '這張優惠券已經使用過了');
      return;
    end if;
    if not v_coupon.is_active or now() < v_coupon.starts_at or now() >= v_coupon.ends_at then
      error := jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '這張優惠券不在使用期間內');
      return;
    end if;
  end if;
  invoice_type := v_invoice.invoice_type;
  carrier := v_invoice.carrier;
  tax_id := v_invoice.tax_id;
  donation_code := v_invoice.donation_code;
  slot_id := v_slot.id;
  member_coupon_id := v_mc.id;
  coupon := v_coupon;
end;
$$;

create function checkout_private._cart_demand(
  p_lines jsonb, p_options jsonb, v_location text, v_coupon public.coupons,
  out need jsonb, out items jsonb, out addons jsonb,
  out subtotal integer, out main_subtotal integer, out eligible integer,
  out addon_discount integer, out error jsonb
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_available integer;
  v_comp record;
  v_pid text;
  v_offer public.addon_offers%rowtype;
  v_has_main boolean := false;
  v_addon_units integer;
begin
  need := '{}'::jsonb;
  items := '[]'::jsonb;
  subtotal := 0;
  eligible := 0;
  addon_discount := 0;

  -- Lock every lot this order can touch up front, in lot order: the lines, what their
  -- bundles hold, the add-ons and any gift on offer. The locks further down then only
  -- repeat these, so two orders never wait for each other whatever the cart order is.
  -- Whether a gift is earned is only known after pricing, so its lot is locked either way:
  -- while a gift promotion runs, orders take turns on that lot until each one commits.
  perform 1 from public.inventory_lots l
    where l.location_id = v_location and l.product_id in (
      select p.id from public.products p where p.slug in (
        select i ->> 'slug' from jsonb_array_elements(p_lines) i
        union all
        select i ->> 'slug' from jsonb_array_elements(coalesce(p_options -> 'addons', '[]'::jsonb)) i)
      union
      select b.product_id from public.bundle_items b join public.products p on p.id = b.bundle_id
        where p.slug in (select i ->> 'slug' from jsonb_array_elements(p_lines) i)
      union
      select gift_product_id from public.promotions
        where gift_product_id is not null and is_active and now() >= starts_at and now() < ends_at)
    order by l.id for update;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    if not found or not v_product.is_active or v_product.status <> 'ready' then
      error := jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE',
        'message', '有商品已下架，請回購物車確認', 'slug', v_line ->> 'slug');
      return;
    end if;
    if exists (select 1 from public.bundle_items where bundle_id = v_product.id) then
      -- US-12.2: a bundle is sellable while every component is; it holds the components.
      perform 1 from public.inventory_lots l join public.bundle_items b on b.product_id = l.product_id
        where b.bundle_id = v_product.id and l.location_id = v_location for update of l;
      select coalesce(min(public._free_at(b.product_id, v_location) / b.qty), 0) into v_available
        from public.bundle_items b where b.bundle_id = v_product.id;
      if v_available < v_qty then
        error := jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
          'message', v_product.name || '的組成商品門市庫存不足，目前剩 ' || v_available || ' 組',
          'slug', v_product.slug, 'remaining', v_available);
        return;
      end if;
      for v_comp in select b.product_id, b.qty from public.bundle_items b where b.bundle_id = v_product.id loop
        need := jsonb_set(need, array[v_comp.product_id::text], to_jsonb(coalesce((need ->> v_comp.product_id::text)::integer, 0) + v_comp.qty * v_qty));
      end loop;
    else
      perform 1 from public.inventory_lots
        where product_id = v_product.id and location_id = v_location for update;
      v_available := public._free_at(v_product.id, v_location);
      if v_available < v_qty then
        error := jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
          'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
          'slug', v_product.slug, 'remaining', v_available);
        return;
      end if;
      need := jsonb_set(need, array[v_product.id::text], to_jsonb(coalesce((need ->> v_product.id::text)::integer, 0) + v_qty));
    end if;
    if not exists (select 1 from public.addon_offers where product_id = v_product.id and is_active) then
      v_has_main := true;
    end if;
    subtotal := subtotal + v_product.price * v_qty;
    items := items || jsonb_build_object('product_id', v_product.id, 'category', v_product.category,
      'amount', v_product.price * v_qty, 'qty', v_qty);
    if v_coupon.id is not null and (v_coupon.category is null or v_coupon.category = v_product.category) then
      eligible := eligible + v_product.price * v_qty;
    end if;
  end loop;

  if subtotal = 0 then
    error := jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
    return;
  end if;
  main_subtotal := subtotal;

  -- US-12.2: checkout add-ons at the add-on price, up to the limit per order; the
  -- rest of the units are charged at the normal price. They need a main product.
  -- The lines of one product are added up first, so they share one limit.
  select coalesce(jsonb_agg(jsonb_build_object('slug', a.slug, 'qty', a.qty) order by a.first), '[]'::jsonb) into addons
    from (
      select i ->> 'slug' as slug, sum((i ->> 'qty')::integer) as qty, min(n) as first
      from jsonb_array_elements(coalesce(p_options -> 'addons', '[]'::jsonb)) with ordinality as x(i, n)
      where (i ->> 'qty')::integer > 0
      group by i ->> 'slug'
    ) a;
  for v_line in select * from jsonb_array_elements(addons) loop
    v_qty := (v_line ->> 'qty')::integer;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select * into v_offer from public.addon_offers where product_id = v_product.id and is_active;
    if v_product.id is null or v_offer.product_id is null or not v_product.is_active or v_product.status <> 'ready' then
      error := jsonb_build_object('ok', false, 'code', 'ADDON_INVALID', 'message', '這項加購已結束，請重新整理', 'slug', v_line ->> 'slug');
      return;
    end if;
    if not v_has_main then
      error := jsonb_build_object('ok', false, 'code', 'ADDON_NEEDS_MAIN', 'message', '加購品要搭配主商品一起買，請先把主商品加入購物車');
      return;
    end if;
    perform 1 from public.inventory_lots where product_id = v_product.id and location_id = v_location for update;
    need := jsonb_set(need, array[v_product.id::text], to_jsonb(coalesce((need ->> v_product.id::text)::integer, 0) + v_qty));
    v_addon_units := least(v_qty, v_offer.max_qty);
    subtotal := subtotal + v_product.price * v_qty;
    addon_discount := addon_discount + greatest(v_product.price - v_offer.addon_price, 0) * v_addon_units;
  end loop;

  -- Every physical product, counted once across plain lines, bundles and add-ons.
  for v_pid in select jsonb_object_keys(need) loop
    v_available := public._free_at(v_pid::uuid, v_location);
    if v_available < (need ->> v_pid)::integer then
      select * into v_product from public.products where id = v_pid::uuid;
      error := jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
        'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
      return;
    end if;
  end loop;
end;
$$;

create function checkout_private._record_items(
  v_order_id uuid, p_lines jsonb, v_addons jsonb
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_offer public.addon_offers%rowtype;
begin
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    insert into public.order_items (order_id, product_id, name, qty, unit_price, components)
      values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price, (
        select jsonb_agg(jsonb_build_object('name', p.name, 'qty', b.qty) order by p.name)
        from public.bundle_items b join public.products p on p.id = b.product_id where b.bundle_id = v_product.id))
      on conflict (order_id, product_id) do update set qty = public.order_items.qty + excluded.qty;
  end loop;
  for v_line in select * from jsonb_array_elements(v_addons) loop
    v_qty := (v_line ->> 'qty')::integer;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select * into v_offer from public.addon_offers where product_id = v_product.id;
    insert into public.order_items (order_id, product_id, name, qty, unit_price, addon_qty)
      values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price, least(v_qty, v_offer.max_qty))
      on conflict (order_id, product_id) do update set qty = public.order_items.qty + excluded.qty, addon_qty = excluded.addon_qty;
  end loop;
end;
$$;

create function checkout_private._reserve_demand(
  v_order_id uuid, v_location text, v_need jsonb,
  p_gift_product_id uuid, p_gift_qty integer
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_pid text;
  v_lot record;
begin
  -- Hold stock per physical product: plain lines, bundle components and add-ons together.
  for v_pid in select jsonb_object_keys(v_need) loop
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_pid::uuid, v_location, (v_need ->> v_pid)::integer)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_order_id, v_lot.lot_id, v_lot.qty);
    end loop;
  end loop;

  if p_gift_product_id is not null then
    insert into public.order_gifts (order_id, product_id, name, qty)
      select v_order_id, p.id, p.name, p_gift_qty from public.products p where p.id = p_gift_product_id;
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(p_gift_product_id, v_location, p_gift_qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_order_id, v_lot.lot_id, v_lot.qty);
    end loop;
  end if;
end;
$$;

revoke execute on all functions in schema checkout_private from public, anon, authenticated, service_role;

create or replace function public.place_order(p_lines jsonb, p_use_points boolean, p_options jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._pickup_location();
  v_cart record;
  v_options record;
  v_quote record;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_promo record;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  select * into v_options from checkout_private._checkout_options(p_options, v_location);
  if v_options.error is not null then return v_options.error; end if;

  perform public._expire_member_points(auth.uid());
  select * into v_member from public.members where id = auth.uid() for update;

  select * into v_cart from checkout_private._cart_demand(p_lines, p_options, v_location, v_options.coupon);
  if v_cart.error is not null then return v_cart.error; end if;

  -- Spec 6.3: the one promotion worth most, applied before the coupon. A gift is given
  -- only from what this order leaves in stock; otherwise the next best promotion applies.
  select * into v_promo from public._best_promotion(v_cart.items, v_cart.need, now(), v_location);
  if v_promo.gift_product_id is not null then
    -- The gift's lots are locked above, unless an admin changed the promotions while this
    -- order waited for its locks. So lock what was picked, then pick again.
    perform 1 from public.inventory_lots
      where product_id = v_promo.gift_product_id and location_id = v_location order by id for update;
    select * into v_promo from public._best_promotion(v_cart.items, v_cart.need, now(), v_location);
  end if;
  select * into v_quote from checkout_private._compute_order_quote(
    v_cart.subtotal, v_cart.main_subtotal, v_cart.eligible, v_options.coupon, v_promo.discount,
    v_cart.addon_discount, v_member.points, p_use_points);
  if v_quote.error is not null then return v_quote.error; end if;

  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, promotion_id, promotion_title, promotion_discount, addon_discount, discount, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code, pickup_slot_id)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_cart.subtotal, v_promo.promotion_id, v_promo.title, v_quote.promotion_discount, v_quote.addon_discount, v_quote.discount, v_quote.points_used,
    v_quote.total, v_location, now() + interval '24 hours',
    v_options.invoice_type, v_options.carrier, v_options.tax_id, v_options.donation_code, v_options.slot_id);
  if v_options.slot_id is not null then
    update public.pickup_slots set booked = booked + 1 where id = v_options.slot_id;
  end if;
  if v_options.member_coupon_id is not null then
    update public.member_coupons set status = 'used', order_id = v_order_id, used_at = now() where id = v_options.member_coupon_id;
  end if;

  perform checkout_private._record_items(v_order_id, p_lines, v_cart.addons);
  perform checkout_private._reserve_demand(v_order_id, v_location, v_cart.need,
    v_promo.gift_product_id, v_promo.gift_qty);

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;
