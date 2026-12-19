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
