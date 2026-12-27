-- US-12.1 (#82): the early price of a preorder is a discount.
-- Rules mirror lib/preorders/rules.ts and savePreorderCampaign in lib/data/memory.ts; change them together.
--   save_preorder_campaign   same as 20261219190000, but refuses an early price that is not lower than
--                            the normal price. Before, 1200 could be saved for a dish of 680, and the
--                            buyer was charged 1200 during the early period.
--   place_preorder           same as 20261219190000, but charges the lower of the two prices, which
--                            also covers campaigns saved before this check and later price cuts.

create or replace function public.place_preorder(p_campaign uuid, p_lines jsonb, p_pickup_on date, p_options jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campaign public.preorder_campaigns%rowtype;
  v_member public.members%rowtype;
  v_invoice record;
  v_line jsonb;
  v_qty integer;
  v_product public.products%rowtype;
  v_item public.preorder_items%rowtype;
  v_price integer;
  v_subtotal integer := 0;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_lines jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  select * into v_campaign from public.preorder_campaigns where id = p_campaign;
  if not found or not v_campaign.is_active or now() < v_campaign.opens_at then
    return jsonb_build_object('ok', false, 'code', 'PREORDER_CLOSED', 'message', '這個預購檔期還沒開放');
  end if;
  if now() >= v_campaign.closes_at then
    return jsonb_build_object('ok', false, 'code', 'PREORDER_CLOSED', 'message', '這個預購檔期已截止');
  end if;
  if p_pickup_on is null or p_pickup_on < v_campaign.pickup_from or p_pickup_on > v_campaign.pickup_to or p_pickup_on <= v_today then
    return jsonb_build_object('ok', false, 'code', 'PICKUP_DATE_INVALID',
      'message', '取貨日要在 ' || to_char(v_campaign.pickup_from, 'MM/DD') || ' 到 ' || to_char(v_campaign.pickup_to, 'MM/DD') || ' 之間');
  end if;
  select * into v_invoice from public._order_invoice(coalesce(p_options, '{}'::jsonb) -> 'invoice');
  if v_invoice.error is not null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INVOICE', 'message', v_invoice.error);
  end if;

  -- Lock the quota rows of this campaign in a fixed order so two buyers queue up.
  perform 1 from public.preorder_items where campaign_id = p_campaign order by product_id for update;
  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_qty := (v_line ->> 'qty')::integer;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into v_product from public.products where slug = v_line ->> 'slug';
    select * into v_item from public.preorder_items where campaign_id = p_campaign and product_id = v_product.id;
    if v_product.id is null or v_item.product_id is null or not v_product.is_active or v_product.status <> 'ready' then
      return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '這項商品不在這個預購檔期', 'slug', v_line ->> 'slug');
    end if;
    if v_item.sold + v_qty > v_item.quota then
      return jsonb_build_object('ok', false, 'code', 'PREORDER_FULL',
        'message', v_product.name || case when v_item.quota - v_item.sold <= 0 then '預購已額滿' else '預購只剩 ' || (v_item.quota - v_item.sold) || ' 份' end,
        'slug', v_product.slug, 'remaining', v_item.quota - v_item.sold);
    end if;
    v_price := case when v_item.early_price is not null and v_campaign.early_until is not null and now() < v_campaign.early_until
      then least(v_item.early_price, v_product.price) else v_product.price end;
    v_subtotal := v_subtotal + v_price * v_qty;
    v_lines := v_lines || jsonb_build_object('product_id', v_product.id, 'name', v_product.name, 'qty', v_qty, 'price', v_price);
  end loop;
  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '請至少選一項預購商品');
  end if;

  select * into v_member from public.members where id = auth.uid();
  v_number := public._next_order_number();
  insert into public.orders (id, number, member_id, status, payment_method, subtotal, discount, points_used, total,
    pickup_location_id, expires_at, invoice_type, invoice_carrier, invoice_tax_id, invoice_donation_code,
    preorder_campaign_id, preorder_pickup_on)
  values (v_order_id, v_number, v_member.id, 'pending_payment', 'transfer', v_subtotal, 0, 0, v_subtotal,
    public._pickup_location(), now() + interval '24 hours', v_invoice.invoice_type, v_invoice.carrier, v_invoice.tax_id, v_invoice.donation_code,
    p_campaign, p_pickup_on);
  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, (v_line ->> 'product_id')::uuid, v_line ->> 'name', (v_line ->> 'qty')::integer, (v_line ->> 'price')::integer)
      on conflict (order_id, product_id) do update set qty = public.order_items.qty + excluded.qty;
    update public.preorder_items set sold = sold + (v_line ->> 'qty')::integer
      where campaign_id = p_campaign and product_id = (v_line ->> 'product_id')::uuid;
  end loop;
  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

create or replace function public.save_preorder_campaign(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_item jsonb;
  v_product uuid;
  v_high record;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if nullif(p ->> 'id', '') is not null then
    update public.preorder_campaigns set is_active = (p ->> 'is_active')::boolean where id = (p ->> 'id')::uuid returning id into v_id;
    if v_id is null then return jsonb_build_object('ok', false, 'message', '找不到這個檔期'); end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'message', '請至少加入一項預購商品');
  end if;
  begin
    select x.name, x.price into v_high
      from jsonb_array_elements(p -> 'items') i
      join public.products x on x.slug = i ->> 'slug'
      where nullif(i ->> 'early_price', '')::integer >= x.price
      limit 1;
    if found then
      return jsonb_build_object('ok', false, 'message', '早鳥價要低於原價：' || v_high.name || '的原價是 NT$' || v_high.price);
    end if;
    insert into public.preorder_campaigns (title, opens_at, closes_at, early_until, pickup_from, pickup_to)
      values (trim(p ->> 'title'), (p ->> 'opens_at')::timestamptz, (p ->> 'closes_at')::timestamptz,
        nullif(p ->> 'early_until', '')::timestamptz, (p ->> 'pickup_from')::date, (p ->> 'pickup_to')::date)
      returning id into v_id;
    for v_item in select * from jsonb_array_elements(p -> 'items') loop
      select id into v_product from public.products where slug = v_item ->> 'slug' and is_active and status = 'ready';
      if v_product is null then
        raise exception 'unknown product' using errcode = 'P0002';
      end if;
      insert into public.preorder_items (campaign_id, product_id, early_price, quota)
        values (v_id, v_product, nullif(v_item ->> 'early_price', '')::integer, (v_item ->> 'quota')::integer);
    end loop;
  exception
    when no_data_found then
      return jsonb_build_object('ok', false, 'message', '請選擇上架中的商品');
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or unique_violation then
      return jsonb_build_object('ok', false, 'message', '檔期資料不正確：截止要晚於開放、早鳥在檔期內、取貨日在截止日之後、份數為正整數，同一商品只能列一次');
  end;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke execute on function public.place_preorder(uuid, jsonb, date, jsonb) from public, anon;
grant execute on function public.place_preorder(uuid, jsonb, date, jsonb) to authenticated;
revoke execute on function public.save_preorder_campaign(jsonb) from public, anon;
grant execute on function public.save_preorder_campaign(jsonb) to authenticated;
