-- One source for unreserved stock. Only the catalog passes two null filters;
-- a missing location on an order must never fall back to other locations.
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
  where (p_product is null and p_location is null)
     or (l.product_id = p_product and l.location_id = p_location);
$$;
revoke execute on function public._inventory_lot_availability(uuid, text) from public, anon, authenticated, service_role;

-- Plan the batch amounts after the caller has locked the lots. The online
-- order creates reservations, while POS applies the same amounts physically.
create or replace function public._allocate_inventory(p_product uuid, p_location text, p_quantity integer)
returns table (lot_id text, qty integer)
language sql
stable
set search_path = public
as $$
  with candidates as (
    select l.lot_id, l.expires_on, l.free,
           p_quantity - coalesce(sum(l.free) over (
             order by l.expires_on, l.lot_id
             rows between unbounded preceding and 1 preceding
           ), 0) as remaining
    from public._inventory_lot_availability(p_product, p_location) l
    where l.free > 0
  )
  select c.lot_id, least(c.free, c.remaining)::integer
  from candidates c
  where c.remaining > 0
  order by c.expires_on, c.lot_id;
$$;
revoke execute on function public._allocate_inventory(uuid, text, integer) from public, anon, authenticated, service_role;

create or replace function public.product_availability()
returns table (product_id uuid, location_id text, available integer)
language sql
stable
security definer
set search_path = public
as $$
  select l.product_id, l.location_id, sum(l.free)::integer
  from public._inventory_lot_availability(null, null) l
  group by l.product_id, l.location_id;
$$;

create or replace function public.place_order(
  p_lines jsonb,
  p_fulfillment text,
  p_event_id text,
  p_use_points boolean,
  p_payment_method text,
  p_address jsonb,
  p_channel text default 'online'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._location_for(p_fulfillment);
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_available integer;
  v_subtotal integer := 0;
  v_shipping integer;
  v_event_discount integer := 0;
  v_discount integer;
  v_base integer;
  v_points_used integer := 0;
  v_event_id text := null;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
  v_hold interval;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if p_fulfillment not in ('delivery', 'pickup') or p_payment_method not in ('card', 'atm', 'cvs') then
    raise exception 'invalid fulfillment or payment method';
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  if p_fulfillment = 'delivery' and p_address is null then
    return jsonb_build_object('ok', false, 'code', 'ADDRESS_REQUIRED', 'message', '請填寫收件地址');
  end if;

  select * into v_member from public.members where id = auth.uid() for update;

  -- Validate every line and lock its lots before touching anything.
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
        'message', v_product.name || case when p_fulfillment = 'pickup' then '門市自取' else '冷凍宅配' end
                   || '庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
    end if;
    v_subtotal := v_subtotal + v_product.price * v_qty;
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

  v_shipping := case when p_fulfillment = 'pickup' or v_subtotal >= 2000 then 0 else 180 end;
  v_discount := least(v_event_discount, v_subtotal);
  v_base := v_subtotal + v_shipping - v_discount;
  if p_use_points then
    v_points_used := least(v_member.points, floor(v_base * 20 / 100)::integer);
  end if;
  v_hold := case when p_payment_method = 'card' then interval '30 minutes' else interval '3 days' end;
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, channel, event_id, fulfillment, status, payment_method,
    subtotal, shipping_fee, discount, points_used, total, pickup_location_id, shipping_address, expires_at)
  values (v_order_id, v_number, v_member.id,
    case when v_event_id is not null then 'qr' else coalesce(nullif(p_channel, 'qr'), 'online') end,
    v_event_id, p_fulfillment, 'pending_payment', p_payment_method,
    v_subtotal, v_shipping, v_discount, v_points_used, v_base - v_points_used,
    case when p_fulfillment = 'pickup' then v_location end, p_address, now() + v_hold);

  -- Reserve stock first-expiry-first-out and snapshot prices.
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

  if v_points_used > 0 then
    perform public._add_points(v_member.id, -v_points_used, '訂單 ' || v_number || ' 折抵', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

create or replace function public.pos_sale(p_lines jsonb, p_location text, p_member_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_id uuid;
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_available integer;
  v_subtotal integer := 0;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_member_phone is not null and p_member_phone <> '' then
    select id into v_member_id from public.members where phone = p_member_phone;
    if v_member_id is null then
      return jsonb_build_object('ok', false, 'message', '查無此會員手機，可不填直接結帳');
    end if;
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug' and is_active;
    if not found then return jsonb_build_object('ok', false, 'message', '商品不存在'); end if;
    perform 1 from public.inventory_lots where product_id = v_product.id and location_id = p_location for update;
    select coalesce(sum(available), 0) into v_available
      from public.product_availability() where product_id = v_product.id and location_id = p_location;
    if v_available < v_qty then
      return jsonb_build_object('ok', false, 'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份');
    end if;
    v_subtotal := v_subtotal + v_product.price * v_qty;
  end loop;
  if v_subtotal = 0 then return jsonb_build_object('ok', false, 'message', '請先選擇商品'); end if;

  v_number := public._next_order_number('S');
  insert into public.orders (id, number, member_id, channel, fulfillment, status, subtotal, total,
    pickup_location_id, picked_up_at)
  values (v_order_id, v_number, v_member_id, 'store', 'pickup', 'picked_up', v_subtotal, v_subtotal, p_location, now());

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, v_product.id, v_product.name, v_qty, v_product.price);
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_product.id, p_location, v_qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      update public.inventory_lots set qty = qty - v_lot.qty where id = v_lot.lot_id;
    end loop;
  end loop;

  if v_member_id is not null then
    perform public._add_points(v_member_id, floor(v_subtotal / 100)::integer, '門市消費 ' || v_number || ' 累點', v_order_id);
  end if;
  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;
