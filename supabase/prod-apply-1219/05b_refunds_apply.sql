-- 正式套用：20261219060000_refunds_and_rule_updates（PR #74）。跟部署 PR #74 的網站版本排在同一段時間。
-- 會把目前等待取貨的訂單期限延長 2 天（取貨期限改成 5 天）。
begin;

-- Rule updates after comparing with industry practice and the Consumer
-- Protection Act (docs/policy-research.md). Mirrors lib/orders/pickup-deadline.ts,
-- lib/refunds/rules.ts and lib/points/rules.ts; change them together.
--   * Pickup window: end of the 5th day (Asia/Taipei) after the transfer is
--     confirmed, in line with 7-ELEVEN frozen pickup and Shopee store pickup.
--   * Overdue: frozen items stay written off and are not refunded (excluded
--     from the 7-day withdrawal right, which the shop states before checkout).
--     Ambient gift boxes and small items go back on sale, so their share of
--     the paid amount is refunded and their share of points is settled the same
--     way as a return.
--   * Every registered return and every overdue refund gets a refund record due
--     15 days later (Consumer Protection Act art. 19-2). Staff mark it paid.
--   * Members are reminded once per credit 30 days before points expire.

-- 1. Pickup window: 5 days. Orders already waiting get the 2 extra days.
create or replace function public._pickup_due_from(p_from timestamptz)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select (((p_from at time zone 'Asia/Taipei')::date + 6)::timestamp) at time zone 'Asia/Taipei';
$$;
update public.orders set pickup_due_at = pickup_due_at + interval '2 days'
  where status = 'ready_for_pickup' and pickup_due_at is not null;

-- 2. Refund records.
create table public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  source text not null check (source in ('return', 'overdue')),
  return_id uuid unique references public.order_returns (id),
  amount integer not null check (amount >= 0),
  due_at timestamptz not null,
  refunded_at timestamptz,
  refunded_by uuid references public.members (id),
  created_at timestamptz not null default now(),
  constraint refund_source_shape check ((source = 'return') = (return_id is not null)),
  constraint refund_paid_shape check ((refunded_at is null) = (refunded_by is null))
);
create unique index order_refunds_one_overdue_idx on public.order_refunds (order_id) where source = 'overdue';
create index order_refunds_open_idx on public.order_refunds (due_at) where refunded_at is null;

alter table public.order_refunds enable row level security;
create policy order_refunds_staff_read on public.order_refunds for select using (public.is_staff());
create policy order_refunds_member_read on public.order_refunds for select using (
  exists (select 1 from public.orders o where o.id = order_id and o.member_id = auth.uid()));

-- Money share of an order, cumulative so that partial refunds add up to the total exactly.
create or replace function public._money_share(p_total integer, p_subtotal integer, p_value integer)
returns integer
language sql
immutable
set search_path = public
as $$
  select case when coalesce(p_subtotal, 0) <= 0 then 0
    else (p_total::bigint * least(p_value, p_subtotal) / p_subtotal)::integer end;
$$;

-- A registered return owes the paid share of its items. Runs per inserted item
-- so the record always matches the items written so far in the same return.
create or replace function public._sync_return_refund()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_value integer;
  v_other integer;
begin
  select o.* into v_order from public.orders o join public.order_returns r on r.order_id = o.id where r.id = new.return_id;
  select coalesce(sum(i.qty * oi.unit_price), 0) into v_value
    from public.order_return_items i
    join public.order_returns r on r.id = i.return_id
    join public.order_items oi on oi.order_id = r.order_id and oi.product_id = i.product_id
    where r.order_id = v_order.id;
  select coalesce(sum(amount), 0) into v_other from public.order_refunds
    where order_id = v_order.id and source = 'return' and return_id <> new.return_id;
  insert into public.order_refunds (order_id, source, return_id, amount, due_at)
    values (v_order.id, 'return', new.return_id,
      greatest(public._money_share(v_order.total, v_order.subtotal, v_value) - v_other, 0), now() + interval '15 days')
    on conflict (return_id) do update set amount = excluded.amount;
  return new;
end;
$$;
create trigger order_return_items_refund after insert on public.order_return_items
  for each row execute function public._sync_return_refund();

-- mark_refund_paid: store staff, once the money has been sent back. Idempotent.
create or replace function public.mark_refund_paid(p_refund uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_refund public.order_refunds%rowtype;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_refund from public.order_refunds where id = p_refund for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if v_refund.refunded_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  update public.order_refunds set refunded_at = now(), refunded_by = auth.uid() where id = p_refund;
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

-- 3. Overdue: refund what goes back on sale.
create or replace function public.process_pickup_deadlines(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reminded integer;
  v_overdue integer := 0;
  v_refunds integer := 0;
  v_order record;
  v_res record;
  v_value integer;
  v_claw integer;
  v_balance integer;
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

    select coalesce(sum(oi.qty * oi.unit_price), 0) into v_value
      from public.order_items oi join public.products p on p.id = oi.product_id
      where oi.order_id = v_order.id and p.storage_type <> 'frozen';
    if v_value > 0 then
      insert into public.order_refunds (order_id, source, amount, due_at)
        values (v_order.id, 'overdue', public._money_share(v_order.total, v_order.subtotal, v_value), p_now + interval '15 days')
        on conflict do nothing;
      v_refunds := v_refunds + 1;
      if v_order.member_id is not null then
        perform public._refund_order_points(v_order.id, public._money_share(v_order.points_used, v_order.subtotal, v_value),
          '訂單 ' || v_order.number || ' 逾期未取，退回常溫商品的折抵點數');
        perform public._expire_member_points(v_order.member_id);
        select points into v_balance from public.members where id = v_order.member_id;
        v_claw := least(public._money_share(public._points_earned_for(v_order.total), v_order.subtotal, v_value), v_balance);
        if v_claw > 0 then
          perform public._add_points(v_order.member_id, -v_claw,
            '訂單 ' || v_order.number || ' 逾期未取，扣回常溫商品的累積點數', v_order.id, 'clawback');
        end if;
      end if;
    end if;

    if v_order.member_id is not null then
      insert into public.notifications (member_id, kind, order_id)
        values (v_order.member_id, 'pickup_overdue', v_order.id)
        on conflict do nothing;
    end if;
    v_overdue := v_overdue + 1;
  end loop;

  return jsonb_build_object('reminded', v_reminded, 'overdue', v_overdue, 'refunds', v_refunds);
end;
$$;

-- 4. Points expiry reminder, once per credit.
alter table public.notifications add column point_entry_id uuid references public.point_ledger (id);
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'ready_for_pickup', 'pickup_reminder', 'pickup_overdue', 'points_expiring')) not valid;
create unique index notifications_once_per_credit_idx on public.notifications (point_entry_id)
  where kind = 'points_expiring';

create or replace function public.remind_expiring_points(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with sent as (
    insert into public.notifications (member_id, kind, point_entry_id)
      select l.member_id, 'points_expiring', l.id
      from public.point_ledger l
      where l.remaining > 0 and l.expires_at > p_now and l.expires_at <= p_now + interval '30 days'
    on conflict do nothing
    returning 1
  )
  select count(*)::integer into v_count from sent;
  return v_count;
end;
$$;

revoke execute on function public._money_share(integer, integer, integer) from public, anon, authenticated;
revoke execute on function public._sync_return_refund() from public, anon, authenticated;
revoke execute on function public.mark_refund_paid(uuid) from public, anon;
grant execute on function public.mark_refund_paid(uuid) to authenticated;
revoke execute on function public.remind_expiring_points(timestamptz) from public, anon, authenticated;
grant execute on function public.remind_expiring_points(timestamptz) to service_role;
revoke execute on function public.process_pickup_deadlines(timestamptz) from public, anon, authenticated;
grant execute on function public.process_pickup_deadlines(timestamptz) to service_role;

do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name)
    values ('20261219060000', 'refunds_and_rule_updates')
    on conflict (version) do nothing;
  end if;
end $$;

commit;
