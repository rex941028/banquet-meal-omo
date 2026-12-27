-- 30.3 (#95) and US-13.2 (#96), found in the review of #157: stock alerts counted recalled lots.
-- Mirrors stockAlerts in lib/data/memory.ts; change both together.
--   * recall_lot stops a lot from being sold, but _stock_alerts still counted its units as sellable,
--     so a dish that was sold out after a recall raised no alert.
--   * A recalled lot is not listed as expiring either: that alert suggests a promotion. Once past
--     its date it is listed as expired, for disposal.
-- Everything else is unchanged from 20261219180000_bundles_addons.sql.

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
        where l.product_id = p.id and l.location_id = (select id from store) and l.expires_on >= today.d and l.recalled_at is null), 0)::integer as available
    from public.products p
    left join public.product_stock_settings s on s.product_id = p.id
    where p.is_active and p.status = 'ready'
      and not exists (select 1 from public.bundle_items b where b.bundle_id = p.id)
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
      and (l.recalled_at is null or l.expires_on < today.d)
  )
  select * from low union all select * from lots;
$$;
