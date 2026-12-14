-- Phase 2B: Pickup slot quota control (31.7 #18 / 31.5 #26), strict product publish gate
-- (31.8 #38), and inventory lot provenance & public packaging QR trace (12.10 #45).

-- 1. Pickup slots table + order linkage.
create table public.pickup_slots (
  id          text primary key,
  location_id text not null references public.locations (id),
  slot_date   date not null,
  label       text not null,
  capacity    integer not null check (capacity >= 0),
  reserved    integer not null default 0 check (reserved >= 0 and reserved <= capacity),
  is_open     boolean not null default true
);

create index pickup_slots_loc_date_idx on public.pickup_slots (location_id, slot_date, id);

alter table public.pickup_slots enable row level security;

create policy "pickup_slots_public_read"
  on public.pickup_slots
  for select
  using (true);

alter table public.orders
  add column if not exists pickup_slot_id text references public.pickup_slots (id);

insert into public.pickup_slots (id, location_id, slot_date, label, capacity, reserved, is_open)
select v.id, v.location_id, v.slot_date, v.label, v.capacity, v.reserved, v.is_open
from (
  values
    ('slot-tomorrow-noon', 'st-hall', (now() at time zone 'Asia/Taipei')::date + 1, '明日午間 11:30–13:30', 6, 2, true),
    ('slot-tomorrow-eve',  'st-hall', (now() at time zone 'Asia/Taipei')::date + 1, '明日晚間 17:30–19:30', 6, 5, true),
    ('slot-today-eve',     'st-hall', (now() at time zone 'Asia/Taipei')::date,     '今日晚間 17:30–19:30', 4, 4, true)
) as v(id, location_id, slot_date, label, capacity, reserved, is_open)
where exists (select 1 from public.locations l where l.id = v.location_id)
on conflict (id) do nothing;

-- 2. Replace place_order (drop 7-arg signature first to avoid overload ambiguity).
drop function if exists public.place_order(jsonb, text, text, boolean, text, jsonb, text);

create or replace function public.place_order(
  p_lines jsonb,
  p_fulfillment text,
  p_event_id text,
  p_use_points boolean,
  p_payment_method text,
  p_address jsonb,
  p_channel text default 'online',
  p_pickup_slot_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._location_for(p_fulfillment);
  v_line record;
  v_product public.products%rowtype;
  v_available integer;
  v_subtotal integer := 0;
  v_event_discount integer := 0;
  v_quote record;
  v_event_id text := null;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
  v_hold interval;
  v_slot_id text := nullif(trim(coalesce(p_pickup_slot_id, '')), '');
  v_slot public.pickup_slots%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if p_fulfillment not in ('delivery', 'pickup')
     or p_payment_method not in ('bank_transfer', 'card', 'atm', 'cvs') then
    raise exception 'invalid fulfillment or payment method';
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  if p_fulfillment = 'delivery' and p_address is null then
    return jsonb_build_object('ok', false, 'code', 'ADDRESS_REQUIRED', 'message', '請填寫收件地址');
  end if;

  if p_fulfillment = 'pickup' and v_slot_id is not null then
    select * into v_slot from public.pickup_slots where id = v_slot_id for update;
    if not found or v_slot.location_id <> v_location or not v_slot.is_open or v_slot.reserved >= v_slot.capacity then
      return jsonb_build_object(
        'ok', false,
        'code', 'SLOT_FULL',
        'message', '此時段自取名額已滿，請改選其他時段'
      );
    end if;
  end if;

  select * into v_member from public.members where id = auth.uid() for update;

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug;
    if not found or not v_product.is_active or v_product.status <> 'ready' then
      return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE',
        'message', '有商品已下架，請回購物車確認', 'slug', v_line.slug);
    end if;
    perform 1 from public.inventory_lots
      where product_id = v_product.id and location_id = v_location for update;
    select coalesce(sum(l.free), 0) into v_available
      from public._inventory_lot_availability(v_product.id, v_location) l;
    if v_available < v_line.qty then
      return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
        'message', v_product.name || case when p_fulfillment = 'pickup' then '門市自取' else '冷凍宅配' end
                   || '庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
    end if;
    v_subtotal := v_subtotal + v_product.price * v_line.qty;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  if p_event_id is not null then
    select id, case when now() <= valid_until then discount_amount else 0 end
      into v_event_id, v_event_discount
      from public.events where id = p_event_id;
    v_event_discount := coalesce(v_event_discount, 0);
  end if;

  select * into v_quote
    from public._compute_order_quote(v_subtotal, p_fulfillment, v_event_discount, v_member.points, p_use_points);
  v_hold := case
    when p_payment_method = 'bank_transfer' then interval '24 hours'
    when p_payment_method = 'card' then interval '30 minutes'
    else interval '3 days'
  end;
  v_number := public._next_order_number();

  if p_fulfillment = 'pickup' and v_slot_id is not null then
    update public.pickup_slots set reserved = reserved + 1 where id = v_slot.id;
  end if;

  insert into public.orders (id, number, member_id, channel, event_id, fulfillment, status, payment_method,
    subtotal, shipping_fee, discount, points_used, total, pickup_location_id, pickup_slot_id, pickup_slot_label,
    shipping_address, expires_at)
  values (v_order_id, v_number, v_member.id,
    case when v_event_id is not null then 'qr' else coalesce(nullif(p_channel, 'qr'), 'online') end,
    v_event_id, p_fulfillment, 'pending_payment', p_payment_method,
    v_subtotal, v_quote.shipping_fee, v_quote.discount, v_quote.points_used, v_quote.total,
    case when p_fulfillment = 'pickup' then v_location end,
    case when p_fulfillment = 'pickup' then v_slot.id else null end,
    case when p_fulfillment = 'pickup' and v_slot.id is not null then v_slot.label else null end,
    p_address, now() + v_hold);

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug;
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, v_product.id, v_product.name, v_line.qty, v_product.price);
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_product.id, v_location, v_line.qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_order_id, v_lot.lot_id, v_lot.qty);
    end loop;
  end loop;

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

revoke all on function public.place_order(jsonb, text, text, boolean, text, jsonb, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, boolean, text, jsonb, text, text) to authenticated;

-- 3. Idempotent pickup slot release on cancel_order, staff_cancel_transfer_order, release_expired, refund_order.
create or replace function public.cancel_order(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.member_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'message', '只有待付款訂單才能取消');
  end if;

  delete from public.stock_reservations where order_id = v_order.id;

  if v_order.pickup_slot_id is not null then
    update public.pickup_slots
      set reserved = greatest(0, reserved - 1)
      where id = v_order.pickup_slot_id;
  end if;

  if v_order.member_id is not null and v_order.points_used > 0 then
    perform 1 from public.members where id = v_order.member_id for update;
    perform public._add_points(
      v_order.member_id,
      v_order.points_used,
      '訂單 ' || v_order.number || ' 取消，退回折抵點數',
      v_order.id
    );
  end if;

  update public.orders
    set status = 'cancelled', expires_at = null
    where id = v_order.id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

create or replace function public.staff_cancel_transfer_order(p_order uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.payment_method <> 'bank_transfer' then
    return jsonb_build_object('ok', false, 'message', '此訂單非銀行轉帳付款，無法執行門市轉帳作業');
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'message', '訂單已確認入帳或非待付款狀態，無法取消');
  end if;

  delete from public.stock_reservations where order_id = v_order.id;

  if v_order.pickup_slot_id is not null then
    update public.pickup_slots
      set reserved = greatest(0, reserved - 1)
      where id = v_order.pickup_slot_id;
  end if;

  if v_order.member_id is not null and v_order.points_used > 0 then
    perform 1 from public.members where id = v_order.member_id for update;
    perform public._add_points(
      v_order.member_id,
      v_order.points_used,
      '訂單 ' || v_order.number || ' 門市取消，退回折抵點數',
      v_order.id
    );
  end if;

  update public.orders
    set status = 'cancelled',
        expires_at = null,
        transfer_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), '門市確認取消')
    where id = v_order.id;

  if v_order.member_id is not null then
    insert into public.notifications (member_id, kind, order_id, message, link_path)
      values (
        v_order.member_id,
        'order_cancelled',
        v_order.id,
        '轉帳訂單已由門市取消，保留庫存已釋放',
        '/account/orders/' || v_order.id
      );
  end if;

  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke all on function public.staff_cancel_transfer_order(uuid, text) from public, anon;
grant execute on function public.staff_cancel_transfer_order(uuid, text) to authenticated;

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
    select * from public.orders
    where status = 'pending_payment'
      and expires_at < now()
      and coalesce(payment_method, '') <> 'bank_transfer'
    for update skip locked
  loop
    delete from public.stock_reservations where order_id = v_order.id;
    if v_order.pickup_slot_id is not null then
      update public.pickup_slots
        set reserved = greatest(0, reserved - 1)
        where id = v_order.pickup_slot_id;
    end if;
    if v_order.member_id is not null and v_order.points_used > 0 then
      perform public._add_points(v_order.member_id, v_order.points_used,
        '訂單 ' || v_order.number || ' 未付款，退回折抵點數', v_order.id);
    end if;
    update public.orders set status = 'cancelled' where id = v_order.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.release_expired() from public, anon, authenticated;
grant execute on function public.release_expired() to service_role;

create or replace function public.refund_order(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_location text;
  v_item record;
  v_lot_id text;
  v_restocked boolean := false;
  v_earned integer;
  v_balance integer;
  v_clawback integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.status not in ('paid', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'picked_up') then
    return jsonb_build_object('ok', false, 'message', '目前訂單狀態無法退款');
  end if;

  if v_order.status in ('paid', 'preparing', 'ready_for_pickup') then
    if v_order.pickup_slot_id is not null then
      update public.pickup_slots
        set reserved = greatest(0, reserved - 1)
        where id = v_order.pickup_slot_id;
    end if;

    if exists (select 1 from public.stock_reservations where order_id = v_order.id) then
      delete from public.stock_reservations where order_id = v_order.id;
      v_restocked := true;
    else
      v_location := case
        when v_order.fulfillment = 'pickup' then coalesce(v_order.pickup_location_id, public._location_for('pickup'))
        else public._location_for('delivery')
      end;

      for v_item in
        select product_id, qty
        from public.order_items
        where order_id = v_order.id
        order by product_id
      loop
        select l.id into v_lot_id
        from public.inventory_lots l
        where l.product_id = v_item.product_id
          and l.location_id = v_location
          and l.expires_on >= (now() at time zone 'Asia/Taipei')::date
        order by l.expires_on, l.id
        limit 1
        for update;

        if found then
          update public.inventory_lots set qty = qty + v_item.qty where id = v_lot_id;
          insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
          values (v_lot_id, v_item.qty, '訂單 ' || v_order.number || ' 退款回補', auth.uid());
          v_restocked := true;
        end if;
      end loop;
    end if;
  end if;

  if v_order.member_id is not null then
    perform 1 from public.members where id = v_order.member_id for update;

    if v_order.points_used > 0 then
      perform public._add_points(
        v_order.member_id,
        v_order.points_used,
        '訂單 ' || v_order.number || ' 退款，退回折抵點數',
        v_order.id
      );
    end if;

    v_earned := public._points_earned_for(v_order.total);
    if v_earned > 0 then
      select points into v_balance from public.members where id = v_order.member_id;
      v_clawback := least(coalesce(v_balance, 0), v_earned);
      if v_clawback > 0 then
        perform public._add_points(
          v_order.member_id,
          -v_clawback,
          '訂單 ' || v_order.number || ' 退款，收回累點',
          v_order.id
        );
      end if;
    end if;
  end if;

  update public.vouchers
    set status = 'void'
    where order_id = v_order.id and status = 'active';

  update public.orders
    set status = 'refunded', expires_at = null
    where id = v_order.id;

  return jsonb_build_object('ok', true, 'restocked', v_restocked);
end;
$$;

revoke execute on function public.refund_order(uuid) from public, anon;
grant execute on function public.refund_order(uuid) to authenticated;

-- 4. Strict product publish gate trigger (31.8 #38).
create or replace function public.enforce_product_publish_readiness()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Taipei')::date;
begin
  if not new.is_active then
    return new;
  end if;

  if new.status <> 'ready' then
    raise exception 'PRODUCT_LABEL_INCOMPLETE' using errcode = 'P0001';
  end if;

  if current_user in ('authenticated', 'anon') then
    if coalesce(array_length(new.ingredients, 1), 0) = 0
       or coalesce(array_length(new.allergens, 1), 0) = 0
       or new.net_weight_g is null or new.net_weight_g <= 0
       or trim(coalesce(new.storage, '')) = ''
       or new.shelf_life_days is null or new.shelf_life_days <= 0 then
      raise exception 'PRODUCT_LABEL_INCOMPLETE' using errcode = 'P0001';
    end if;
  end if;

  if coalesce(new.price, 0) <= 0 then
    raise exception 'PRODUCT_PRICE_INVALID' using errcode = 'P0001';
  end if;

  if (tg_op = 'UPDATE' and not coalesce(old.is_active, false))
     or (tg_op = 'INSERT' and current_user in ('authenticated', 'anon')) then
    if not exists (
      select 1 from public.inventory_lots l
      where l.product_id = new.id
        and l.expires_on >= v_today
        and l.qty > 0
    ) then
      raise exception 'PRODUCT_NO_STOCK' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists products_publish_readiness on public.products;
create trigger products_publish_readiness
  before insert or update on public.products
  for each row
  execute function public.enforce_product_publish_readiness();

revoke all on function public.enforce_product_publish_readiness() from public, anon, authenticated;

-- 5. Inventory lot provenance columns & public packaging QR trace (12.10 #45).
alter table public.inventory_lots
  add column if not exists origin text not null default '',
  add column if not exists supplier text not null default '',
  add column if not exists inspected_on date;

update public.inventory_lots
set
  origin = case
    when product_id = '11111111-0000-4000-8000-000000000001' then '台灣雲林・大甲溪流域'
    when product_id = '11111111-0000-4000-8000-000000000002' then '台灣彰化・濁水溪流域'
    when product_id = '11111111-0000-4000-8000-000000000003' then '台灣屏東・台糖安心豚'
    when product_id = '11111111-0000-4000-8000-000000000004' then '台灣基隆・北海岸'
    when product_id = '11111111-0000-4000-8000-000000000006' then '台灣嘉義・布袋養殖場'
    when product_id = '11111111-0000-4000-8000-000000000007' then '台灣南投・放山禽場'
    when product_id = '11111111-0000-4000-8000-000000000008' then '台灣宜蘭・三星鄉'
    when product_id = '11111111-0000-4000-8000-000000000009' then '台灣屏東・東港漁港'
    when product_id = '11111111-0000-4000-8000-000000000010' then '台灣台南・東山龍眼園'
    else '台灣在地嚴選'
  end,
  supplier = case
    when product_id in ('11111111-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000009')
      then '良心水產冷鏈股份有限公司'
    when product_id in ('11111111-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000007')
      then '福氣安心畜產食品有限公司'
    else '喜宴好味中央廚房嚴選供應鏈'
  end,
  inspected_on = coalesce(inspected_on, (now() at time zone 'Asia/Taipei')::date - 7)
where origin = '' or supplier = '' or inspected_on is null;

drop function if exists public.create_inventory_lot(uuid, text, text, date, integer);

create or replace function public.create_inventory_lot(
  p_product uuid,
  p_location text,
  p_lot_no text,
  p_expires_on date,
  p_qty integer,
  p_origin text default '',
  p_supplier text default '',
  p_inspected_on date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot_no text := trim(coalesce(p_lot_no, ''));
  v_origin text := trim(coalesce(p_origin, ''));
  v_supplier text := trim(coalesce(p_supplier, ''));
  v_inspected date := coalesce(p_inspected_on, (now() at time zone 'Asia/Taipei')::date);
  v_lot_id text;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_product is null or not exists (select 1 from public.products where id = p_product) then
    return jsonb_build_object('ok', false, 'message', '找不到指定的商品');
  end if;
  if p_location is null or not exists (select 1 from public.locations where id = p_location) then
    return jsonb_build_object('ok', false, 'message', '找不到指定的庫存據點');
  end if;
  if v_lot_no = '' then
    return jsonb_build_object('ok', false, 'message', '請填寫批號');
  end if;
  if p_expires_on is null then
    return jsonb_build_object('ok', false, 'message', '請選擇有效期限');
  end if;
  if p_qty is null or p_qty <= 0 then
    return jsonb_build_object('ok', false, 'message', '進貨數量必須大於 0');
  end if;
  if exists (
    select 1 from public.inventory_lots
    where product_id = p_product and location_id = p_location and lot_no = v_lot_no
  ) then
    return jsonb_build_object('ok', false, 'message', '此商品在該據點已有相同批號');
  end if;

  insert into public.inventory_lots (product_id, location_id, lot_no, expires_on, qty, origin, supplier, inspected_on)
  values (p_product, p_location, v_lot_no, p_expires_on, p_qty, v_origin, v_supplier, v_inspected)
  returning id into v_lot_id;

  insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
  values (v_lot_id, p_qty, '新批次入庫', auth.uid());

  return jsonb_build_object('ok', true, 'lot_id', v_lot_id);
end;
$$;

revoke execute on function public.create_inventory_lot(uuid, text, text, date, integer, text, text, date) from public, anon;
grant execute on function public.create_inventory_lot(uuid, text, text, date, integer, text, text, date) to authenticated;

-- Public packaging QR trace RPC: never exposes internal qty, location_id, or adjustments.
create or replace function public.get_lot_trace(p_lot_no text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm text := upper(trim(coalesce(p_lot_no, '')));
  v_lot public.inventory_lots%rowtype;
  v_prod public.products%rowtype;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
begin
  if v_norm = '' then
    return null;
  end if;

  select * into v_lot
  from public.inventory_lots
  where upper(lot_no) = v_norm
  order by expires_on desc, id asc
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_prod from public.products where id = v_lot.product_id;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'lot_no', v_lot.lot_no,
    'origin', coalesce(nullif(v_lot.origin, ''), '台灣在地嚴選'),
    'supplier', coalesce(nullif(v_lot.supplier, ''), '喜宴好味中央廚房嚴選供應鏈'),
    'inspected_on', v_lot.inspected_on,
    'expires_on', v_lot.expires_on,
    'is_expired', (v_lot.expires_on < v_today),
    'product', jsonb_build_object(
      'slug', v_prod.slug,
      'name', v_prod.name,
      'category', v_prod.category,
      'servings', v_prod.servings,
      'net_weight_g', v_prod.net_weight_g,
      'storage', v_prod.storage,
      'shelf_life_days', v_prod.shelf_life_days,
      'ingredients', to_jsonb(v_prod.ingredients),
      'allergens', to_jsonb(v_prod.allergens),
      'heating', to_jsonb(v_prod.heating)
    )
  );
end;
$$;

revoke all on function public.get_lot_trace(text) from public;
grant execute on function public.get_lot_trace(text) to anon, authenticated;

create or replace function public.get_latest_lot_no_for_product(p_product uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select l.lot_no
  from public.inventory_lots l
  where l.product_id = p_product
    and l.expires_on >= (now() at time zone 'Asia/Taipei')::date
    and l.qty > 0
  order by l.expires_on desc, l.id asc
  limit 1;
$$;

revoke all on function public.get_latest_lot_no_for_product(uuid) from public;
grant execute on function public.get_latest_lot_no_for_product(uuid) to anon, authenticated;
