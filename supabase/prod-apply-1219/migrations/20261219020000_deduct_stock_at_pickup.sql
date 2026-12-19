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
