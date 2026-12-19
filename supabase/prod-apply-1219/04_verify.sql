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

-- 06b（聊天機器人）套用後再加跑這段，前兩欄應該是 true，最後一欄應該是 false（訪客不能直接寫入對話紀錄）。還沒套用 06b 時三欄會是 false、false、空白，這是正常的。
select to_regclass('public.chat_turns') is not null as chat_table,
       to_regprocedure('public.log_chat_turn(uuid, uuid, text, text, text, integer, boolean, integer)') is not null as chat_log_function,
       case when to_regprocedure('public.log_chat_turn(uuid, uuid, text, text, text, integer, boolean, integer)') is null then null
            else has_function_privilege('anon', 'public.log_chat_turn(uuid, uuid, text, text, text, integer, boolean, integer)', 'execute') end as anon_can_log_chat;
