-- 21.2 / 21.15 (#41, #42): coupons in the member's wallet, applied at checkout.
-- Rules mirror lib/coupons/rules.ts; change both together.
--   * A coupon is a fixed amount or a percentage (with an optional cap), with a
--     minimum subtotal, a validity period and an optional category scope.
--   * Each member holds at most one of each coupon. It is used when the order is
--     placed, in the same transaction, so two orders cannot use it twice.
--   * Cancelling (by the member or by the 24-hour transfer job) gives it back
--     once. Overdue orders keep it used, like points (31.6).
--   * Provisional policy until the venue confirms: coupons and points stack; the
--     coupon applies first, points then cover at most 20% of the subtotal and
--     never more than what is left.

alter table public.orders add column if not exists discount integer not null default 0 check (discount >= 0);
alter table public.orders drop constraint if exists total_matches;
alter table public.orders add constraint total_matches check (total = subtotal - discount - points_used) not valid;

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null check (length(title) between 1 and 60),
  kind text not null check (kind in ('amount', 'percent')),
  value integer not null check (value > 0),
  max_discount integer check (max_discount > 0),
  min_subtotal integer not null default 0 check (min_subtotal >= 0),
  category text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint coupon_period check (ends_at > starts_at),
  constraint coupon_percent check (kind <> 'percent' or value between 1 and 90)
);
alter table public.coupons enable row level security;
create policy coupons_read on public.coupons for select to authenticated using (true);

create table public.member_coupons (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  coupon_id uuid not null references public.coupons (id),
  status text not null default 'available' check (status in ('available', 'used')),
  order_id uuid references public.orders (id),
  granted_at timestamptz not null default now(),
  used_at timestamptz,
  unique (member_id, coupon_id),
  constraint member_coupon_use check ((status = 'used') = (order_id is not null))
);
create index member_coupons_order_idx on public.member_coupons (order_id);
alter table public.member_coupons enable row level security;
create policy member_coupons_own on public.member_coupons for select using (member_id = auth.uid() or public.is_staff());

create or replace function public._coupon_discount(p_kind text, p_value integer, p_max integer, p_eligible integer)
returns integer
language sql
immutable
set search_path = public
as $$
  select least(p_eligible, coalesce(p_max, p_eligible),
    case when p_kind = 'amount' then p_value else floor(p_eligible * p_value / 100)::integer end);
$$;

-- Give back the coupon an order used (cancellations only; once, because the
-- callers only act on pending orders).
create or replace function public._release_coupon(p_order uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.member_coupons set status = 'available', order_id = null, used_at = null
    where order_id = p_order and status = 'used';
$$;

-- Admins create a coupon (or reuse one by code) and hand it to every customer,
-- or to one phone number. Each member gets it at most once.
create or replace function public.issue_coupon(p_coupon jsonb, p_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into v_id from public.coupons where code = upper(trim(p_coupon ->> 'code'));
  if v_id is null then
    insert into public.coupons (code, title, kind, value, max_discount, min_subtotal, category, starts_at, ends_at)
      values (upper(trim(p_coupon ->> 'code')), trim(p_coupon ->> 'title'), p_coupon ->> 'kind', (p_coupon ->> 'value')::integer,
        nullif(p_coupon ->> 'max_discount', '')::integer, coalesce(nullif(p_coupon ->> 'min_subtotal', '')::integer, 0),
        nullif(trim(p_coupon ->> 'category'), ''), coalesce(nullif(p_coupon ->> 'starts_at', '')::timestamptz, now()),
        (p_coupon ->> 'ends_at')::timestamptz)
      returning id into v_id;
  end if;
  with added as (
    insert into public.member_coupons (member_id, coupon_id)
      select m.id, v_id from public.members m
      where m.role = 'customer' and (nullif(p_phone, '') is null or m.phone = p_phone)
    on conflict (member_id, coupon_id) do nothing
    returning 1
  )
  select count(*)::integer into v_count from added;
  return jsonb_build_object('ok', true, 'coupon_id', v_id, 'issued', v_count);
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
    if v_coupon.id is not null and (v_coupon.category is null or v_coupon.category = v_product.category) then
      v_eligible := v_eligible + v_product.price * v_qty;
    end if;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  if v_coupon.id is not null then
    if v_subtotal < v_coupon.min_subtotal then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID',
        'message', '這張優惠券要消費滿 NT$' || v_coupon.min_subtotal || ' 才能使用');
    end if;
    if v_eligible = 0 then
      return jsonb_build_object('ok', false, 'code', 'COUPON_INVALID', 'message', '購物車裡沒有這張優惠券適用的商品');
    end if;
    v_discount := public._coupon_discount(v_coupon.kind, v_coupon.value, v_coupon.max_discount, v_eligible);
  end if;
  -- Points cover at most 20% of the subtotal and never more than what is left after the coupon.
  if p_use_points then
    v_points := least(greatest(coalesce(v_member.points, 0), 0), floor(v_subtotal * 20 / 100)::integer, v_subtotal - v_discount);
  end if;
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, discount, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code, pickup_slot_id)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_discount, v_points, v_subtotal - v_discount - v_points, v_location, now() + interval '24 hours',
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

  if v_points > 0 then
    perform public._add_points(v_member.id, -v_points, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

create or replace function public.release_expired()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_count integer := 0;
begin
  for v_order in
    select * from public.orders where status = 'pending_payment' and expires_at < now() for update skip locked
  loop
    delete from public.stock_reservations where order_id = v_order.id;
    update public.orders set status = 'cancelled' where id = v_order.id;
    perform public._release_slot(v_order.id);
    perform public._release_coupon(v_order.id);
    perform public._refund_order_points(v_order.id, v_order.points_used,
      '訂單 ' || v_order.number || ' 未付款，退回折抵點數');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.cancel_order(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order and member_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if v_order.status = 'cancelled' then return jsonb_build_object('ok', true, 'already', true); end if;
  if v_order.status <> 'pending_payment' then return jsonb_build_object('ok', false, 'reason', 'NOT_PENDING'); end if;
  delete from public.stock_reservations where order_id = v_order.id;
  update public.orders set status = 'cancelled' where id = v_order.id;
  perform public._release_slot(v_order.id);
  perform public._release_coupon(v_order.id);
  perform public._refund_order_points(v_order.id, v_order.points_used,
    '訂單 ' || v_order.number || ' 取消，退回折抵點數');
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

-- Paid orders: the deadline also covers the end of the chosen slot's day.
revoke execute on function public._coupon_discount(text, integer, integer, integer) from public, anon, authenticated;
revoke execute on function public._release_coupon(uuid) from public, anon, authenticated;
revoke execute on function public.issue_coupon(jsonb, text) from public, anon;
grant execute on function public.issue_coupon(jsonb, text) to authenticated;
revoke execute on function public.place_order(jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, boolean, jsonb) to authenticated;
