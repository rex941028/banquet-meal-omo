-- 11.10 (#43): e-invoice choice saved with the order. Rules mirror
-- lib/orders/invoice.ts; change both together.
--   member   會員載具 (default, nothing to type)
--   mobile   手機條碼  "/" + 7 of 0-9 A-Z . + -
--   citizen  自然人憑證 2 capital letters + 14 digits
--   company  統一編號  8 digits passing the Ministry of Finance checksum
--   donation 捐贈     受贈團體代碼 3–7 digits
-- Only the field of the chosen type is kept; the others are cleared, so an
-- order never carries a carrier and a donation code at the same time.

alter table public.orders
  add column invoice_type text not null default 'member'
    check (invoice_type in ('member', 'mobile', 'citizen', 'company', 'donation')),
  add column invoice_carrier text,
  add column invoice_tax_id text,
  add column invoice_donation_code text;

-- Taiwan business ID (統一編號) checksum, rule in force since 2023: weighted
-- digit sum divisible by 5; when the 7th digit is 7, sum + 1 also counts.
create or replace function public._tax_id_valid(p_id text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_weights integer[] := array[1, 2, 1, 2, 1, 2, 4, 1];
  v_sum integer := 0;
  v_product integer;
begin
  if p_id is null or p_id !~ '^[0-9]{8}$' then return false; end if;
  for i in 1..8 loop
    v_product := substr(p_id, i, 1)::integer * v_weights[i];
    v_sum := v_sum + v_product / 10 + v_product % 10;
  end loop;
  return v_sum % 5 = 0 or (substr(p_id, 7, 1) = '7' and (v_sum + 1) % 5 = 0);
end;
$$;

alter table public.orders add constraint invoice_shape check (
  case invoice_type
    when 'member' then invoice_carrier is null and invoice_tax_id is null and invoice_donation_code is null
    when 'mobile' then invoice_carrier ~ '^/[0-9A-Z.+-]{7}$' and invoice_tax_id is null and invoice_donation_code is null
    when 'citizen' then invoice_carrier ~ '^[A-Z]{2}[0-9]{14}$' and invoice_tax_id is null and invoice_donation_code is null
    when 'company' then public._tax_id_valid(invoice_tax_id) and invoice_carrier is null and invoice_donation_code is null
    when 'donation' then invoice_donation_code ~ '^[0-9]{3,7}$' and invoice_carrier is null and invoice_tax_id is null
  end
) not valid;

-- Reads p_options -> 'invoice' = {"type": "...", "value": "..."} and returns the
-- four columns, or an error message when the value does not fit the type.
create or replace function public._order_invoice(p_invoice jsonb)
returns table (invoice_type text, carrier text, tax_id text, donation_code text, error text)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_type text := coalesce(nullif(p_invoice ->> 'type', ''), 'member');
  v_value text := upper(trim(coalesce(p_invoice ->> 'value', '')));
begin
  if v_type = 'member' then
    return query select 'member', null::text, null::text, null::text, null::text;
  elsif v_type = 'mobile' then
    if v_value !~ '^/[0-9A-Z.+-]{7}$' then
      return query select v_type, null::text, null::text, null::text, '手機條碼格式是「/」加 7 碼英數字'::text; return;
    end if;
    return query select v_type, v_value, null::text, null::text, null::text;
  elsif v_type = 'citizen' then
    if v_value !~ '^[A-Z]{2}[0-9]{14}$' then
      return query select v_type, null::text, null::text, null::text, '自然人憑證條碼是 2 個英文字母加 14 個數字'::text; return;
    end if;
    return query select v_type, v_value, null::text, null::text, null::text;
  elsif v_type = 'company' then
    if not public._tax_id_valid(v_value) then
      return query select v_type, null::text, null::text, null::text, '統一編號是 8 位數字，請再確認一次'::text; return;
    end if;
    return query select v_type, null::text, v_value, null::text, null::text;
  elsif v_type = 'donation' then
    if v_value !~ '^[0-9]{3,7}$' then
      return query select v_type, null::text, null::text, null::text, '受贈團體代碼是 3 到 7 位數字'::text; return;
    end if;
    return query select v_type, null::text, null::text, v_value, null::text;
  end if;
  return query select v_type, null::text, null::text, null::text, '請選擇發票類型'::text;
end;
$$;

-- place_order gains p_options (invoice now; pickup slot and coupon later).
drop function if exists public.place_order(jsonb, boolean);
create or replace function public.place_order(p_lines jsonb, p_use_points boolean, p_options jsonb default '{}'::jsonb)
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
  v_invoice record;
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
  select * into v_invoice from public._order_invoice(coalesce(p_options, '{}'::jsonb) -> 'invoice');
  if v_invoice.error is not null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INVOICE', 'message', v_invoice.error);
  end if;

  perform public._expire_member_points(auth.uid());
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
    subtotal, points_used, total, pickup_location_id, expires_at,
    invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer',
    v_subtotal, v_quote.points_used, v_quote.total, v_location, now() + interval '24 hours',
    v_invoice.invoice_type, v_invoice.carrier, v_invoice.tax_id, v_invoice.donation_code);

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
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id, 'redeem');
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

revoke execute on function public._order_invoice(jsonb) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order(jsonb, boolean, jsonb) to authenticated;
