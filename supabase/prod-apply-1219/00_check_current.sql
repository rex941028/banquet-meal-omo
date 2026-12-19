-- 先查目前狀態（唯讀）。結果每一列 true／false，代表那支 migration 的代表物件是否已經存在。
-- 全部 false：照 README 從 01a 開始。全部 true：migration 已經套用過，跳到 02。
-- 有 true 也有 false：先停下來，把結果貼回討論串，不要執行 01b。
select '20261219010000 pickup_transfer_only（orders.channel 已移除）' as migration,
       not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'channel') as applied
union all select '20261219020000 deduct_stock_at_pickup（order_lot_allocations 表）',
       to_regclass('public.order_lot_allocations') is not null
union all select '20261219021500 product_nutrition（products.nutrition 欄位）',
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'nutrition')
union all select '20261219030000 points_expiry（expire_points 函式）',
       to_regprocedure('public.expire_points(timestamptz)') is not null
union all select '20261219040000 returns_by_storage_type（order_returns 表）',
       to_regclass('public.order_returns') is not null
union all select '20261219050000 pickup_deadline（orders.pickup_due_at 欄位）',
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'pickup_due_at');

-- 01 會刪掉的資料，執行前先看有多少（刪了就救不回來，請先備份）：
select (select count(*) from public.events) as events_rows,
       (select count(*) from public.orders where channel <> 'online' or fulfillment = 'delivery') as orders_using_removed_flows;
