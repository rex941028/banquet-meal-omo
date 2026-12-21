-- 30.3: low-stock and lot-expiry alerts on the back office, written once per
-- item and level by the daily job. Rules mirror lib/inventory/alerts.ts; change
-- both together.
--   * Each product has a safety stock at the pickup store (default 3, 0 turns
--     stock alerts off). Sellable stock below it is "low", 0 is "out".
--   * Lots with stock left that expire within 30 days are listed (7 days is
--     urgent). From the day after the expiry date (Taipei) a lot is expired: it
--     no longer counts as sellable anywhere and is flagged for disposal.
--   * raise_stock_alerts logs each (kind, product, lot, level) once, so reruns
--     notify nothing new.

create table public.product_stock_settings (
  product_id uuid primary key references public.products (id) on delete cascade,
  safety_stock integer not null default 3 check (safety_stock between 0 and 9999),
  updated_at timestamptz not null default now()
);
alter table public.product_stock_settings enable row level security;
create policy product_stock_settings_staff_read on public.product_stock_settings for select using (public.is_staff());

create table public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('low_stock', 'expiring', 'expired')),
  level text not null check (level in ('out', 'low', 'expired', 'd7', 'd30')),
  product_id uuid not null references public.products (id) on delete cascade,
  lot_id text references public.inventory_lots (id) on delete cascade,
  lot_key text not null default '',
  qty integer not null,
  expires_on date,
  created_at timestamptz not null default now(),
  unique (kind, product_id, lot_key, level)
);
alter table public.stock_alerts enable row level security;
create policy stock_alerts_staff_read on public.stock_alerts for select using (public.is_staff());

-- Expired lots no longer count as sellable (one source for every caller).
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
  where ((p_product is null and p_location is null)
     or (l.product_id = p_product and l.location_id = p_location))
    and l.expires_on >= (now() at time zone 'Asia/Taipei')::date;
$$;
revoke execute on function public._inventory_lot_availability(uuid, text) from public, anon, authenticated, service_role;

create or replace function public._stock_alerts(p_now timestamptz)
returns table (kind text, level text, product_id uuid, product_name text, lot_id text, lot_no text, location_id text,
  qty integer, safety_stock integer, expires_on date, days_left integer)
language sql
stable
security definer
set search_path = public
as $$
  with today as (select (p_now at time zone 'Asia/Taipei')::date as d),
  store as (select public._pickup_location() as id),
  sellable as (
    select p.id, p.name, coalesce(s.safety_stock, 3) as safety,
      coalesce((select sum(greatest(l.qty - coalesce((select sum(r.qty) from public.stock_reservations r where r.lot_id = l.id), 0), 0))
        from public.inventory_lots l, today
        where l.product_id = p.id and l.location_id = (select id from store) and l.expires_on >= today.d), 0)::integer as available
    from public.products p
    left join public.product_stock_settings s on s.product_id = p.id
    where p.is_active and p.status = 'ready'
  ),
  low as (
    select 'low_stock'::text as kind, case when available <= 0 then 'out' else 'low' end as level,
      id as product_id, name as product_name, null::text as lot_id, null::text as lot_no, (select id from store) as location_id,
      available as qty, safety as safety_stock, null::date as expires_on, null::integer as days_left
    from sellable where safety > 0 and available < safety
  ),
  lots as (
    select case when l.expires_on < today.d then 'expired' else 'expiring' end as kind,
      case when l.expires_on < today.d then 'expired' when l.expires_on - today.d <= 7 then 'd7' else 'd30' end as level,
      p.id, p.name, l.id as lot_id, l.lot_no, l.location_id, l.qty, null::integer, l.expires_on, (l.expires_on - today.d)::integer
    from public.inventory_lots l
    join public.products p on p.id = l.product_id, today
    where l.qty > 0 and l.expires_on - today.d <= 30
  )
  select * from low union all select * from lots;
$$;

-- Back office: the alerts as they stand now.
create or replace function public.stock_alert_snapshot(p_now timestamptz default now())
returns table (kind text, level text, product_id uuid, product_name text, lot_id text, lot_no text, location_id text,
  qty integer, safety_stock integer, expires_on date, days_left integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from public._stock_alerts(p_now);
end;
$$;

-- Daily job: log the alerts that are new for their item and level.
create or replace function public.raise_stock_alerts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  with added as (
    insert into public.stock_alerts (kind, level, product_id, lot_id, lot_key, qty, expires_on, created_at)
      select a.kind, a.level, a.product_id, a.lot_id, coalesce(a.lot_id, ''), a.qty, a.expires_on, p_now
      from public._stock_alerts(p_now) a
    on conflict (kind, product_id, lot_key, level) do nothing
    returning 1
  )
  select count(*)::integer into v_count from added;
  return v_count;
end;
$$;

create or replace function public.set_safety_stock(p_slug text, p_qty integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product uuid;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 9999 then
    return jsonb_build_object('ok', false, 'message', '安全庫存要是 0 到 9999 的整數');
  end if;
  select id into v_product from public.products where slug = p_slug;
  if v_product is null then return jsonb_build_object('ok', false, 'message', '找不到這個商品'); end if;
  insert into public.product_stock_settings (product_id, safety_stock) values (v_product, p_qty)
    on conflict (product_id) do update set safety_stock = excluded.safety_stock, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public._stock_alerts(timestamptz) from public, anon, authenticated;
revoke execute on function public.stock_alert_snapshot(timestamptz) from public, anon;
grant execute on function public.stock_alert_snapshot(timestamptz) to authenticated;
revoke execute on function public.raise_stock_alerts(timestamptz) from public, anon, authenticated;
grant execute on function public.raise_stock_alerts(timestamptz) to service_role;
revoke execute on function public.set_safety_stock(text, integer) from public, anon;
grant execute on function public.set_safety_stock(text, integer) to authenticated;
