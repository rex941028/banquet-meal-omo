-- US-07.1–07.3 (#31–#33): newlyweds browse gift boxes, pick a bulk quantity and
-- a handover date, and send a request the venue confirms by hand (no online
-- payment). Rules mirror lib/gifts/rules.ts; change both together.
--   * A gift box is an existing room-temperature product (storage_type
--     'ambient') with a row in gift_box_settings: minimum quantity and lead days.
--     No extra product flag.
--   * Ordering needs a complete food label; otherwise the page asks the couple
--     to contact the venue.
--   * The quantity must be a whole number between the minimum and what the
--     venue has across all locations (stock minus holds).
--   * The date must be at least the lead days ahead (Taipei) and within 120
--     days; boxes are handed over at the venue store (no delivery since PR #50).
--   * A request_key makes resubmitting the same form return the same request.

create table public.gift_box_settings (
  product_id uuid primary key references public.products (id) on delete cascade,
  min_order_qty integer not null check (min_order_qty > 0),
  lead_days integer not null default 7 check (lead_days between 0 and 90),
  updated_at timestamptz not null default now()
);
alter table public.gift_box_settings enable row level security;
create policy gift_box_settings_read on public.gift_box_settings for select using (true);

create table public.gift_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  request_key text not null unique check (length(request_key) between 8 and 64),
  member_id uuid references public.members (id),
  product_id uuid not null references public.products (id),
  qty integer not null check (qty > 0),
  unit_price integer not null check (unit_price >= 0),
  subtotal integer not null,
  wanted_on date not null,
  contact_name text not null check (length(trim(contact_name)) between 1 and 40),
  contact_phone text not null check (contact_phone ~ '^09[0-9]{8}$'),
  note text not null default '' check (length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined')),
  created_at timestamptz not null default now(),
  constraint gift_subtotal check (subtotal = qty * unit_price)
);
alter table public.gift_requests enable row level security;
create policy gift_requests_read on public.gift_requests for select using (member_id = auth.uid() or public.is_staff());

-- Stock the venue can still promise for a product, over every location.
create or replace function public._gift_supply(p_product uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(l.free), 0)::integer
  from public.locations loc
  cross join lateral public._inventory_lot_availability(p_product, loc.id) l;
$$;

create or replace function public.submit_gift_request(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_settings public.gift_box_settings%rowtype;
  v_existing public.gift_requests%rowtype;
  v_key text := coalesce(p ->> 'request_key', '');
  v_qty integer;
  v_date date;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_supply integer;
  v_number text;
begin
  select * into v_existing from public.gift_requests where request_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'already', true, 'number', v_existing.number, 'wanted_on', v_existing.wanted_on,
      'qty', v_existing.qty, 'subtotal', v_existing.subtotal);
  end if;
  if length(v_key) not between 8 and 64 then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請重新整理頁面後再送出');
  end if;

  select * into v_product from public.products where slug = p ->> 'product_slug';
  select * into v_settings from public.gift_box_settings where product_id = v_product.id;
  if v_product.id is null or v_settings.product_id is null or not v_product.is_active or v_product.status <> 'ready' then
    return jsonb_build_object('ok', false, 'code', 'NOT_AVAILABLE', 'message', '這款禮盒目前不能訂購');
  end if;
  if cardinality(v_product.ingredients) = 0 or cardinality(v_product.allergens) = 0 or coalesce(v_product.net_weight_g, 0) <= 0
     or length(trim(coalesce(v_product.storage, ''))) = 0 or coalesce(v_product.shelf_life_days, 0) <= 0 then
    return jsonb_build_object('ok', false, 'code', 'LABEL_INCOMPLETE', 'message', '這款禮盒的標示資料還沒補齊，請先洽詢會館');
  end if;

  begin
    v_qty := (p ->> 'qty')::integer;
  exception when others then
    v_qty := null;
  end;
  if v_qty is null or v_qty::text <> trim(p ->> 'qty') or v_qty < v_settings.min_order_qty then
    return jsonb_build_object('ok', false, 'code', 'QTY_TOO_LOW', 'message', '最少要訂 ' || v_settings.min_order_qty || ' 盒，請填整數');
  end if;
  -- Lock the lots so two requests cannot both take the last boxes.
  perform 1 from public.inventory_lots where product_id = v_product.id for update;
  v_supply := public._gift_supply(v_product.id);
  if v_qty > v_supply then
    return jsonb_build_object('ok', false, 'code', 'QTY_TOO_HIGH',
      'message', '目前最多能供應 ' || v_supply || ' 盒，需要更多請直接聯絡會館', 'supply', v_supply);
  end if;

  begin
    v_date := (p ->> 'wanted_on')::date;
  exception when others then
    v_date := null;
  end;
  if v_date is null or v_date < v_today + v_settings.lead_days or v_date > v_today + 120 then
    return jsonb_build_object('ok', false, 'code', 'DATE_INVALID',
      'message', '交貨日期要在 ' || to_char(v_today + v_settings.lead_days, 'YYYY-MM-DD') || ' 以後、120 天以內');
  end if;
  if length(trim(coalesce(p ->> 'contact_name', ''))) = 0 or coalesce(p ->> 'contact_phone', '') !~ '^09[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'code', 'CONTACT_REQUIRED', 'message', '請填寫聯絡人姓名與手機（09 開頭 10 碼）');
  end if;

  v_number := 'GB' || to_char(now() at time zone 'Asia/Taipei', 'YYYYMMDD') || lpad((floor(random() * 10000))::int::text, 4, '0');
  while exists (select 1 from public.gift_requests where number = v_number) loop
    v_number := 'GB' || to_char(now() at time zone 'Asia/Taipei', 'YYYYMMDD') || lpad((floor(random() * 10000))::int::text, 4, '0');
  end loop;
  insert into public.gift_requests (number, request_key, member_id, product_id, qty, unit_price, subtotal, wanted_on,
      contact_name, contact_phone, note)
    values (v_number, v_key, auth.uid(), v_product.id, v_qty, v_product.price, v_qty * v_product.price, v_date,
      trim(p ->> 'contact_name'), p ->> 'contact_phone', left(trim(coalesce(p ->> 'note', '')), 300))
  on conflict (request_key) do nothing;
  if not found then
    select * into v_existing from public.gift_requests where request_key = v_key;
    return jsonb_build_object('ok', true, 'already', true, 'number', v_existing.number, 'wanted_on', v_existing.wanted_on,
      'qty', v_existing.qty, 'subtotal', v_existing.subtotal);
  end if;
  return jsonb_build_object('ok', true, 'already', false, 'number', v_number, 'wanted_on', v_date, 'qty', v_qty,
    'subtotal', v_qty * v_product.price);
end;
$$;

-- Staff confirm or decline a request after talking to the couple.
create or replace function public.set_gift_request_status(p_number text, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('confirmed', 'declined') then raise exception 'bad status %', p_status; end if;
  update public.gift_requests set status = p_status where number = p_number and status = 'pending';
  if found then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', false, 'reason', case when exists (select 1 from public.gift_requests where number = p_number) then 'NOT_PENDING' else 'NOT_FOUND' end);
end;
$$;

revoke execute on function public._gift_supply(uuid) from public, anon, authenticated;
revoke execute on function public.submit_gift_request(jsonb) from public;
grant execute on function public.submit_gift_request(jsonb) to anon, authenticated;
revoke execute on function public.set_gift_request_status(text, text) from public, anon;
grant execute on function public.set_gift_request_status(text, text) to authenticated;
