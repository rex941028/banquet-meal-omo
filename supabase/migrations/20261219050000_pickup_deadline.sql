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
