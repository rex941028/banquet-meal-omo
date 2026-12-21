-- 6.3: automatic cart promotions. Rules mirror lib/promotions/rules.ts; change both together.
--   * spend_off: the eligible amount reaches the threshold -> NT$value off.
--   * qty_off: the eligible item count reaches the threshold -> NT$value off.
--   * spend_gift: the eligible amount reaches the threshold -> gift_qty of a
--     product for free, while its stock at the pickup store lasts.
--   * Eligible means the promotion's category, or every product when it has none.
--   * Only one promotion per order: the one worth most (a gift is worth its
--     price); ties go to a discount, then to the one ending first.
--   * Order of discounts: promotion, then coupon, then points (20% of the
--     subtotal after the promotion). The total never goes below 0.

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 60),
  kind text not null check (kind in ('spend_off', 'qty_off', 'spend_gift')),
  threshold integer not null check (threshold > 0),
  value integer not null default 0 check (value >= 0),
  gift_product_id uuid references public.products (id),
  gift_qty integer not null default 1 check (gift_qty between 1 and 10),
  category text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((kind = 'spend_gift' and gift_product_id is not null) or (kind <> 'spend_gift' and value > 0))
);
alter table public.promotions enable row level security;
-- Shoppers see what is running (the cart hint); admins see everything.
create policy promotions_read on public.promotions for select using (
  (is_active and now() >= starts_at and now() < ends_at) or public.is_admin()
);

alter table public.orders add column promotion_id uuid references public.promotions (id);
alter table public.orders add column promotion_title text;
alter table public.orders add column promotion_discount integer not null default 0 check (promotion_discount >= 0);
alter table public.orders drop constraint if exists total_matches;
alter table public.orders add constraint total_matches
  check (total = subtotal - promotion_discount - discount - points_used) not valid;

-- The free gift of an order; its stock is reserved with the order like any item.
create table public.order_gifts (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  name text not null,
  qty integer not null check (qty > 0),
  primary key (order_id, product_id)
);
alter table public.order_gifts enable row level security;
create policy order_gifts_read on public.order_gifts for select using (
  exists (select 1 from public.orders o where o.id = order_id)
);

-- p_items: [{product_id, category, amount, qty}] of the cart.
create or replace function public._best_promotion(p_items jsonb, p_now timestamptz, p_location text)
returns table (promotion_id uuid, title text, discount integer, gift_product_id uuid, gift_qty integer)
language sql
stable
security definer
set search_path = public
as $$
  with lines as (
    select (i ->> 'product_id')::uuid as product_id, i ->> 'category' as category,
      (i ->> 'amount')::integer as amount, (i ->> 'qty')::integer as qty
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
  ),
  reached as (
    select p.*,
      (select coalesce(sum(l.amount), 0) from lines l where p.category is null or l.category = p.category)::integer as eligible,
      (select coalesce(sum(l.qty), 0) from lines l where p.category is null or l.category = p.category)::integer as items
    from public.promotions p
    where p.is_active and p_now >= p.starts_at and p_now < p.ends_at
  ),
  worth as (
    select r.id, r.title, r.kind, r.ends_at, r.gift_product_id, r.gift_qty,
      case when r.kind = 'spend_gift' then 0 else least(r.value, r.eligible) end as discount,
      case when r.kind = 'spend_gift' then (select price from public.products where id = r.gift_product_id) * r.gift_qty
        else least(r.value, r.eligible) end as worth
    from reached r
    where (case when r.kind = 'qty_off' then r.items else r.eligible end) >= r.threshold
      and (r.kind <> 'spend_gift' or (
        select coalesce(sum(a.free), 0) from public._inventory_lot_availability(r.gift_product_id, p_location) a
      ) - (select coalesce(sum(l.qty), 0) from lines l where l.product_id = r.gift_product_id) >= r.gift_qty)
  )
  select w.id, w.title, w.discount::integer,
    case when w.kind = 'spend_gift' then w.gift_product_id end,
    case when w.kind = 'spend_gift' then w.gift_qty end
  from worth w
  order by w.worth desc, (w.kind = 'spend_gift'), w.ends_at, w.id
  limit 1;
$$;

-- Admins create a promotion (no id) or change an existing one.
create or replace function public.save_promotion(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_kind text := p ->> 'kind';
  v_gift uuid;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if nullif(p ->> 'id', '') is not null and p ? 'is_active' and (p - 'id' - 'is_active') = '{}'::jsonb then
    update public.promotions set is_active = (p ->> 'is_active')::boolean where id = (p ->> 'id')::uuid returning id into v_id;
    if v_id is null then return jsonb_build_object('ok', false, 'message', '找不到這個活動'); end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;
  if v_kind = 'spend_gift' then
    select id into v_gift from public.products where slug = p ->> 'gift_slug' and is_active and status = 'ready';
    if v_gift is null then return jsonb_build_object('ok', false, 'message', '請選擇上架中的贈品'); end if;
  end if;
  begin
    insert into public.promotions (title, kind, threshold, value, gift_product_id, gift_qty, category, starts_at, ends_at)
    values (trim(p ->> 'title'), v_kind, (p ->> 'threshold')::integer, coalesce(nullif(p ->> 'value', '')::integer, 0), v_gift,
      coalesce(nullif(p ->> 'gift_qty', '')::integer, 1), nullif(trim(coalesce(p ->> 'category', '')), ''),
      coalesce(nullif(p ->> 'starts_at', '')::timestamptz, now()), (p ->> 'ends_at')::timestamptz)
    returning id into v_id;
  exception when check_violation or not_null_violation or invalid_text_representation then
    return jsonb_build_object('ok', false, 'message', '活動資料不完整：門檻與折扣要是正整數，結束時間要晚於開始時間');
  end;
  return jsonb_build_object('ok', true, 'id', v_id);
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
    perform 1 from public.inventory_lots
      where product_id = v_product.id and location_id = v_location for update;
    select coalesce(sum(l.free), 0) into v_available
      from public._inventory_lot_availability(v_product.id, v_location) l;
    if v_available < v_qty then
      return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
        'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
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

  -- Spec 6.3: the one promotion worth most, applied before the coupon. A gift is
  -- given only while its stock lasts (locked here so two orders cannot take the last one).
  select * into v_promo from public._best_promotion(v_items, now(), v_location);
  if v_promo.gift_product_id is not null then
    perform 1 from public.inventory_lots
      where product_id = v_promo.gift_product_id and location_id = v_location for update;
    select coalesce(sum(l.free), 0) - coalesce((select sum((i ->> 'qty')::integer) from jsonb_array_elements(v_items) i
        where (i ->> 'product_id')::uuid = v_promo.gift_product_id), 0)
      into v_gift_free
      from public._inventory_lot_availability(v_promo.gift_product_id, v_location) l;
    if v_gift_free < v_promo.gift_qty then
      v_promo := null;
    end if;
  end if;
  v_promo_discount := coalesce(v_promo.discount, 0);

  if v_coupon.id is not null then
    if v_subtotal < v_coupon.min_subtotal then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID',
        'message', '這張優惠券要消費滿 NT$' || v_coupon.min_subtotal || ' 才能使用');
    end if;
    if v_eligible = 0 then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '購物車裡沒有這張優惠券適用的商品');
    end if;
    v_discount := least(public._coupon_discount(v_coupon.kind, v_coupon.value, v_coupon.max_discount, v_eligible),
      v_subtotal - v_promo_discount);
  end if;
  -- Points cover at most 20% of the subtotal after the promotion, and never more than what is left.
  if p_use_points then
    v_points := least(greatest(coalesce(v_member.points, 0), 0), floor((v_subtotal - v_promo_discount) * 20 / 100)::integer,
      v_subtotal - v_promo_discount - v_discount);
  end if;
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, promotion_id, promotion_title, promotion_discount, discount, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code, pickup_slot_id)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_promo.promotion_id, v_promo.title, v_promo_discount, v_discount, v_points,
    v_subtotal - v_promo_discount - v_discount - v_points, v_location, now() + interval '24 hours',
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
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price);
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_product.id, v_location, v_qty)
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

revoke execute on function public._best_promotion(jsonb, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, boolean, jsonb) to authenticated;
revoke execute on function public.save_promotion(jsonb) from public, anon;
grant execute on function public.save_promotion(jsonb) to authenticated;
