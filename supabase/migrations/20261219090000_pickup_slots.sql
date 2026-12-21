-- 31.7 (#18): choose a pickup time slot with a quota. Rules mirror
-- lib/orders/pickup-slots.ts; change both together.
--   * Each store has three slots a day (11–14, 14–17, 17–20, Asia/Taipei) for
--     the next 14 days, 20 orders each. The daily job keeps the window filled.
--   * Placing an order books its slot in the same transaction; a full slot is
--     refused. Cancelling (by the member or by the 24-hour transfer job) gives
--     the place back once.
--   * The member may move to another slot that still has room while the order
--     is waiting for the transfer or for pickup, but never past the pickup
--     deadline. The move is atomic.
--   * Once paid, the pickup deadline is the later of the 5-day rule and the end
--     of the chosen slot's day.

create table public.pickup_slots (
  id uuid primary key default gen_random_uuid(),
  location_id text not null references public.locations (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null check (capacity > 0),
  booked integer not null default 0,
  constraint slot_order check (ends_at > starts_at),
  constraint slot_quota check (booked between 0 and capacity),
  unique (location_id, starts_at)
);
alter table public.pickup_slots enable row level security;
create policy pickup_slots_read on public.pickup_slots for select using (true);

alter table public.orders add column pickup_slot_id uuid references public.pickup_slots (id);
create index orders_pickup_slot_idx on public.orders (pickup_slot_id);

-- A slot can be chosen from now until 14 days ahead; it must not have started.
create or replace function public._slot_bookable(p_starts_at timestamptz, p_now timestamptz)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_starts_at > p_now and p_starts_at <= p_now + interval '14 days';
$$;

-- ensure_pickup_slots: daily job and seed. Idempotent.
create or replace function public.ensure_pickup_slots(p_days integer default 14, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with wanted as (
    select l.id as location_id,
      ((((p_now at time zone 'Asia/Taipei')::date + d)::timestamp + make_interval(hours => h)) at time zone 'Asia/Taipei') as starts_at
    from public.locations l
    cross join generate_series(0, p_days) as d
    cross join unnest(array[11, 14, 17]) as h
    where l.type = 'store'
  ), added as (
    insert into public.pickup_slots (location_id, starts_at, ends_at, capacity)
      select location_id, starts_at, starts_at + interval '3 hours', 20 from wanted
      where starts_at > p_now
    on conflict (location_id, starts_at) do nothing
    returning 1
  )
  select count(*)::integer into v_count from added;
  return v_count;
end;
$$;
select public.ensure_pickup_slots();

-- Give the place back (cancellations only; called once per order because the
-- callers only act on pending orders).
create or replace function public._release_slot(p_order uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.pickup_slots s set booked = s.booked - 1
    from public.orders o
    where o.id = p_order and s.id = o.pickup_slot_id and s.booked > 0;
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
  v_quote record;
  v_invoice record;
  v_slot public.pickup_slots%rowtype;
  v_slot_id uuid;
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
    subtotal, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code, pickup_slot_id)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_quote.points_used, v_quote.total, v_location, now() + interval '24 hours',
    v_invoice.invoice_type, v_invoice.carrier, v_invoice.tax_id, v_invoice.donation_code, v_slot.id);
  if v_slot.id is not null then
    update public.pickup_slots set booked = booked + 1 where id = v_slot.id;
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

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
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
  perform public._refund_order_points(v_order.id, v_order.points_used,
    '訂單 ' || v_order.number || ' 取消，退回折抵點數');
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

-- Paid orders: the deadline also covers the end of the chosen slot's day.
create or replace function public._fulfill_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
  v_slot_end timestamptz;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return;
  end if;
  select ends_at into v_slot_end from public.pickup_slots where id = v_order.pickup_slot_id;

  loop
    v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
    exit when not exists (
      select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
    );
  end loop;
  update public.orders
    set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null,
        pickup_due_at = greatest(public._pickup_due_from(now()),
          coalesce((((v_slot_end at time zone 'Asia/Taipei')::date + 1)::timestamp) at time zone 'Asia/Taipei', now()))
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

-- reschedule_pickup: the member moves their order to another slot. Atomic.
create or replace function public.reschedule_pickup(p_order uuid, p_slot uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_target public.pickup_slots%rowtype;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_order from public.orders where id = p_order and member_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if v_order.status not in ('pending_payment', 'ready_for_pickup')
     or (v_order.pickup_due_at is not null and v_order.pickup_due_at <= now()) then
    return jsonb_build_object('ok', false, 'reason', 'NOT_CHANGEABLE');
  end if;
  if v_order.pickup_slot_id = p_slot then return jsonb_build_object('ok', true, 'already', true); end if;
  -- Lock both slots in a fixed order so two moves cannot deadlock.
  perform 1 from public.pickup_slots where id in (p_slot, v_order.pickup_slot_id) order by id for update;
  select * into v_target from public.pickup_slots where id = p_slot;
  if not found or v_target.location_id <> v_order.pickup_location_id or not public._slot_bookable(v_target.starts_at, now())
     or (v_order.pickup_due_at is not null and v_target.ends_at > v_order.pickup_due_at) then
    return jsonb_build_object('ok', false, 'reason', 'SLOT_INVALID');
  end if;
  if v_target.booked >= v_target.capacity then return jsonb_build_object('ok', false, 'reason', 'SLOT_FULL'); end if;
  perform public._release_slot(v_order.id);
  update public.pickup_slots set booked = booked + 1 where id = p_slot;
  update public.orders set pickup_slot_id = p_slot where id = v_order.id;
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke execute on function public._slot_bookable(timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public._release_slot(uuid) from public, anon, authenticated;
revoke execute on function public.ensure_pickup_slots(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.ensure_pickup_slots(integer, timestamptz) to service_role;
revoke execute on function public.reschedule_pickup(uuid, uuid) from public, anon;
grant execute on function public.reschedule_pickup(uuid, uuid) to authenticated;
revoke execute on function public.place_order(jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, boolean, jsonb) to authenticated;
