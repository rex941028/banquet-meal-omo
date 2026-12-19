-- Align the shop with the venue spec (2026-12-14): store pickup only, bank
-- transfer confirmed by staff, no banquet QR channel and no store POS sales.
-- Removes: ECPay payments, frozen home delivery and shipping fees, the POS
-- sale function, and the banquet event landing pages with their discount.
-- Member points stay. Existing rows keep their history; new checks are added
-- NOT VALID so old orders are not rewritten.

-- 1. Functions that only served the removed flows.
drop function if exists public.commit_payment(text, integer, jsonb);
drop function if exists public.pos_sale(jsonb, text, text);
drop function if exists public.advance_order(uuid, text);
drop function if exists public.place_order(jsonb, text, text, boolean, text, jsonb, text);
drop function if exists public._compute_order_quote(integer, text, integer, integer, boolean);
drop function if exists public._location_for(text);

-- 2. Orders: no channel, event, delivery, shipping or event discount.
alter table public.orders
  drop constraint if exists total_matches,
  drop constraint if exists qr_needs_event,
  drop constraint if exists orders_status_check,
  drop constraint if exists orders_payment_method_check;

alter table public.orders
  drop column channel,
  drop column event_id,
  drop column fulfillment,
  drop column shipping_fee,
  drop column shipping_address,
  drop column discount;

alter table public.orders
  add constraint orders_status_check check (status in (
    'pending_payment', 'ready_for_pickup', 'picked_up', 'cancelled', 'refunded')) not valid,
  add constraint orders_payment_method_check check (payment_method = 'transfer') not valid,
  add constraint total_matches check (total = subtotal - points_used) not valid;

drop table public.events;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in ('ready_for_pickup')) not valid;

-- 3. Payments: one row per transfer that staff confirmed against the bank.
alter table public.payments rename column merchant_trade_no to reference_no;
alter table public.payments rename column trade_amount to amount;
alter table public.payments rename column received_at to confirmed_at;
alter table public.payments drop column rtn_code, drop column raw;
alter table public.payments
  add column method text not null default 'transfer' check (method = 'transfer'),
  add column confirmed_by uuid references public.members (id);

-- 4. Pricing and fulfilment helpers.
create or replace function public._pickup_location()
returns text
language sql
stable
set search_path = public
as $$
  select id from public.locations where type = 'store' order by id limit 1;
$$;

create or replace function public._compute_order_quote(
  p_subtotal integer,
  p_member_points integer,
  p_use_points boolean
)
returns table (points_used integer, total integer)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_points_used integer := 0;
begin
  if p_use_points then
    v_points_used := least(greatest(coalesce(p_member_points, 0), 0), floor(p_subtotal * 20 / 100)::integer);
  end if;
  return query select v_points_used, p_subtotal - v_points_used;
end;
$$;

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
    set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null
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

-- place_order: signed-in shopper. Reserves store stock for 24 hours while the
-- transfer is pending. p_lines: [{"slug":"fo-tiao-qiang","qty":2}, ...]
create or replace function public.place_order(p_lines jsonb, p_use_points boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._pickup_location();
  v_line jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_available integer;
  v_subtotal integer := 0;
  v_quote record;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  select * into v_member from public.members where id = auth.uid() for update;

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
        'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
    end if;
    v_subtotal := v_subtotal + v_product.price * v_qty;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  select * into v_quote from public._compute_order_quote(v_subtotal, v_member.points, p_use_points);
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, status, payment_method,
    subtotal, points_used, total, pickup_location_id, expires_at)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_quote.points_used, v_quote.total, v_location, now() + interval '24 hours');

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

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

-- confirm_payment: staff confirm a transfer after checking the bank record.
-- Idempotent: a second confirmation of the same order changes nothing.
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

  perform public._deduct_order_reservations(v_order.id);
  perform public._fulfill_paid_order(v_order.id);

  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', false);
end;
$$;

-- 5. Execution rights.
revoke execute on function public._pickup_location() from public, anon, authenticated;
revoke execute on function public._compute_order_quote(integer, integer, boolean) from public, anon, authenticated;
revoke execute on function public._fulfill_paid_order(uuid) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, boolean) from public, anon;
revoke execute on function public.confirm_payment(uuid, integer) from public, anon;
grant execute on function public.place_order(jsonb, boolean) to authenticated;
grant execute on function public.confirm_payment(uuid, integer) to authenticated;
