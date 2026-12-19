-- 套用完成後確認（唯讀）。每一欄都應該是 true。
select
  to_regclass('public.events') is null                          as events_removed,
  to_regclass('public.order_lot_allocations') is not null       as stock_at_pickup,
  to_regprocedure('public.expire_points(timestamptz)') is not null as points_expiry,
  to_regclass('public.order_returns') is not null               as returns,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'pickup_due_at') as pickup_deadline,
  (select count(*) from public.products where is_active) >= 27  as products_27_active,
  (select count(*) from public.products where is_active and nutrition = '' and slug like 'ec-%') = 0 as ec_products_have_nutrition,
  not exists (select 1 from public.products where slug in ('fo-tiao-qiang', 'yu-chi-geng') and is_active) as duplicates_hidden;

-- 05b（PR #74）套用後再加跑這段，兩欄都應該是 true。
select to_regclass('public.order_refunds') is not null as refunds_table,
       to_regprocedure('public.remind_expiring_points(timestamptz)') is not null as points_reminder;
