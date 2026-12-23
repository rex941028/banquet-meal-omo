-- US-13.2 (#96): admins recall a lot number. Rules mirror recallLot in lib/data/memory.ts;
-- change both together.
--   * Lookup and recall are admin only. A lot number that matches no lot, or whose lots no
--     picked-up order took, finds nothing and creates no recall.
--   * A recall marks every lot with that number recalled_at: it is never sold or reserved
--     again (_inventory_lot_availability). Open orders holding it are moved to other lots of
--     the same product and store; what cannot be moved stays and is counted as short.
--   * Each member who picked the lot up gets one lot_recall notice, linked to their latest
--     such order. The same lot number is recalled once; a second call returns the first.
--   * Recall records are never changed or deleted.

alter table public.inventory_lots add column recalled_at timestamptz;

-- Expired (30.3) and recalled (US-13.2) lots no longer count as sellable.
create or replace function public._inventory_lot_availability(p_product uuid, p_location text)
returns table (lot_id text, product_id uuid, location_id text, expires_on date, free bigint)
language sql
stable
set search_path = public
as $$
  select l.id, l.product_id, l.location_id, l.expires_on,
         l.qty - coalesce((
           select sum(r.qty) from public.stock_reservations r where r.lot_id = l.id
         ), 0)
  from public.inventory_lots l
  where ((p_product is null and p_location is null)
     or (l.product_id = p_product and l.location_id = p_location))
    and l.expires_on >= (now() at time zone 'Asia/Taipei')::date
    and l.recalled_at is null;
$$;
revoke execute on function public._inventory_lot_availability(uuid, text) from public, anon, authenticated, service_role;

create table public.lot_recalls (
  id uuid primary key default gen_random_uuid(),
  lot_key text not null unique,
  lot_no text not null,
  product_name text not null,
  reason text not null check (length(btrim(reason)) between 2 and 200),
  recalled_by uuid not null references public.members (id),
  recalled_by_name text not null,
  orders_count integer not null check (orders_count > 0),
  members_notified integer not null check (members_notified >= 0),
  reservations_moved integer not null check (reservations_moved >= 0),
  orders_short integer not null check (orders_short >= 0),
  created_at timestamptz not null default now()
);
alter table public.lot_recalls enable row level security;
create policy lot_recalls_admin_read on public.lot_recalls for select using (public.is_admin());

create or replace function public._lot_recalls_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'lot recalls cannot be changed or deleted' using errcode = '42501';
end;
$$;
create trigger lot_recalls_immutable before update or delete on public.lot_recalls
  for each row execute function public._lot_recalls_immutable();

alter table public.notifications add column recall_id uuid references public.lot_recalls (id);
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'ready_for_pickup', 'pickup_reminder', 'pickup_overdue', 'points_expiring', 'back_in_stock', 'lot_recall')) not valid;
create unique index notifications_once_per_recall_idx on public.notifications (recall_id, member_id) where kind = 'lot_recall';

-- Picked-up (or later returned) orders that took units of a lot number.
create or replace function public._recall_orders(p_key text)
returns table (order_id uuid, order_number text, member_id uuid, member_name text, masked_phone text, product_name text, qty integer)
language sql
stable
set search_path = public
as $$
  select o.id, o.number, o.member_id,
    coalesce(nullif(m.display_name, ''), '會員'),
    case when length(regexp_replace(coalesce(m.phone, ''), '\D', '', 'g')) = 10
      then left(regexp_replace(m.phone, '\D', '', 'g'), 4) || '-***-' || right(regexp_replace(m.phone, '\D', '', 'g'), 3)
      else '****' end,
    p.name, a.qty
  from public.order_lot_allocations a
  join public.inventory_lots l on l.id = a.lot_id and upper(btrim(l.lot_no)) = p_key
  join public.orders o on o.id = a.order_id and o.status in ('picked_up', 'returned')
  left join public.members m on m.id = o.member_id
  join public.products p on p.id = a.product_id
  order by o.number;
$$;
revoke execute on function public._recall_orders(text) from public, anon, authenticated, service_role;

create or replace function public._recall_json(r public.lot_recalls)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'lot_no', r.lot_no, 'product_name', r.product_name, 'reason', r.reason,
    'recalled_by_name', r.recalled_by_name, 'orders_count', r.orders_count, 'members_notified', r.members_notified,
    'reservations_moved', r.reservations_moved, 'orders_short', r.orders_short, 'created_at', r.created_at);
$$;
revoke execute on function public._recall_json(public.lot_recalls) from public, anon, authenticated, service_role;

create or replace function public.lot_recall_preview(p_lot_no text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text := upper(btrim(coalesce(p_lot_no, '')));
  v_lot public.inventory_lots%rowtype;
  v_recall public.lot_recalls%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_lot from public.inventory_lots where upper(btrim(lot_no)) = v_key order by id limit 1;
  if v_key = '' or not found then return null; end if;
  select * into v_recall from public.lot_recalls where lot_key = v_key;
  return jsonb_build_object(
    'lot_no', v_lot.lot_no,
    'product_name', (select name from public.products where id = v_lot.product_id),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('order_id', x.order_id, 'order_number', x.order_number, 'member_name', x.member_name,
        'masked_phone', x.masked_phone, 'product_name', x.product_name, 'qty', x.qty)) from public._recall_orders(v_key) x), '[]'::jsonb),
    'recall', case when v_recall.id is null then null else public._recall_json(v_recall) end);
end;
$$;
revoke all on function public.lot_recall_preview(text) from public, anon;
grant execute on function public.lot_recall_preview(text) to authenticated;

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
