-- 21.1 (#90): member tiers by net spend over the last 12 months, with a points multiplier.
-- Rules mirror lib/members/tiers.ts and memory.ts; change them together. Thresholds are provisional.
--   * Spend = picked-up (or later returned) orders whose pickup is within 12 months, minus money
--     refunded for returns. Cancelled or never-picked-up orders never count.
--   * The tier is worked out again from that source data on pickup, on a return refund and by the
--     daily job, so a re-run gives the same answer. A change is logged only when the tier moves.
--   * Points are earned when the transfer is confirmed, at the member's tier at that moment; the
--     ledger keeps the multiplier. Clawbacks on return or overdue use what the order actually
--     earned (_order_points_earned), so a tier change never claws back more or less than was given.
--   * Tier rows live in their own table: members may update their own members row, not their tier.

create or replace function public._member_tier_rule(p_tier text)
returns table (tier text, label text, min_spend integer, multiplier_pct integer)
language sql
immutable
set search_path = public
as $$
  select r.tier, r.label, r.min_spend, r.multiplier_pct
  from (values ('regular', '一般會員', 0, 100), ('silver', '銀卡會員', 3000, 150), ('gold', '金卡會員', 8000, 200))
    as r (tier, label, min_spend, multiplier_pct)
  where r.tier = coalesce(p_tier, 'regular');
$$;

create or replace function public._member_tier_for(p_spend integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_spend >= 8000 then 'gold' when p_spend >= 3000 then 'silver' else 'regular' end;
$$;

create or replace function public._multiplier_text(p_pct integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_pct % 100 = 0 then (p_pct / 100)::text else to_char(p_pct / 100.0, 'FM9990.0') end || ' 倍';
$$;

create table public.member_tiers (
  member_id uuid primary key references public.members (id) on delete cascade,
  tier text not null default 'regular' check (tier in ('regular', 'silver', 'gold')),
  spend integer not null default 0 check (spend >= 0),
  updated_at timestamptz not null default now()
);
alter table public.member_tiers enable row level security;
create policy member_tiers_read on public.member_tiers for select using (member_id = auth.uid() or public.is_admin());

create table public.member_tier_changes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  from_tier text not null check (from_tier in ('regular', 'silver', 'gold')),
  to_tier text not null check (to_tier in ('regular', 'silver', 'gold') and to_tier <> from_tier),
  spend integer not null check (spend >= 0),
  reason text not null,
  created_at timestamptz not null default now()
);
create index member_tier_changes_member_idx on public.member_tier_changes (member_id, created_at desc);
alter table public.member_tier_changes enable row level security;
create policy member_tier_changes_read on public.member_tier_changes for select using (member_id = auth.uid() or public.is_admin());

alter table public.point_ledger add column multiplier_pct integer
  check (multiplier_pct is null or (kind = 'earn' and multiplier_pct between 100 and 1000));

create or replace function public._member_current_tier(p_member uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select tier from public.member_tiers where member_id = p_member), 'regular');
$$;

-- What an order actually earned, whatever tier it was paid at.
create or replace function public._order_points_earned(p_order uuid)
returns integer
language sql
stable
set search_path = public
as $$
  select coalesce(sum(delta), 0)::integer from public.point_ledger where order_id = p_order and kind = 'earn';
$$;

create or replace function public._member_tier_spend(p_member uuid, p_now timestamptz)
returns integer
language sql
stable
set search_path = public
as $$
  select coalesce(sum(greatest(o.total - coalesce((
      select sum(f.amount) from public.order_refunds f where f.order_id = o.id and f.source = 'return'), 0), 0)), 0)::integer
  from public.orders o
  where o.member_id = p_member
    and o.status in ('picked_up', 'returned')
    and o.picked_up_at > p_now - interval '12 months';
$$;

create or replace function public._refresh_member_tier(p_member uuid, p_reason text, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_spend integer;
  v_tier text;
  v_before text;
begin
  if p_member is null then return false; end if;
  insert into public.member_tiers (member_id) values (p_member) on conflict (member_id) do nothing;
  select tier into v_before from public.member_tiers where member_id = p_member for update;
  v_spend := public._member_tier_spend(p_member, p_now);
  v_tier := public._member_tier_for(v_spend);
  update public.member_tiers set tier = v_tier, spend = v_spend, updated_at = p_now
    where member_id = p_member and (tier <> v_tier or spend <> v_spend);
  if v_tier = v_before then return false; end if;
  insert into public.member_tier_changes (member_id, from_tier, to_tier, spend, reason, created_at)
    values (p_member, v_before, v_tier, v_spend, p_reason, p_now);
  return true;
end;
$$;

-- Daily job: old orders leave the 12-month window. Re-running changes nothing more.
create or replace function public.refresh_member_tiers(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_changed integer := 0;
begin
  for v_member in select id from public.members order by id loop
    if public._refresh_member_tier(v_member, '每日重算（近 12 個月）', p_now) then v_changed := v_changed + 1; end if;
  end loop;
  return v_changed;
end;
$$;

create or replace function public._tier_on_pickup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._refresh_member_tier(new.member_id, '訂單 ' || new.number || ' 取貨');
  return null;
end;
$$;
create trigger orders_tier_on_pickup after update of status on public.orders
  for each row when (new.status = 'picked_up' and old.status is distinct from 'picked_up' and new.member_id is not null)
  execute function public._tier_on_pickup();

create or replace function public._tier_on_return_refund()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = new.order_id;
  perform public._refresh_member_tier(v_order.member_id, '訂單 ' || v_order.number || ' 退貨');
  return null;
end;
$$;
-- A return with several items inserts its refund once and raises the amount per item, so watch both.
create trigger order_refunds_tier_on_return after insert or update of amount on public.order_refunds
  for each row when (new.source = 'return') execute function public._tier_on_return_refund();

-- Earn at the member's tier (was the base rate). Otherwise unchanged from 20261219190000_preorders.sql.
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
  v_rule record;
  v_points integer;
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
          coalesce((((v_slot_end at time zone 'Asia/Taipei')::date + 1)::timestamp) at time zone 'Asia/Taipei', now()),
          coalesce(public._pickup_due_from((v_order.preorder_pickup_on::timestamp) at time zone 'Asia/Taipei'), now()))
    where id = v_order.id;

  if v_order.member_id is not null then
    -- 21.1: earn at the member's current tier; the ledger keeps the multiplier.
    select * into v_rule from public._member_tier_rule(public._member_current_tier(v_order.member_id));
    v_points := floor(greatest(v_order.total, 0)::bigint * v_rule.multiplier_pct / 10000)::integer;
    perform public._add_points(
      v_order.member_id,
      v_points,
      '訂單 ' || v_order.number || ' 累點' ||
        case when v_rule.multiplier_pct > 100 then '（' || v_rule.label || ' ' || public._multiplier_text(v_rule.multiplier_pct) || '）' else '' end,
      v_order.id
    );
    if v_points > 0 then
      update public.point_ledger set multiplier_pct = v_rule.multiplier_pct
        where id = (select id from public.point_ledger where order_id = v_order.id and kind = 'earn' order by created_at desc, id desc limit 1);
    end if;
    insert into public.notifications (member_id, kind, order_id)
      values (v_order.member_id, 'ready_for_pickup', v_order.id);
  end if;
end;
$$;

-- Claw back what the order actually earned. Otherwise unchanged from 20261219040000_returns_by_storage_type.sql.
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
      (public._order_points_earned(v_order.id)::bigint * (v_value_before + v_value) / v_order.subtotal)::integer - v_claw_done, 0),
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

-- Claw back what the order actually earned. Otherwise unchanged from 20261219060000_refunds_and_rule_updates.sql.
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

revoke execute on function public._member_current_tier(uuid) from public, anon, authenticated;
revoke execute on function public._order_points_earned(uuid) from public, anon, authenticated;
revoke execute on function public._member_tier_spend(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public._refresh_member_tier(uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function public._tier_on_pickup() from public, anon, authenticated;
revoke execute on function public._tier_on_return_refund() from public, anon, authenticated;
revoke execute on function public.refresh_member_tiers(timestamptz) from public, anon, authenticated;
grant execute on function public.refresh_member_tiers(timestamptz) to service_role;
