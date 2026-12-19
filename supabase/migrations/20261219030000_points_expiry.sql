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
