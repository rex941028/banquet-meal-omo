-- 正式套用：6 支新 migration，依序在同一個交易裡執行，中途出錯會全部復原。
-- 執行前先備份（Database → Backups），並先跑過 01a_migrations_dryrun.sql。
begin;

-- ===== 20261219010000_pickup_transfer_only.sql =====
-- Align the shop with the venue spec (2026-12-14): store pickup only, bank
-- transfer confirmed by staff, no banquet QR channel and no store POS sales.
-- Removes: ECPay payments, frozen home delivery and shipping fees, the POS
-- sale function, and the banquet event landing pages with their discount.
-- Member points stay. Existing rows keep their history; new checks are added
-- NOT VALID so old orders are not rewritten.

-- 1. Functions that only served the removed flows.
drop function if exists public.commit_payment(text, integer, jsonb);
drop function if exists public.pos_sale(jsonb, text, text);
drop function if exists public.advance_order(uuid, text);
drop function if exists public.place_order(jsonb, text, text, boolean, text, jsonb, text);
drop function if exists public._compute_order_quote(integer, text, integer, integer, boolean);
drop function if exists public._location_for(text);

-- 2. Orders: no channel, event, delivery, shipping or event discount.
alter table public.orders
  drop constraint if exists total_matches,
  drop constraint if exists qr_needs_event,
  drop constraint if exists orders_status_check,
  drop constraint if exists orders_payment_method_check;

alter table public.orders
  drop column channel,
  drop column event_id,
  drop column fulfillment,
  drop column shipping_fee,
  drop column shipping_address,
  drop column discount;

alter table public.orders
  add constraint orders_status_check check (status in (
    'pending_payment', 'ready_for_pickup', 'picked_up', 'cancelled', 'refunded')) not valid,
  add constraint orders_payment_method_check check (payment_method = 'transfer') not valid,
  add constraint total_matches check (total = subtotal - points_used) not valid;

drop table public.events;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in ('ready_for_pickup')) not valid;

-- 3. Payments: one row per transfer that staff confirmed against the bank.
alter table public.payments rename column merchant_trade_no to reference_no;
alter table public.payments rename column trade_amount to amount;
alter table public.payments rename column received_at to confirmed_at;
alter table public.payments drop column rtn_code, drop column raw;
alter table public.payments
  add column method text not null default 'transfer' check (method = 'transfer'),
  add column confirmed_by uuid references public.members (id);

-- 4. Pricing and fulfilment helpers.
create or replace function public._pickup_location()
returns text
language sql
stable
set search_path = public
as $$
  select id from public.locations where type = 'store' order by id limit 1;
$$;

create or replace function public._compute_order_quote(
  p_subtotal integer,
  p_member_points integer,
  p_use_points boolean
)
returns table (points_used integer, total integer)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_points_used integer := 0;
begin
  if p_use_points then
    v_points_used := least(greatest(coalesce(p_member_points, 0), 0), floor(p_subtotal * 20 / 100)::integer);
  end if;
  return query select v_points_used, p_subtotal - v_points_used;
end;
$$;

create or replace function public._fulfill_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return;
  end if;

  loop
    v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
    exit when not exists (
      select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
    );
  end loop;
  update public.orders
    set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null
    where id = v_order.id;

  if v_order.member_id is not null then
    perform public._add_points(
      v_order.member_id,
      public._points_earned_for(v_order.total),
      '訂單 ' || v_order.number || ' 累點',
      v_order.id
    );
    insert into public.notifications (member_id, kind, order_id)
      values (v_order.member_id, 'ready_for_pickup', v_order.id);
  end if;
end;
$$;

-- place_order: signed-in shopper. Reserves store stock for 24 hours while the
-- transfer is pending. p_lines: [{"slug":"fo-tiao-qiang","qty":2}, ...]
create or replace function public.place_order(p_lines jsonb, p_use_points boolean)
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
  v_quote record;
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
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  select * into v_quote from public._compute_order_quote(v_subtotal, v_member.points, p_use_points);
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, points_used, total, pickup_location_id, expires_at)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_quote.points_used, v_quote.total, v_location, now() + interval '24 hours');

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

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

-- confirm_payment: staff confirm a transfer after checking the bank record.
-- Idempotent: a second confirmation of the same order changes nothing.
create or replace function public.confirm_payment(p_order uuid, p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  end if;
  if exists (select 1 from public.payments where order_id = v_order.id) then
    return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', true);
  end if;
  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'reason', 'NOT_PENDING');
  end if;
  if v_order.total <> p_amount then
    return jsonb_build_object('ok', false, 'reason', 'AMOUNT_MISMATCH');
  end if;

  insert into public.payments (reference_no, order_id, amount, confirmed_by)
    values (v_order.number, v_order.id, p_amount, auth.uid());

  perform public._deduct_order_reservations(v_order.id);
  perform public._fulfill_paid_order(v_order.id);

  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', false);
end;
$$;

-- 5. Execution rights.
revoke execute on function public._pickup_location() from public, anon, authenticated;
revoke execute on function public._compute_order_quote(integer, integer, boolean) from public, anon, authenticated;
revoke execute on function public._fulfill_paid_order(uuid) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, boolean) from public, anon;
revoke execute on function public.confirm_payment(uuid, integer) from public, anon;
grant execute on function public.place_order(jsonb, boolean) to authenticated;
grant execute on function public.confirm_payment(uuid, integer) to authenticated;

-- ===== 20261219020000_deduct_stock_at_pickup.sql =====
-- Deduct physical stock when the customer picks the order up, not when staff
-- confirm the transfer (issues #23, #24, #36, #37 consistency rules):
--   place_order      reserves store stock (unchanged)
--   confirm_payment  keeps the reservation, issues the pickup token and points
--   redeem_pickup    deducts the reserved lots and releases the reservation
-- order_lot_allocations keeps which lots left the store for each order, so
-- returns (31.4) and recalls can trace them after the reservation is gone.

create table public.order_lot_allocations (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  lot_id text not null references public.inventory_lots (id),
  qty integer not null check (qty > 0),
  primary key (order_id, lot_id)
);
alter table public.order_lot_allocations enable row level security;
create policy order_lot_allocations_staff_read on public.order_lot_allocations
  for select using (public.is_staff());

-- Turns an order's reservations into a physical deduction and records the lots.
create or replace function public._deduct_order_reservations(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.inventory_lots l
    where l.id in (select lot_id from public.stock_reservations where order_id = p_order_id)
    for update;
  insert into public.order_lot_allocations (order_id, product_id, lot_id, qty)
    select r.order_id, l.product_id, r.lot_id, sum(r.qty)::integer
    from public.stock_reservations r
    join public.inventory_lots l on l.id = r.lot_id
    where r.order_id = p_order_id
    group by r.order_id, l.product_id, r.lot_id
  on conflict (order_id, lot_id) do update set qty = order_lot_allocations.qty + excluded.qty;
  update public.inventory_lots l set qty = l.qty - r.qty
    from (
      select lot_id, sum(qty) as qty
      from public.stock_reservations
      where order_id = p_order_id
      group by lot_id
    ) r
    where l.id = r.lot_id;
  delete from public.stock_reservations where order_id = p_order_id;
end;
$$;

-- confirm_payment: unchanged except that the reservation now stays until pickup.
create or replace function public.confirm_payment(p_order uuid, p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  end if;
  if exists (select 1 from public.payments where order_id = v_order.id) then
    return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', true);
  end if;
  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'reason', 'NOT_PENDING');
  end if;
  if v_order.total <> p_amount then
    return jsonb_build_object('ok', false, 'reason', 'AMOUNT_MISMATCH');
  end if;

  insert into public.payments (reference_no, order_id, amount, confirmed_by)
    values (v_order.number, v_order.id, p_amount, auth.uid());

  perform public._fulfill_paid_order(v_order.id);

  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', false);
end;
$$;

-- redeem_pickup: store staff. p_commit=false only looks the order up. Handing
-- the order over and deducting its stock happen in the same transaction.
create or replace function public.redeem_pickup(p_token text, p_location text, p_commit boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders
    where pickup_token = trim(p_token) and pickup_location_id = p_location
    order by (status = 'ready_for_pickup') desc, created_at desc
    limit 1 for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if v_order.status = 'picked_up' then return jsonb_build_object('status', 'already', 'order_id', v_order.id); end if;
  if v_order.status <> 'ready_for_pickup' then return jsonb_build_object('status', 'not_ready', 'order_id', v_order.id); end if;
  if p_commit then
    perform public._deduct_order_reservations(v_order.id);
    update public.orders set status = 'picked_up', picked_up_at = now() where id = v_order.id;
  end if;
  return jsonb_build_object('status', 'ok', 'order_id', v_order.id);
end;
$$;

-- Orders confirmed before this migration were already deducted at confirmation;
-- they have no reservations left, so redeeming them deducts nothing twice.

revoke execute on function public._deduct_order_reservations(uuid) from public, anon, authenticated;

-- ===== 20261219021500_product_nutrition.sql =====
-- Nutrition facts on products (US-02.2): the full label text, per 100 g, as
-- printed on the package. Optional: an empty string means not provided, so
-- existing rows and the on-sale label check (domain rule 6) are unchanged.
alter table public.products
  add column if not exists nutrition text not null default '';

comment on column public.products.nutrition is
  '營養標示全文（每 100 公克）。空字串代表未提供；不影響上架的食品標示檢查。';

-- ===== 20261219030000_points_expiry.sql =====
-- Member points (issues #8, #23, #24): provisional venue rules, mirrored in
-- lib/orders/pricing.ts and lib/points/rules.ts; change both together.
--   * Earn 1 point per NT$100 paid (floor); 1 point = NT$1 off.
--   * Points cover at most 20% of the subtotal and never more than the balance.
--   * Each credit expires 12 months after it was earned; spending uses the
--     credit that expires first (FIFO by expiry).
--   * Points used on an order that is cancelled or returned come back as a new
--     credit that keeps the latest expiry of what was spent, but at least 30 days.
-- members.points stays the cached balance: it always equals the sum of
-- point_ledger.remaining over credits that have not been expired yet.

alter table public.point_ledger
  add column kind text not null default 'adjust'
    check (kind in ('earn', 'redeem', 'refund', 'expire', 'clawback', 'adjust')),
  add column expires_at timestamptz,
  add column remaining integer check (remaining >= 0),
  add column source_expires_at timestamptz;

comment on column public.point_ledger.remaining is 'Credits only: points of this credit not yet spent or expired.';
comment on column public.point_ledger.source_expires_at is 'Debits only: latest expiry among the credits this debit consumed.';

-- Backfill: classify old rows, give every credit a 12-month expiry, and spread
-- each member's current balance over their newest credits (FIFO means the
-- oldest credits were spent first).
update public.point_ledger set kind = case
  when delta > 0 and reason like '%退回%' then 'refund'
  when delta > 0 then 'earn'
  when reason like '%折抵%' then 'redeem'
  else 'adjust' end;
update public.point_ledger set expires_at = created_at + interval '12 months' where delta > 0;

with credits as (
  select l.id, l.delta, m.points,
         sum(l.delta) over (partition by l.member_id order by l.created_at desc, l.id desc) as newer_or_same
  from public.point_ledger l
  join public.members m on m.id = l.member_id
  where l.delta > 0
)
update public.point_ledger l
  set remaining = greatest(0, least(c.delta, c.points - (c.newer_or_same - c.delta)))
  from credits c
  where c.id = l.id;

alter table public.point_ledger
  add constraint point_ledger_credit_shape check (
    (delta > 0 and remaining is not null and expires_at is not null)
    or (delta < 0 and remaining is null and expires_at is null));

create index point_ledger_open_credits_idx on public.point_ledger (member_id, expires_at)
  where remaining > 0;

alter table public.orders
  add constraint points_within_cap check (points_used * 100 <= subtotal * 20) not valid;

-- Expire one member's credits whose expiry has passed. Idempotent.
create or replace function public._expire_member_points(p_member uuid, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credit record;
  v_total integer := 0;
begin
  perform 1 from public.members where id = p_member for update;
  for v_credit in
    select id, remaining, expires_at from public.point_ledger
    where member_id = p_member and remaining > 0 and expires_at <= p_now
    order by expires_at, created_at
    for update
  loop
    update public.point_ledger set remaining = 0 where id = v_credit.id;
    insert into public.point_ledger (member_id, delta, reason, kind, created_at)
      values (p_member, -v_credit.remaining,
        '點數到期（' || to_char(v_credit.expires_at at time zone 'Asia/Taipei', 'YYYY-MM-DD') || '）', 'expire', p_now);
    v_total := v_total + v_credit.remaining;
  end loop;
  if v_total > 0 then
    update public.members set points = points - v_total where id = p_member;
  end if;
  return v_total;
end;
$$;

-- Single entry point for point changes. Credits open a new expiring balance;
-- debits consume open credits FIFO by expiry and refuse to overdraw.
drop function if exists public._add_points(uuid, integer, text, uuid);
create or replace function public._add_points(
  p_member uuid,
  p_delta integer,
  p_reason text,
  p_order uuid,
  p_kind text default null,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_need integer;
  v_take integer;
  v_credit record;
  v_latest timestamptz;
begin
  if p_delta = 0 then return; end if;
  perform public._expire_member_points(p_member);

  if p_delta > 0 then
    insert into public.point_ledger (member_id, order_id, delta, reason, kind, expires_at, remaining)
      values (p_member, p_order, p_delta, p_reason, coalesce(p_kind, 'earn'),
        coalesce(p_expires_at, now() + interval '12 months'), p_delta);
    update public.members set points = points + p_delta where id = p_member;
    return;
  end if;

  v_need := -p_delta;
  for v_credit in
    select id, remaining, expires_at from public.point_ledger
    where member_id = p_member and remaining > 0
    order by expires_at, created_at
    for update
  loop
    exit when v_need = 0;
    v_take := least(v_need, v_credit.remaining);
    update public.point_ledger set remaining = remaining - v_take where id = v_credit.id;
    v_need := v_need - v_take;
    v_latest := greatest(v_latest, v_credit.expires_at);
  end loop;
  if v_need > 0 then
    raise exception 'POINTS_INSUFFICIENT' using errcode = 'P0001';
  end if;
  insert into public.point_ledger (member_id, order_id, delta, reason, kind, source_expires_at)
    values (p_member, p_order, p_delta, p_reason, coalesce(p_kind, 'redeem'), v_latest);
  update public.members set points = points + p_delta where id = p_member;
end;
$$;

-- Give back points an order spent (cancellation now, returns in 31.4).
create or replace function public._refund_order_points(p_order uuid, p_points integer, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_source timestamptz;
begin
  if coalesce(p_points, 0) <= 0 then return; end if;
  select member_id into v_member from public.orders where id = p_order;
  if v_member is null then return; end if;
  select max(source_expires_at) into v_source from public.point_ledger
    where order_id = p_order and kind = 'redeem';
  perform public._add_points(v_member, p_points, p_reason, p_order, 'refund',
    greatest(coalesce(v_source, now()), now() + interval '30 days'));
end;
$$;

-- expire_points: daily Vercel Cron, service role.
create or replace function public.expire_points(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_total integer := 0;
begin
  for v_member in
    select distinct member_id from public.point_ledger where remaining > 0 and expires_at <= p_now
  loop
    v_total := v_total + public._expire_member_points(v_member, p_now);
  end loop;
  return v_total;
end;
$$;

-- release_expired: same as before, but returned points keep their expiry rule.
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
    perform public._refund_order_points(v_order.id, v_order.points_used,
      '訂單 ' || v_order.number || ' 未付款，退回折抵點數');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- place_order: expire stale credits first so the quote uses the real balance.
create or replace function public.place_order(p_lines jsonb, p_use_points boolean)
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
  v_quote record;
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
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  select * into v_quote from public._compute_order_quote(v_subtotal, v_member.points, p_use_points);
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, points_used, total, pickup_location_id, expires_at)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_quote.points_used, v_quote.total, v_location, now() + interval '24 hours');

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

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

revoke execute on function public._expire_member_points(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public._add_points(uuid, integer, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function public._refund_order_points(uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.expire_points(timestamptz) from public, anon, authenticated;
revoke execute on function public.release_expired() from public, anon, authenticated;
grant execute on function public.expire_points(timestamptz) to service_role;
grant execute on function public.release_expired() to service_role;

-- cancel_order: the member cancels their own order while the transfer is still
-- pending. Same effect as release_expired for that one order. Idempotent: a
-- repeat call on a cancelled order reports ALREADY and changes nothing.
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
  perform public._refund_order_points(v_order.id, v_order.points_used,
    '訂單 ' || v_order.number || ' 取消，退回折抵點數');
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

-- ===== 20261219040000_returns_by_storage_type.sql =====
-- 31.4 (#36): returns sorted by storage type. Rules mirror lib/returns/rules.ts.
--   frozen   → never back on sale: food-safety / disposal pool only
--   ambient  → gift boxes: back to stock only when unopened
--   goods    → small items: back to stock only when intact
-- Every return records who handled it, why and when, and can never be edited
-- or deleted. A repeated submission (same request key) changes nothing.
-- Points: the share of points used on the returned items comes back, and the
-- share of points earned on them is taken back (as far as the balance allows).
-- Money refunds stay manual until the venue confirms the policy.
-- Vouchers do not exist in this shop yet, so voucher returns are out of scope.

alter table public.products
  add column storage_type text not null default 'frozen' check (storage_type in ('frozen', 'ambient', 'goods'));
-- Products stored at room temperature are gift boxes; everything else stays frozen.
update public.products set storage_type = 'ambient' where storage like '常溫%';

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check check (status in (
    'pending_payment', 'ready_for_pickup', 'picked_up', 'returned', 'cancelled', 'refunded')) not valid;

create table public.order_returns (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  request_key text not null unique check (length(request_key) between 8 and 64),
  reason text not null check (length(trim(reason)) > 0),
  handled_by uuid not null references public.members (id),
  points_refunded integer not null default 0 check (points_refunded >= 0),
  points_clawed_back integer not null default 0 check (points_clawed_back >= 0),
  created_at timestamptz not null default now()
);
create index order_returns_order_idx on public.order_returns (order_id);

create table public.order_return_items (
  id bigint generated always as identity primary key,
  return_id uuid not null references public.order_returns (id),
  product_id uuid not null references public.products (id),
  lot_id text references public.inventory_lots (id),
  qty integer not null check (qty > 0),
  condition text not null check (condition in ('frozen', 'unopened', 'opened', 'intact', 'damaged')),
  disposition text not null check (disposition in ('restock', 'quarantine'))
);
create index order_return_items_return_idx on public.order_return_items (return_id);

-- Disposal / food-safety pool, shared with overdue pickups (31.6). Stock that
-- lands here has already left the sellable quantity; nothing is restocked.
create table public.stock_disposals (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('return', 'overdue')),
  order_id uuid not null references public.orders (id),
  return_id uuid references public.order_returns (id),
  product_id uuid not null references public.products (id),
  lot_id text references public.inventory_lots (id),
  qty integer not null check (qty > 0),
  reason text not null check (length(trim(reason)) > 0),
  actor_id uuid references public.members (id),
  created_at timestamptz not null default now(),
  constraint return_source_has_return check ((source = 'return') = (return_id is not null))
);
create index stock_disposals_order_idx on public.stock_disposals (order_id);

create or replace function public._forbid_record_change()
returns trigger
language plpgsql
as $$
begin
  raise exception 'IMMUTABLE_RECORD: % rows cannot be changed or deleted', tg_table_name using errcode = 'P0001';
end;
$$;

create trigger order_returns_immutable before update or delete on public.order_returns
  for each row execute function public._forbid_record_change();
create trigger order_return_items_immutable before update or delete on public.order_return_items
  for each row execute function public._forbid_record_change();
create trigger stock_disposals_immutable before update or delete on public.stock_disposals
  for each row execute function public._forbid_record_change();

alter table public.order_returns enable row level security;
alter table public.order_return_items enable row level security;
alter table public.stock_disposals enable row level security;
create policy order_returns_staff_read on public.order_returns for select using (public.is_staff());
create policy order_return_items_staff_read on public.order_return_items for select using (public.is_staff());
create policy stock_disposals_staff_read on public.stock_disposals for select using (public.is_staff());

-- Which handling a returned item may get. Quarantine is always allowed.
create or replace function public._return_disposition_allowed(p_storage_type text, p_condition text, p_disposition text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when p_disposition = 'quarantine' then
      (p_storage_type = 'frozen' and p_condition = 'frozen')
      or (p_storage_type = 'ambient' and p_condition in ('unopened', 'opened'))
      or (p_storage_type = 'goods' and p_condition in ('intact', 'damaged'))
    when p_disposition = 'restock' then
      (p_storage_type = 'ambient' and p_condition = 'unopened')
      or (p_storage_type = 'goods' and p_condition = 'intact')
    else false
  end;
$$;

-- One returned quantity from one lot: restock it (with an adjustment record)
-- or send it to the disposal pool. Stock already left the store at pickup.
create or replace function public._apply_return_item(
  p_return uuid, p_order public.orders, p_product uuid, p_lot text, p_qty integer,
  p_condition text, p_disposition text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.order_return_items (return_id, product_id, lot_id, qty, condition, disposition)
    values (p_return, p_product, p_lot, p_qty, p_condition, p_disposition);
  if p_disposition = 'restock' then
    update public.inventory_lots set qty = qty + p_qty where id = p_lot;
    insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
      values (p_lot, p_qty, '退貨回補（訂單 ' || p_order.number || '）：' || p_reason, auth.uid());
  else
    insert into public.stock_disposals (source, order_id, return_id, product_id, lot_id, qty, reason, actor_id)
      values ('return', p_order.id, p_return, p_product, p_lot, p_qty, p_reason, auth.uid());
  end if;
end;
$$;

-- register_return: store staff. p_lines: [{"slug":"...","qty":1,"condition":"frozen","disposition":"quarantine"}]
-- condition is ignored for frozen items (always 'frozen').
create or replace function public.register_return(p_order uuid, p_lines jsonb, p_reason text, p_request_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_existing uuid;
  v_return_id uuid := gen_random_uuid();
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_bought integer;
  v_price integer;
  v_returned integer;
  v_condition text;
  v_disposition text;
  v_left integer;
  v_alloc record;
  v_take integer;
  v_lot text;
  v_value integer := 0;
  v_value_before integer;
  v_refund_done integer;
  v_claw_done integer;
  v_refund integer := 0;
  v_claw integer := 0;
  v_balance integer;
  v_restocked integer := 0;
  v_quarantined integer := 0;
  v_seen text[] := '{}';
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '找不到這筆訂單'); end if;

  select id into v_existing from public.order_returns where request_key = p_request_key;
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'already', true, 'return_id', v_existing);
  end if;
  if coalesce(length(p_request_key), 0) not between 8 and 64 then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請重新整理頁面後再送出');
  end if;
  if coalesce(trim(p_reason), '') = '' then
    return jsonb_build_object('ok', false, 'code', 'REASON_REQUIRED', 'message', '請填寫退貨原因');
  end if;
  if v_order.status <> 'picked_up' then
    return jsonb_build_object('ok', false, 'code', 'NOT_RETURNABLE', 'message', '只有已取貨、且還有商品未退的訂單可以退貨');
  end if;

  -- Validate every line before writing anything.
  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    v_product := null;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select coalesce(sum(qty), 0), max(unit_price) into v_bought, v_price from public.order_items
      where order_id = v_order.id and product_id = v_product.id;
    if v_product.id is null or v_bought = 0 or (v_line ->> 'slug') = any (v_seen) then
      return jsonb_build_object('ok', false, 'code', 'NOT_IN_ORDER', 'message', '退貨商品不在這筆訂單裡', 'slug', v_line ->> 'slug');
    end if;
    v_seen := v_seen || (v_line ->> 'slug');
    select coalesce(sum(i.qty), 0) into v_returned
      from public.order_return_items i join public.order_returns r on r.id = i.return_id
      where r.order_id = v_order.id and i.product_id = v_product.id;
    if v_qty > v_bought - v_returned then
      return jsonb_build_object('ok', false, 'code', 'QTY_EXCEEDED',
        'message', v_product.name || '最多還能退 ' || (v_bought - v_returned) || ' 份', 'slug', v_product.slug);
    end if;
    v_condition := case when v_product.storage_type = 'frozen' then 'frozen' else v_line ->> 'condition' end;
    v_disposition := v_line ->> 'disposition';
    if not coalesce(public._return_disposition_allowed(v_product.storage_type, v_condition, v_disposition), false) then
      return jsonb_build_object('ok', false, 'code', 'DISPOSITION_NOT_ALLOWED',
        'message', case v_product.storage_type
          when 'frozen' then v_product.name || '是冷凍品，只能轉入食安檢驗／報廢池，不能回補庫存'
          when 'ambient' then v_product.name || '要確認未拆封才能回補庫存'
          else v_product.name || '要確認完好才能回補庫存' end,
        'slug', v_product.slug);
    end if;
    v_value := v_value + v_price * v_qty;
  end loop;
  if cardinality(v_seen) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY', 'message', '請至少選擇一項退貨商品');
  end if;

  -- Points, cumulative over every return of this order so rounding never drifts:
  -- give back the share of points used, take back the share of points earned.
  if v_order.member_id is not null and v_order.subtotal > 0 then
    select coalesce(sum(i.qty * oi.unit_price), 0) into v_value_before
      from public.order_return_items i
      join public.order_returns r on r.id = i.return_id
      join public.order_items oi on oi.order_id = r.order_id and oi.product_id = i.product_id
      where r.order_id = v_order.id;
    select coalesce(sum(points_refunded), 0), coalesce(sum(points_clawed_back), 0) into v_refund_done, v_claw_done
      from public.order_returns where order_id = v_order.id;
    v_refund := greatest(
      (v_order.points_used::bigint * (v_value_before + v_value) / v_order.subtotal)::integer - v_refund_done, 0);
    if v_refund > 0 then
      perform public._refund_order_points(v_order.id, v_refund, '訂單 ' || v_order.number || ' 退貨，退回折抵點數');
    end if;
    perform public._expire_member_points(v_order.member_id);
    select points into v_balance from public.members where id = v_order.member_id;
    v_claw := least(greatest(
      (public._points_earned_for(v_order.total)::bigint * (v_value_before + v_value) / v_order.subtotal)::integer - v_claw_done, 0),
      v_balance);
    if v_claw > 0 then
      perform public._add_points(v_order.member_id, -v_claw, '訂單 ' || v_order.number || ' 退貨，扣回累積點數', v_order.id, 'clawback');
    end if;
  end if;

  insert into public.order_returns (id, order_id, request_key, reason, handled_by, points_refunded, points_clawed_back)
    values (v_return_id, v_order.id, p_request_key, trim(p_reason), auth.uid(), v_refund, v_claw);

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    v_condition := case when v_product.storage_type = 'frozen' then 'frozen' else v_line ->> 'condition' end;
    v_disposition := v_line ->> 'disposition';

    -- Spread the quantity over the lots this order took out, latest expiry first.
    v_left := v_qty;
    for v_alloc in
      select a.lot_id, a.qty - coalesce((
          select sum(i.qty) from public.order_return_items i join public.order_returns r on r.id = i.return_id
          where r.order_id = v_order.id and i.lot_id = a.lot_id), 0) as open_qty
      from public.order_lot_allocations a
      join public.inventory_lots l on l.id = a.lot_id
      where a.order_id = v_order.id and a.product_id = v_product.id
      order by l.expires_on desc, a.lot_id
      for update of l
    loop
      exit when v_left = 0;
      continue when v_alloc.open_qty <= 0;
      v_take := least(v_left, v_alloc.open_qty);
      perform public._apply_return_item(v_return_id, v_order, v_product.id, v_alloc.lot_id, v_take, v_condition, v_disposition, trim(p_reason));
      v_left := v_left - v_take;
    end loop;
    -- Orders picked up before lots were recorded: restock into the latest lot at the store.
    if v_left > 0 then
      v_lot := null;
      if v_disposition = 'restock' then
        select id into v_lot from public.inventory_lots
          where product_id = v_product.id and location_id = v_order.pickup_location_id
          order by expires_on desc, id limit 1 for update;
        if v_lot is null then
          raise exception 'NO_LOT_TO_RESTOCK' using errcode = 'P0001';
        end if;
      end if;
      perform public._apply_return_item(v_return_id, v_order, v_product.id, v_lot, v_left, v_condition, v_disposition, trim(p_reason));
    end if;
    if v_disposition = 'restock' then v_restocked := v_restocked + v_qty; else v_quarantined := v_quarantined + v_qty; end if;
  end loop;

  if not exists (
    select 1 from public.order_items oi
    where oi.order_id = v_order.id
      and oi.qty > coalesce((
        select sum(i.qty) from public.order_return_items i join public.order_returns r on r.id = i.return_id
        where r.order_id = v_order.id and i.product_id = oi.product_id), 0)
  ) then
    update public.orders set status = 'returned' where id = v_order.id;
  end if;

  return jsonb_build_object('ok', true, 'already', false, 'return_id', v_return_id,
    'restocked', v_restocked, 'quarantined', v_quarantined,
    'points_refunded', v_refund, 'points_clawed_back', v_claw);
end;
$$;

revoke execute on function public._forbid_record_change() from public, anon, authenticated;
revoke execute on function public._apply_return_item(uuid, public.orders, uuid, text, integer, text, text, text) from public, anon, authenticated;
revoke execute on function public._return_disposition_allowed(text, text, text) from public, anon, authenticated;
revoke execute on function public.register_return(uuid, jsonb, text, text) from public, anon;
grant execute on function public.register_return(uuid, jsonb, text, text) to authenticated;

-- ===== 20261219050000_pickup_deadline.sql =====
-- 31.6 (#37): pickup deadline, reminder and overdue handling. Rules mirror
-- lib/orders/pickup-deadline.ts; change both together.
--   * Once the transfer is confirmed the customer has until the end of the 3rd
--     day (Asia/Taipei) to pick up: pickup_due_at is midnight starting day 4.
--   * The daily job sends one reminder in the 24 hours before the deadline.
--   * After the deadline the order becomes overdue and its token stops working.
--     Frozen items are deducted into the disposal pool; ambient gift boxes and
--     small items are released back to sellable stock. The customer is told.
--   * No money or points move: the refund policy is still to be confirmed.
-- Separate from release_expired, which handles the 24-hour transfer window.

alter table public.orders add column pickup_due_at timestamptz;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check check (status in (
    'pending_payment', 'ready_for_pickup', 'picked_up', 'returned', 'overdue', 'cancelled', 'refunded')) not valid;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in ('ready_for_pickup', 'pickup_reminder', 'pickup_overdue')) not valid;
create unique index notifications_once_per_order_idx on public.notifications (order_id, kind)
  where kind in ('pickup_reminder', 'pickup_overdue');

create index orders_pickup_due_idx on public.orders (pickup_due_at) where status = 'ready_for_pickup';

create or replace function public._pickup_due_from(p_from timestamptz)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select (((p_from at time zone 'Asia/Taipei')::date + 4)::timestamp) at time zone 'Asia/Taipei';
$$;

-- Orders already waiting for pickup get the full window from today.
update public.orders set pickup_due_at = public._pickup_due_from(now()) where status = 'ready_for_pickup';

create or replace function public._fulfill_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return;
  end if;

  loop
    v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
    exit when not exists (
      select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
    );
  end loop;
  update public.orders
    set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null,
        pickup_due_at = public._pickup_due_from(now())
    where id = v_order.id;

  if v_order.member_id is not null then
    perform public._add_points(
      v_order.member_id,
      public._points_earned_for(v_order.total),
      '訂單 ' || v_order.number || ' 累點',
      v_order.id
    );
    insert into public.notifications (member_id, kind, order_id)
      values (v_order.member_id, 'ready_for_pickup', v_order.id);
  end if;
end;
$$;

-- redeem_pickup: an overdue order is reported as such and cannot be redeemed.
create or replace function public.redeem_pickup(p_token text, p_location text, p_commit boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders
    where pickup_token = trim(p_token) and pickup_location_id = p_location
    order by (status = 'ready_for_pickup') desc, created_at desc
    limit 1 for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if v_order.status = 'picked_up' then return jsonb_build_object('status', 'already', 'order_id', v_order.id); end if;
  if v_order.status = 'overdue' then return jsonb_build_object('status', 'overdue', 'order_id', v_order.id); end if;
  if v_order.status <> 'ready_for_pickup' then return jsonb_build_object('status', 'not_ready', 'order_id', v_order.id); end if;
  if p_commit then
    perform public._deduct_order_reservations(v_order.id);
    update public.orders set status = 'picked_up', picked_up_at = now() where id = v_order.id;
  end if;
  return jsonb_build_object('status', 'ok', 'order_id', v_order.id);
end;
$$;

-- process_pickup_deadlines: daily Vercel Cron, service role. Idempotent.
create or replace function public.process_pickup_deadlines(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reminded integer;
  v_overdue integer := 0;
  v_order record;
  v_res record;
begin
  with sent as (
    insert into public.notifications (member_id, kind, order_id)
      select o.member_id, 'pickup_reminder', o.id
      from public.orders o
      where o.status = 'ready_for_pickup' and o.member_id is not null
        and o.pickup_due_at > p_now and o.pickup_due_at <= p_now + interval '1 day'
    on conflict do nothing
    returning 1
  )
  select count(*)::integer into v_reminded from sent;

  for v_order in
    select * from public.orders
    where status = 'ready_for_pickup' and pickup_due_at <= p_now
    for update skip locked
  loop
    for v_res in
      select r.lot_id, l.product_id, p.storage_type, sum(r.qty)::integer as qty
      from public.stock_reservations r
      join public.inventory_lots l on l.id = r.lot_id
      join public.products p on p.id = l.product_id
      where r.order_id = v_order.id
      group by r.lot_id, l.product_id, p.storage_type
    loop
      if v_res.storage_type = 'frozen' then
        update public.inventory_lots set qty = qty - v_res.qty where id = v_res.lot_id;
        insert into public.stock_disposals (source, order_id, product_id, lot_id, qty, reason)
          values ('overdue', v_order.id, v_res.product_id, v_res.lot_id, v_res.qty,
            '逾期未取（期限 ' || to_char(v_order.pickup_due_at at time zone 'Asia/Taipei' - interval '1 second', 'YYYY-MM-DD') || '）');
      end if;
    end loop;
    delete from public.stock_reservations where order_id = v_order.id;
    update public.orders set status = 'overdue' where id = v_order.id;
    if v_order.member_id is not null then
      insert into public.notifications (member_id, kind, order_id)
        values (v_order.member_id, 'pickup_overdue', v_order.id)
        on conflict do nothing;
    end if;
    v_overdue := v_overdue + 1;
  end loop;

  return jsonb_build_object('reminded', v_reminded, 'overdue', v_overdue);
end;
$$;

revoke execute on function public._pickup_due_from(timestamptz) from public, anon, authenticated;
revoke execute on function public.process_pickup_deadlines(timestamptz) from public, anon, authenticated;
grant execute on function public.process_pickup_deadlines(timestamptz) to service_role;

-- 記錄到 Supabase CLI 的 migration 歷史（表不存在就略過），之後用 CLI 查才不會以為沒套用。
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name) values
      ('20261219010000', 'pickup_transfer_only'),
      ('20261219020000', 'deduct_stock_at_pickup'),
      ('20261219021500', 'product_nutrition'),
      ('20261219030000', 'points_expiry'),
      ('20261219040000', 'returns_by_storage_type'),
      ('20261219050000', 'pickup_deadline')
    on conflict (version) do nothing;
  end if;
end $$;

commit;
