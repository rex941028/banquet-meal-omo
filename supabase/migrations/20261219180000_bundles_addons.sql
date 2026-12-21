-- US-12.2: bundles and checkout add-ons. Rules mirror lib/bundles/rules.ts; change both together.
--   * A bundle is a product row with bundle_items. Its stock is the smallest
--     floor(free / qty) of its components; ordering one holds the components.
--     The order line keeps the bundle price and a snapshot of its components.
--   * An add-on offer sells a product at the add-on price at checkout, up to
--     max_qty per order; further units are charged at the normal price. An
--     add-on needs at least one main product (a cart line that is not an add-on).
--   * Add-ons do not count towards promotions or coupon thresholds. The saving
--     is orders.addon_discount; points cover 20% of the subtotal after it.

create table public.bundle_items (
  bundle_id uuid not null references public.products (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty integer not null check (qty between 1 and 20),
  primary key (bundle_id, product_id),
  check (bundle_id <> product_id)
);
alter table public.bundle_items enable row level security;
create policy bundle_items_read on public.bundle_items for select using (true);

create table public.addon_offers (
  product_id uuid primary key references public.products (id) on delete cascade,
  addon_price integer not null check (addon_price > 0),
  max_qty integer not null check (max_qty between 1 and 10),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.addon_offers enable row level security;
create policy addon_offers_read on public.addon_offers for select using (is_active or public.is_admin());

alter table public.order_items add column components jsonb;
alter table public.order_items add column addon_qty integer not null default 0 check (addon_qty >= 0);
alter table public.orders add column addon_discount integer not null default 0 check (addon_discount >= 0);
alter table public.orders drop constraint if exists total_matches;
alter table public.orders add constraint total_matches
  check (total = subtotal - promotion_discount - addon_discount - discount - points_used) not valid;

-- Sellable units of one product at one location (expired lots excluded).
create or replace function public._free_at(p_product uuid, p_location text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(coalesce(sum(l.free), 0), 0)::integer from public._inventory_lot_availability(p_product, p_location) l;
$$;

-- Bundles get their stock from their components.
create or replace function public.product_availability()
returns table (product_id uuid, location_id text, available integer)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select l.product_id, l.location_id, sum(l.free)::integer as available
    from public._inventory_lot_availability(null, null) l
    group by l.product_id, l.location_id
  )
  select b.product_id, b.location_id, b.available from base b
  where not exists (select 1 from public.bundle_items x where x.bundle_id = b.product_id)
  union all
  select bi.bundle_id, loc.id, min(greatest(coalesce(base.available, 0), 0) / bi.qty)::integer
  from public.bundle_items bi
  cross join public.locations loc
  left join base on base.product_id = bi.product_id and base.location_id = loc.id
  group by bi.bundle_id, loc.id;
$$;

-- 30.3: a bundle has no lots of its own, so it never raises a stock alert itself.
create or replace function public._stock_alerts(p_now timestamptz)
returns table (kind text, level text, product_id uuid, product_name text, lot_id text, lot_no text, location_id text,
  qty integer, safety_stock integer, expires_on date, days_left integer)
language sql
stable
security definer
set search_path = public
as $$
  with today as (select (p_now at time zone 'Asia/Taipei')::date as d),
  store as (select public._pickup_location() as id),
  sellable as (
    select p.id, p.name, coalesce(s.safety_stock, 3) as safety,
      coalesce((select sum(greatest(l.qty - coalesce((select sum(r.qty) from public.stock_reservations r where r.lot_id = l.id), 0), 0))
        from public.inventory_lots l, today
        where l.product_id = p.id and l.location_id = (select id from store) and l.expires_on >= today.d), 0)::integer as available
    from public.products p
    left join public.product_stock_settings s on s.product_id = p.id
    where p.is_active and p.status = 'ready'
      and not exists (select 1 from public.bundle_items b where b.bundle_id = p.id)
  ),
  low as (
    select 'low_stock'::text as kind, case when available <= 0 then 'out' else 'low' end as level,
      id as product_id, name as product_name, null::text as lot_id, null::text as lot_no, (select id from store) as location_id,
      available as qty, safety as safety_stock, null::date as expires_on, null::integer as days_left
    from sellable where safety > 0 and available < safety
  ),
  lots as (
    select case when l.expires_on < today.d then 'expired' else 'expiring' end as kind,
      case when l.expires_on < today.d then 'expired' when l.expires_on - today.d <= 7 then 'd7' else 'd30' end as level,
      p.id, p.name, l.id as lot_id, l.lot_no, l.location_id, l.qty, null::integer, l.expires_on, (l.expires_on - today.d)::integer
    from public.inventory_lots l
    join public.products p on p.id = l.product_id, today
    where l.qty > 0 and l.expires_on - today.d <= 30
  )
  select * from low union all select * from lots;
$$;

-- Admins set (or pause) the add-on price and limit of a product.
create or replace function public.save_addon_offer(p_slug text, p_price integer, p_max integer, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_product from public.products where slug = p_slug;
  if v_product.id is null then return jsonb_build_object('ok', false, 'message', '找不到這個商品'); end if;
  if exists (select 1 from public.bundle_items where bundle_id = v_product.id) then
    return jsonb_build_object('ok', false, 'message', '組合套餐不能設為加購品');
  end if;
  if p_price is null or p_price <= 0 or p_price >= v_product.price then
    return jsonb_build_object('ok', false, 'message', '加購價要大於 0，且低於原價 NT$' || v_product.price);
  end if;
  if p_max is null or p_max < 1 or p_max > 10 then
    return jsonb_build_object('ok', false, 'message', '每單上限要是 1 到 10');
  end if;
  insert into public.addon_offers (product_id, addon_price, max_qty, is_active) values (v_product.id, p_price, p_max, coalesce(p_active, true))
    on conflict (product_id) do update set addon_price = excluded.addon_price, max_qty = excluded.max_qty,
      is_active = excluded.is_active, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.place_order(p_lines jsonb, p_use_points boolean, p_options jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._pickup_location();
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_available integer;
  v_subtotal integer := 0;
  v_invoice record;
  v_slot public.pickup_slots%rowtype;
  v_slot_id uuid;
  v_mc public.member_coupons%rowtype;
  v_coupon public.coupons%rowtype;
  v_mc_id uuid;
  v_eligible integer := 0;
  v_discount integer := 0;
  v_points integer := 0;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
  v_items jsonb := '[]'::jsonb;
  v_promo record;
  v_promo_discount integer := 0;
  v_gift_free integer;
  v_need jsonb := '{}'::jsonb;
  v_comp record;
  v_pid text;
  v_offer public.addon_offers%rowtype;
  v_has_main boolean := false;
  v_main_subtotal integer := 0;
  v_addon_discount integer := 0;
  v_addon_units integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  select * into v_invoice from public._order_invoice(coalesce(p_options, '{}'::jsonb) -> 'invoice');
  if v_invoice.error is not null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INVOICE', 'message', v_invoice.error);
  end if;

  -- Spec 31.7: an optional pickup slot, booked in the same transaction.
  if nullif(coalesce(p_options, '{}'::jsonb) ->> 'slot_id', '') is not null then
    begin
      v_slot_id := (p_options ->> 'slot_id')::uuid;
    exception when invalid_text_representation then
      return jsonb_build_object('ok', false, 'code', 'SLOT_INVALID', 'message', '請重新選擇取貨時段');
    end;
    select * into v_slot from public.pickup_slots where id = v_slot_id for update;
    if not found or v_slot.location_id <> v_location or not public._slot_bookable(v_slot.starts_at, now()) then
      return jsonb_build_object('ok', false, 'code', 'SLOT_INVALID', 'message', '這個取貨時段已無法選擇，請重新選擇');
    end if;
    if v_slot.booked >= v_slot.capacity then
      return jsonb_build_object('ok', false, 'code', 'SLOT_FULL', 'message', '這個取貨時段已額滿，請改選其他時段');
    end if;
  end if;

  -- Spec 21.15: an optional coupon from the member's own wallet, locked so two
  -- orders cannot use it at the same time.
  if nullif(coalesce(p_options, '{}'::jsonb) ->> 'member_coupon_id', '') is not null then
    begin
      v_mc_id := (p_options ->> 'member_coupon_id')::uuid;
    exception when invalid_text_representation then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '找不到這張優惠券');
    end;
    select * into v_mc from public.member_coupons where id = v_mc_id and member_id = auth.uid() for update;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '找不到這張優惠券');
    end if;
    select * into v_coupon from public.coupons where id = v_mc.coupon_id;
    if v_mc.status <> 'available' then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '這張優惠券已經使用過了');
    end if;
    if not v_coupon.is_active or now() < v_coupon.starts_at or now() >= v_coupon.ends_at then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '這張優惠券不在使用期間內');
    end if;
  end if;

  perform public._expire_member_points(auth.uid());
  select * into v_member from public.members where id = auth.uid() for update;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    if not found or not v_product.is_active or v_product.status <> 'ready' then
      return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE',
        'message', '有商品已下架，請回購物車確認', 'slug', v_line ->> 'slug');
    end if;
    if exists (select 1 from public.bundle_items where bundle_id = v_product.id) then
      -- US-12.2: a bundle is sellable while every component is; it holds the components.
      perform 1 from public.inventory_lots l join public.bundle_items b on b.product_id = l.product_id
        where b.bundle_id = v_product.id and l.location_id = v_location for update of l;
      select coalesce(min(public._free_at(b.product_id, v_location) / b.qty), 0) into v_available
        from public.bundle_items b where b.bundle_id = v_product.id;
      if v_available < v_qty then
        return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
          'message', v_product.name || '的組成商品門市庫存不足，目前剩 ' || v_available || ' 組',
          'slug', v_product.slug, 'remaining', v_available);
      end if;
      for v_comp in select b.product_id, b.qty from public.bundle_items b where b.bundle_id = v_product.id loop
        v_need := jsonb_set(v_need, array[v_comp.product_id::text], to_jsonb(coalesce((v_need ->> v_comp.product_id::text)::integer, 0) + v_comp.qty * v_qty));
      end loop;
    else
      perform 1 from public.inventory_lots
        where product_id = v_product.id and location_id = v_location for update;
      v_available := public._free_at(v_product.id, v_location);
      if v_available < v_qty then
        return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
          'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
          'slug', v_product.slug, 'remaining', v_available);
      end if;
      v_need := jsonb_set(v_need, array[v_product.id::text], to_jsonb(coalesce((v_need ->> v_product.id::text)::integer, 0) + v_qty));
    end if;
    if not exists (select 1 from public.addon_offers where product_id = v_product.id and is_active) then
      v_has_main := true;
    end if;
    v_subtotal := v_subtotal + v_product.price * v_qty;
    v_items := v_items || jsonb_build_object('product_id', v_product.id, 'category', v_product.category,
      'amount', v_product.price * v_qty, 'qty', v_qty);
    if v_coupon.id is not null and (v_coupon.category is null or v_coupon.category = v_product.category) then
      v_eligible := v_eligible + v_product.price * v_qty;
    end if;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  v_main_subtotal := v_subtotal;

  -- US-12.2: checkout add-ons at the add-on price, up to the limit per order; the
  -- rest of the units are charged at the normal price. They need a main product.
  for v_line in select * from jsonb_array_elements(coalesce(p_options -> 'addons', '[]'::jsonb)) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select * into v_offer from public.addon_offers where product_id = v_product.id and is_active;
    if v_product.id is null or v_offer.product_id is null or not v_product.is_active or v_product.status <> 'ready' then
      return jsonb_build_object('ok', false, 'code', 'ADDON_INVALID', 'message', '這項加購已結束，請重新整理', 'slug', v_line ->> 'slug');
    end if;
    if not v_has_main then
      return jsonb_build_object('ok', false, 'code', 'ADDON_NEEDS_MAIN', 'message', '加購品要搭配主商品一起買，請先把主商品加入購物車');
    end if;
    perform 1 from public.inventory_lots where product_id = v_product.id and location_id = v_location for update;
    v_need := jsonb_set(v_need, array[v_product.id::text], to_jsonb(coalesce((v_need ->> v_product.id::text)::integer, 0) + v_qty));
    v_addon_units := least(v_qty, v_offer.max_qty);
    v_subtotal := v_subtotal + v_product.price * v_qty;
    v_addon_discount := v_addon_discount + greatest(v_product.price - v_offer.addon_price, 0) * v_addon_units;
  end loop;

  -- Every physical product, counted once across plain lines, bundles and add-ons.
  for v_pid in select jsonb_object_keys(v_need) loop
    v_available := public._free_at(v_pid::uuid, v_location);
    if v_available < (v_need ->> v_pid)::integer then
      select * into v_product from public.products where id = v_pid::uuid;
      return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
        'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
    end if;
  end loop;

  -- Spec 6.3: the one promotion worth most, applied before the coupon. A gift is
  -- given only while its stock lasts (locked here so two orders cannot take the last one).
  select * into v_promo from public._best_promotion(v_items, now(), v_location);
  if v_promo.gift_product_id is not null then
    perform 1 from public.inventory_lots
      where product_id = v_promo.gift_product_id and location_id = v_location for update;
    v_gift_free := public._free_at(v_promo.gift_product_id, v_location)
      - coalesce((v_need ->> v_promo.gift_product_id::text)::integer, 0);
    if v_gift_free < v_promo.gift_qty then
      v_promo := null;
    end if;
  end if;
  v_promo_discount := coalesce(v_promo.discount, 0);

  if v_coupon.id is not null then
    if v_main_subtotal < v_coupon.min_subtotal then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID',
        'message', '這張優惠券要消費滿 NT$' || v_coupon.min_subtotal || ' 才能使用');
    end if;
    if v_eligible = 0 then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '購物車裡沒有這張優惠券適用的商品');
    end if;
    v_discount := least(public._coupon_discount(v_coupon.kind, v_coupon.value, v_coupon.max_discount, v_eligible),
      v_subtotal - v_promo_discount - v_addon_discount);
  end if;
  -- Points cover at most 20% of the subtotal after the promotion and add-on prices, and never more than what is left.
  if p_use_points then
    v_points := least(greatest(coalesce(v_member.points, 0), 0),
      floor((v_subtotal - v_promo_discount - v_addon_discount) * 20 / 100)::integer,
      v_subtotal - v_promo_discount - v_addon_discount - v_discount);
  end if;
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, promotion_id, promotion_title, promotion_discount, addon_discount, discount, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code, pickup_slot_id)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_promo.promotion_id, v_promo.title, v_promo_discount, v_addon_discount, v_discount, v_points,
    v_subtotal - v_promo_discount - v_addon_discount - v_discount - v_points, v_location, now() + interval '24 hours',
    v_invoice.invoice_type, v_invoice.carrier, v_invoice.tax_id, v_invoice.donation_code, v_slot.id);
  if v_slot.id is not null then
    update public.pickup_slots set booked = booked + 1 where id = v_slot.id;
  end if;
  if v_mc.id is not null then
    update public.member_coupons set status = 'used', order_id = v_order_id, used_at = now() where id = v_mc.id;
  end if;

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
  for v_line in select * from jsonb_array_elements(coalesce(p_options -> 'addons', '[]'::jsonb)) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select * into v_offer from public.addon_offers where product_id = v_product.id;
    insert into public.order_items (order_id, product_id, name, qty, unit_price, addon_qty)
      values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price, least(v_qty, v_offer.max_qty))
      on conflict (order_id, product_id) do update set qty = public.order_items.qty + excluded.qty, addon_qty = excluded.addon_qty;
  end loop;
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

  if v_promo.gift_product_id is not null then
    insert into public.order_gifts (order_id, product_id, name, qty)
      select v_order_id, p.id, p.name, v_promo.gift_qty from public.products p where p.id = v_promo.gift_product_id;
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_promo.gift_product_id, v_location, v_promo.gift_qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_order_id, v_lot.lot_id, v_lot.qty);
    end loop;
  end if;

  if v_points > 0 then
    perform public._add_points(v_member.id, -v_points, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

revoke execute on function public._free_at(uuid, text) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, boolean, jsonb) to authenticated;
revoke execute on function public.save_addon_offer(text, integer, integer, boolean) from public, anon;
grant execute on function public.save_addon_offer(text, integer, integer, boolean) to authenticated;
