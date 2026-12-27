-- A recall takes its locks in the same order as orders and pickups, so that recalling a lot
-- while customers buy or collect the same dish makes one wait instead of deadlocking (40P01).
-- Before, recall_lot locked the recalled lot first and the other lots of the dish later, while
-- place_order locks them by id; Postgres then cancelled the customer's order.
--   recall_lot   same as 20261219240000 plus the locks before the first update

create or replace function public.recall_lot(p_lot_no text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := upper(btrim(coalesce(p_lot_no, '')));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_recall public.lot_recalls%rowtype;
  v_res record;
  v_got integer;
  v_moved integer := 0;
  v_short uuid[] := '{}';
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if length(v_reason) < 2 or length(v_reason) > 200 then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請寫明召回原因（2～200 字）');
  end if;
  -- One recall per lot number, even when two admins press at once.
  perform pg_advisory_xact_lock(hashtext('lot_recall:' || v_key));
  select * into v_recall from public.lot_recalls where lot_key = v_key;
  if found then return jsonb_build_object('ok', true, 'already', true, 'recall', public._recall_json(v_recall)); end if;
  if v_key = '' or not exists (select 1 from public.inventory_lots where upper(btrim(lot_no)) = v_key) then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '查無此批號');
  end if;
  if not exists (select 1 from public._recall_orders(v_key)) then
    return jsonb_build_object('ok', false, 'code', 'NO_ORDERS', 'message', '這個批號沒有已取貨的訂單');
  end if;

  -- Lock everything the recall touches before changing it: waiting orders, then the members
  -- to notify, then every lot of the dishes involved, each by id like the other functions.
  perform 1 from public.orders where id in (
    select r.order_id from public.stock_reservations r join public.inventory_lots l on l.id = r.lot_id
      where upper(btrim(l.lot_no)) = v_key)
    order by id for key share;
  perform 1 from public.members where id in (select x.member_id from public._recall_orders(v_key) x)
    order by id for key share;
  perform 1 from public.inventory_lots where product_id in (
    select product_id from public.inventory_lots where upper(btrim(lot_no)) = v_key)
    order by id for update;

  update public.inventory_lots set recalled_at = now() where upper(btrim(lot_no)) = v_key;

  -- Stop shipping: move open reservations to other lots of the same product and store.
  for v_res in
    select r.id, r.order_id, r.lot_id, r.qty, l.product_id, l.location_id
    from public.stock_reservations r
    join public.inventory_lots l on l.id = r.lot_id
    where upper(btrim(l.lot_no)) = v_key
    order by r.id
  loop
    perform 1 from public.inventory_lots where product_id = v_res.product_id and location_id = v_res.location_id for update;
    delete from public.stock_reservations where id = v_res.id;
    with moved as (
      insert into public.stock_reservations (order_id, lot_id, qty)
        select v_res.order_id, a.lot_id, a.qty from public._allocate_inventory(v_res.product_id, v_res.location_id, v_res.qty) a
      returning qty
    )
    select coalesce(sum(qty), 0) into v_got from moved;
    if v_got >= v_res.qty then
      v_moved := v_moved + 1;
    else
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_res.order_id, v_res.lot_id, v_res.qty - v_got);
      v_short := array_append(v_short, v_res.order_id);
    end if;
  end loop;

  insert into public.lot_recalls (lot_key, lot_no, product_name, reason, recalled_by, recalled_by_name,
      orders_count, members_notified, reservations_moved, orders_short)
    select v_key,
      (select lot_no from public.inventory_lots where upper(btrim(lot_no)) = v_key order by id limit 1),
      (select product_name from public._recall_orders(v_key) limit 1),
      v_reason, v_uid,
      coalesce((select nullif(display_name, '') from public.members where id = v_uid), '管理者'),
      (select count(*) from public._recall_orders(v_key)),
      (select count(distinct member_id) from public._recall_orders(v_key) where member_id is not null),
      v_moved,
      (select count(distinct x) from unnest(v_short) x)
    returning * into v_recall;

  insert into public.notifications (member_id, kind, order_id, recall_id)
    select distinct on (x.member_id) x.member_id, 'lot_recall', x.order_id, v_recall.id
    from public._recall_orders(v_key) x
    where x.member_id is not null
    order by x.member_id, x.order_number desc;

  return jsonb_build_object('ok', true, 'already', false, 'recall', public._recall_json(v_recall));
end;
$$;
revoke all on function public.recall_lot(text, text) from public, anon;
grant execute on function public.recall_lot(text, text) to authenticated;
