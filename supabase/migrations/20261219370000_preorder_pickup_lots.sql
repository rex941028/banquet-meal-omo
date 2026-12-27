-- US-12.1 (#82), US-13.2 (#96): a preorder takes its lots from the store when it is picked up.
-- Rules mirror lib/preorders/rules.ts and lib/data/memory.ts; change them together.
-- Before, a preorder held nothing and its pickup deducted nothing: stock on record stayed too high,
-- no lot was recorded, and a recall of that lot never found the buyer.
--   * Picking up a preorder deducts the store's lots, earliest expiry first, and records them in
--     order_lot_allocations like any other order. Goods that are not on record are not handed
--     over: the scan answers no_stock with what is missing, until an admin registers them.
--   * Preordering still takes no stock on hand. From 3 days before its pickup date (暫定，待會館確認)
--     a paid preorder comes first: what it needs is not for sale, so goods registered for
--     preorders are not sold to someone else.
--   * An unclaimed preorder follows 31.6: frozen goods are written off with their lot.

-- What an order takes from the store, per product; a set counts as its dishes.
create or replace function public._preorder_units(p_order_id uuid)
returns table (product_id uuid, qty integer)
language sql
stable
set search_path = public
as $$
  select coalesce(b.product_id, i.product_id), sum(i.qty * coalesce(b.qty, 1))::integer
  from public.order_items i
  left join public.bundle_items b on b.bundle_id = i.product_id
  where i.order_id = p_order_id
  group by 1;
$$;

-- What paid preorders collect within 3 days, or are late to collect.
create or replace function public._preorders_due()
returns table (product_id uuid, location_id text, qty integer)
language sql
stable
security definer
set search_path = public
as $$
  select u.product_id, o.pickup_location_id, sum(u.qty)::integer
  from public.orders o
  cross join lateral public._preorder_units(o.id) u
  where o.status = 'ready_for_pickup'
    and o.preorder_pickup_on <= (now() at time zone 'Asia/Taipei')::date + 3
  group by 1, 2;
$$;

-- "薑母鴨 2 份、油飯 1 份" when the store's lots do not cover the order; null when they do.
create or replace function public._preorder_shortage(p_order_id uuid)
returns text
language sql
stable
set search_path = public
as $$
  select string_agg(p.name || ' ' || (u.qty - f.free) || ' 份', '、' order by p.name)
  from public.orders o
  cross join lateral public._preorder_units(o.id) u
  join public.products p on p.id = u.product_id
  cross join lateral (
    select coalesce(sum(a.free), 0) as free from public._inventory_lot_availability(u.product_id, o.pickup_location_id) a
  ) f
  where o.id = p_order_id and f.free < u.qty;
$$;

-- Holds the whole order, or nothing and says what is missing. Lots are locked in a fixed order (31.5).
create or replace function public._hold_preorder_stock(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_location text;
  v_missing text;
begin
  select pickup_location_id into v_location from public.orders where id = p_order_id;
  perform 1 from public.inventory_lots l
    where l.location_id = v_location and l.product_id in (select u.product_id from public._preorder_units(p_order_id) u)
    order by l.id for update;
  v_missing := public._preorder_shortage(p_order_id);
  if v_missing is null then
    insert into public.stock_reservations (order_id, lot_id, qty)
      select p_order_id, a.lot_id, a.qty
      from public._preorder_units(p_order_id) u
      cross join lateral public._allocate_inventory(u.product_id, v_location, u.qty) a;
  end if;
  return v_missing;
end;
$$;

-- Same as 20261219180000, less what preorders are about to collect.
create or replace function public._free_at(p_product uuid, p_location text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    coalesce((select sum(l.free) from public._inventory_lot_availability(p_product, p_location) l), 0)
    - coalesce((select d.qty from public._preorders_due() d where d.product_id = p_product and d.location_id = p_location), 0),
    0)::integer;
$$;

create or replace function public.product_availability()
returns table (product_id uuid, location_id text, available integer)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select l.product_id, l.location_id, greatest(sum(l.free) - coalesce(max(d.qty), 0), 0)::integer as available
    from public._inventory_lot_availability(null, null) l
    left join public._preorders_due() d on d.product_id = l.product_id and d.location_id = l.location_id
    group by l.product_id, l.location_id
  )
  select b.product_id, b.location_id, b.available from base b
  where not exists (select 1 from public.bundle_items x where x.bundle_id = b.product_id)
  union all
  select bi.bundle_id, loc.id, min(greatest(coalesce(base.available, 0), 0) / bi.qty)::integer
  from public.bundle_items bi
  cross join public.locations loc
  left join base on base.product_id = bi.product_id and base.location_id = loc.id
  group by bi.bundle_id, loc.id;
$$;

-- Same as 20261219340000, except that a gift is not taken from what preorders are about to collect.
create or replace function public._best_promotion(p_items jsonb, p_need jsonb, p_now timestamptz, p_location text)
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
        select public._free_at(r.gift_product_id, p_location)
      ) - coalesce((p_need ->> r.gift_product_id::text)::integer, 0) >= r.gift_qty)
  )
  select w.id, w.title, w.discount::integer,
    case when w.kind = 'spend_gift' then w.gift_product_id end,
    case when w.kind = 'spend_gift' then w.gift_qty end
  from worth w
  order by w.worth desc, (w.kind = 'spend_gift'), w.ends_at, w.id
  limit 1;
$$;

-- Same as 20261219050000, except for preorders.
create or replace function public.redeem_pickup(p_token text, p_location text, p_commit boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_missing text;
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
  if v_order.preorder_campaign_id is not null then
    if p_commit then v_missing := public._hold_preorder_stock(v_order.id); else v_missing := public._preorder_shortage(v_order.id); end if;
    if v_missing is not null then
      return jsonb_build_object('status', 'no_stock', 'order_id', v_order.id, 'missing', v_missing);
    end if;
  end if;
  if p_commit then
    perform public._deduct_order_reservations(v_order.id);
    update public.orders set status = 'picked_up', picked_up_at = now() where id = v_order.id;
  end if;
  return jsonb_build_object('status', 'ok', 'order_id', v_order.id);
end;
$$;

-- Same as 20261219250000, except that an overdue preorder takes its lots first, when they are on record.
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
    if v_order.preorder_campaign_id is not null then perform public._hold_preorder_stock(v_order.id); end if;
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
        v_claw := least(public._money_share(public._order_points_earned(v_order.id), v_order.subtotal, v_value), v_balance);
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

revoke execute on function public._preorder_units(uuid) from public, anon, authenticated, service_role;
revoke execute on function public._preorders_due() from public, anon, authenticated, service_role;
revoke execute on function public._preorder_shortage(uuid) from public, anon, authenticated, service_role;
revoke execute on function public._hold_preorder_stock(uuid) from public, anon, authenticated, service_role;
revoke execute on function public._free_at(uuid, text) from public, anon, authenticated;
