-- US-12.1: preorder campaigns (年節預購). Rules mirror lib/preorders/rules.ts; change both together.
--   * A campaign is open between opens_at and closes_at. Its items have their own
--     quota and do not use stock on hand (nothing is reserved from lots).
--   * Until early_until an item with an early_price is sold at that price.
--   * The customer picks a pickup date between pickup_from and pickup_to (and
--     after today, Taipei). The pickup deadline counts from that date (31.6).
--   * Preorders are paid by transfer like other orders; coupons, promotions and
--     points do not apply (暫定，待會館確認). Cancelling gives the quota back.

create table public.preorder_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 60),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  early_until timestamptz,
  pickup_from date not null,
  pickup_to date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (pickup_to >= pickup_from),
  check (early_until is null or (early_until > opens_at and early_until <= closes_at)),
  check (pickup_from >= (closes_at at time zone 'Asia/Taipei')::date)
);
alter table public.preorder_campaigns enable row level security;
create policy preorder_campaigns_read on public.preorder_campaigns for select using (is_active or public.is_admin());

create table public.preorder_items (
  campaign_id uuid not null references public.preorder_campaigns (id) on delete cascade,
  product_id uuid not null references public.products (id),
  early_price integer check (early_price > 0),
  quota integer not null check (quota between 1 and 9999),
  sold integer not null default 0,
  primary key (campaign_id, product_id),
  check (sold between 0 and quota)
);
alter table public.preorder_items enable row level security;
create policy preorder_items_read on public.preorder_items for select using (
  exists (select 1 from public.preorder_campaigns c where c.id = campaign_id)
);

alter table public.orders add column preorder_campaign_id uuid references public.preorder_campaigns (id);
alter table public.orders add column preorder_pickup_on date;
alter table public.orders add constraint preorder_has_date check ((preorder_campaign_id is null) = (preorder_pickup_on is null));

-- Cancelling or letting the transfer lapse gives the preorder quota back, once.
create or replace function public._release_preorder_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.preorder_campaign_id is not null and new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.preorder_items p set sold = greatest(p.sold - i.qty, 0)
      from public.order_items i
      where i.order_id = new.id and p.campaign_id = new.preorder_campaign_id and p.product_id = i.product_id;
  end if;
  return new;
end;
$$;
create trigger orders_release_preorder_quota after update of status on public.orders
  for each row execute function public._release_preorder_quota();

-- The pickup window of a preorder starts on its pickup date.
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


-- p_lines: [{slug, qty}] of products in the campaign.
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
      then v_item.early_price else v_product.price end;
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

-- Admins create a campaign with its items, or pause / resume one ({id, is_active}).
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

revoke execute on function public._release_preorder_quota() from public, anon, authenticated;
revoke execute on function public.place_preorder(uuid, jsonb, date, jsonb) from public, anon;
grant execute on function public.place_preorder(uuid, jsonb, date, jsonb) to authenticated;
revoke execute on function public.save_preorder_campaign(jsonb) from public, anon;
grant execute on function public.save_preorder_campaign(jsonb) to authenticated;
