# 設計文件：階段三 — OMO 營運儀表板與門市 POS 點數折抵

- 日期：2026-12-12
- 規模：子專案（階段三／共四階段）

## 目的與背景
本專案的核心價值在於 OMO（Online-Merge-Offline）線上線下整合。目前後台 `/admin` 首頁僅自動跳轉至商品頁，缺乏呈現「三通路營收對比、喜宴 QR 轉換成效、熱銷菜色排行與庫存警示」的總覽儀表板；同時，會員雖然可以在線上結帳時折抵點數，在門市現場 POS（`/store/pos`）卻只能累點、無法查詢與折抵點數。本階段補齊這兩塊，讓 OMO 商業洞察與跨通路點數雙向流通完整落地。

## 目標、非目標與反目標
- **目標**
  1. 將 `/admin` 升級為 **OMO 營運總覽儀表板**（並於後台側邊欄加入第一項「營運總覽」），純 Tailwind CSS 視覺化呈現：
     - 核心 KPI 卡：有效總營收、有效訂單數、喜宴 QR 占比（筆數與營收）、庫存異常提醒（已過期／30 天內即期／低庫存批號數，可點擊直達 `/admin/inventory`）。
     - 三通路（線上商店／喜宴 QR／門市 POS）訂單數、營收與占比橫條圖。
     - 熱銷菜色排行（Top 5）：售出份數與銷售金額長條圖。
     - 近期喜宴場次成效列表（附桌卡 QR 快捷連結）。
     - 所有營收與銷量統計皆嚴格排除 `pending_payment`、`cancelled`、`refunded` 訂單。
  2. 擴充門市 POS（`/store/pos`）支援 **會員點數查詢與點數折抵**：
     - 新增最小揭露 RPC `lookup_member_for_pos(p_phone)`（僅限 `staff`／`admin`，只回傳會員 `display_name` 與 `points`，不揭露其他個資，遵守領域鐵律 8）。
     - 擴充 `pos_sale` 支援 `p_use_points boolean default false`，共用既有的 `_compute_order_quote` 與 `_points_earned_for`，與線上結帳使用完全一致的「1 點折 NT$1、最高折抵 20%、依實付金額累點」規則。
     - POS 畫面支援輸入手機後查詢可用點數、勾選折抵點數並即時預覽折抵金額與應收總額，收款完成頁清楚呈現折抵與新獲得點數。
- **非目標**
  - **不包含門市鏡頭掃描 QR 核銷功能**（已依使用者要求明確排除；維持既有的條碼槍／6 位數手動輸入核銷）。
  - 不引入外部圖表套件（如 Recharts / Chart.js），維持零新增 npm 套件。
  - 不實作日期區間自訂篩選器或匯出 CSV。
- **反目標**
  - 不可破壞既有 3 參數呼叫 `pos_sale(p_lines, p_location, p_member_phone)`（包含既有的 pgTAP 與單元測試）。
  - 不可為了 POS 查詢點數而放寬 `members` 表的 RLS（門市人員仍不得直接 `SELECT` 他人 `members` 全表）。
  - 不可將待付款、已取消或已退款訂單算入儀表板營收或熱銷排行。

## 限制條件
- 零新增 npm 套件；TypeScript strict mode（嚴禁 `any`）；金額與點數一律整數運算。
- 新增／變更的 `SECURITY DEFINER` RPC 必須明確設定最小執行權限（`revoke ... from public, anon`，`grant ... to authenticated`，內部驗證 `public.is_staff()`）。
- UI 與錯誤訊息一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。

## 方案比較與選擇
- **儀表板資料來源**：直接於 `/admin` Server Component 呼叫既有的 `repo.listAllOrders()`、`repo.listEventStats()`、`repo.listLots()`，並透過純函式 `lib/orders/analytics.ts` 計算 KPI、通路分布與菜色排行；優點是同時支援 Supabase 與記憶體展示模式且 100% 可單元測試，無需維護兩份重複的 SQL 聚合查詢。
  - *（註：須確認 `supabase/repo.ts` 的 `listAllOrders()` 目前有 `.limit(100)`；對課堂專案規模足夠，會在儀表板註明統計範圍或視需要放寬至 500 筆。）*
- **POS 點數規則**：共用 `_compute_order_quote(v_subtotal, 'pickup', 0, v_member.points, p_use_points)` 與 `computeQuote(...)`，確保線上與線下計價規則單一來源、零分叉。

## 設計細節

### 1. OMO 營運分析純邏輯模組（`lib/orders/analytics.ts`）
- 有效訂單判斷：`isEffectiveOrder(order)` 排除 `pending_payment`、`cancelled`、`refunded`。
- `export interface ChannelSummary { channel: Channel; orders: number; revenue: number; sharePercent: number }`
- `export interface DishRank { productId: string; name: string; qtySold: number; revenue: number }`
- `export interface OmoAnalytics`:
  - `totalRevenue: number`
  - `totalOrders: number`
  - `qrOrders: number`
  - `qrRevenue: number`
  - `qrRevenueShare: number`（四捨五入整數百分比，`totalRevenue === 0` 時為 `0`）
  - `channels: ChannelSummary[]`（固定順序：`online`、`qr`、`store`）
  - `topDishes: DishRank[]`（依 `revenue` 降序、同金額依 `qtySold` 降序，取前 5）
  - `expiredLots: number`、`expiringSoonLots: number`、`lowStockLots: number`（低庫存定義：未過期且 `qty <= 2`，與 `/admin/inventory` 一致）
- `export function computeOmoAnalytics(rows: readonly AdminOrderRow[], lots: readonly InventoryLot[], now?: Date): OmoAnalytics`

### 2. 資料庫 Migration（`20261212000400_stage3_pos_points.sql`）
- **`public.lookup_member_for_pos(p_phone text) returns jsonb`**（`security definer`, `set search_path = public`）：
  - `if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;`
  - 依 `phone = trim(coalesce(p_phone, ''))` 查詢 `public.members`：
    - 找到：回傳 `jsonb_build_object('found', true, 'display_name', v_member.display_name, 'points', v_member.points)`。
    - 找不到：回傳 `jsonb_build_object('found', false)`。
  - `revoke execute ... from public, anon`；`grant execute ... to authenticated`。
- **擴充 `public.pos_sale`**：
  - 先 `drop function if exists public.pos_sale(jsonb, text, text);` 避免 3 參數與 4 參數預設值產生 overload 衝突。
  - 建立 `public.pos_sale(p_lines jsonb, p_location text, p_member_phone text, p_use_points boolean default false) returns jsonb`：
    - 沿用既有的 `is_staff()` 驗證、`_normalize_order_lines(p_lines)`、列鎖與 `_inventory_lot_availability` 檢查。
    - 若傳入 `p_member_phone` 非空，鎖定該會員列（`select * into v_member from public.members where phone = p_member_phone for update`）；查無會員維持回傳 `'查無此會員手機，可不填直接結帳'`。
    - 呼叫 `select * into v_quote from public._compute_order_quote(v_subtotal, 'pickup', 0, coalesce(v_member.points, 0), coalesce(p_use_points, false) and v_member.id is not null);`。
    - 插入 `orders`：`subtotal = v_subtotal, shipping_fee = 0, discount = 0, points_used = v_quote.points_used, total = v_quote.total`。
    - 扣減門市 FEFO 庫存（沿用 `_allocate_inventory`）。
    - 若 `v_member.id is not null`：
      - 若 `v_quote.points_used > 0`：`perform public._add_points(v_member.id, -v_quote.points_used, '門市消費 ' || v_number || ' 折抵', v_order_id);`。
      - 依實付 `v_quote.total` 累點：`perform public._add_points(v_member.id, public._points_earned_for(v_quote.total), '門市消費 ' || v_number || ' 累點', v_order_id);`。
    - 回傳 `jsonb_build_object('ok', true, 'order_id', v_order_id)`。
  - `revoke execute on function public.pos_sale(jsonb, text, text, boolean) from public, anon;`
  - `grant execute on function public.pos_sale(jsonb, text, text, boolean) to authenticated;`

### 3. `Repo` 介面與雙實作（`lib/data/`）
- `lib/data/repo.ts`：
  - 新增 `export interface PosMemberPreview { displayName: string; points: number }`。
  - `Repo` 新增 `lookupPosMember(phone: string): Promise<PosMemberPreview | null>`。
  - `posSale` 簽章擴充為 `posSale(lines: CartLine[], locationId: string, memberPhone: string | null, staffId: string, usePoints?: boolean): Promise<PosSaleResult>`。
- `lib/data/memory.ts` 與 `lib/data/supabase/repo.ts`：
  - 實作 `lookupPosMember`（`supabase/repo.ts` 呼叫 `lookup_member_for_pos` RPC；`memory.ts` 依手機查詢回傳 `{ displayName, points }`）。
  - 更新 `posSale` 支援 `usePoints = false`（`memory.ts` 改用 `computeQuote` 計算 `pointsUsed` 與 `total`，先扣 `pointsUsed` 再依 `total` 累點；`supabase/repo.ts` 傳入 `p_use_points: Boolean(usePoints)`）。

### 4. Server Actions 與頁面 UI
- `app/admin/layout.tsx`：側邊欄第一項加入 `{ href: '/admin', label: '營運總覽', exact: true }`。
- `app/admin/page.tsx`：替換掉 `redirect('/admin/products')`，改為 OMO 營運總覽儀表板：
  - 4 張 KPI 卡片（總有效營收、有效訂單數、喜宴 QR 占比、庫存效期／低庫存提醒）。
  - 三通路營收對比卡片（附占比橫條）。
  - 熱銷菜色 Top 5 排行卡片（附份數與金額橫條）。
  - 近期喜宴場次成效卡片（前 5 場＋連結 `/admin/events` 與桌卡 QR）。
- `app/actions/store.ts`：
  - 新增 `lookupPosMember(phone: string): Promise<{ ok: true; member: PosMemberPreview } | { ok: false; message: string }>`（`requireRole(['staff', 'admin'], '/store/pos')` + `normalizeTwPhone`）。
  - 更新 `posCheckout`：讀取 `usePoints = formData.get('usePoints') === 'on'`，傳入 `repo.posSale(..., usePoints)`；`PosState` 成功態新增 `pointsUsed: number`（保留 `points: number` 為新獲得點數），並以 `pointsEarnedFor(res.order.total)` 計算累點。
- `components/features/store/pos-terminal.tsx`：
  - 手機輸入框旁加入「查詢點數」按鈕，查詢後顯示會員姓名與可用點數（輸入手機變動時清除前次查詢結果避免誤折抵）。
  - 查到會員且有可用點數時，顯示「使用點數折抵（1 點折 NT$1，最高折 20%）」勾選框，並透過 `computeQuote` 即時預覽小計、點數折抵金額、應收總額與預計累點。
  - 收款完成頁顯示實收金額、折抵點數與新獲得點數。

## 驗證與測試要求
- 單元測試（Vitest）：
  - `tests/unit/analytics.test.ts`：覆蓋有效訂單過濾（排除 `pending_payment` / `cancelled` / `refunded`）、三通路營收占比、熱銷菜色 Top 5 排序、空資料歸零不產生 `NaN`、過期／即期／低庫存計數。
  - `tests/unit/memory-repo.test.ts`：補上 `lookupPosMember`、POS 不折抵點數（向下相容）、POS 折抵點數（最高 20% 上限、實付減少、先扣折抵再依實付累點、帳本留兩筆紀錄）。
- 資料庫 pgTAP 測試：
  - `supabase/tests/database/rls.test.sql`：驗證 `anon` 與一般會員無法呼叫 `lookup_member_for_pos`（`42501`），且門市人員 `staff` 可呼叫 `lookup_member_for_pos` 但仍無法直接讀 `members` 全表。
  - `supabase/tests/database/stock.test.sql`：驗證 4 參數 `pos_sale(..., true)` 正確折抵 20% 上限、寫入 `points_used` 與折抵後 `total`、先扣點再依實付累點，且既有 3 參數 `pos_sale(...)` 仍正常運作。
- 全套驗證：`npx supabase db reset`、`npx supabase test db`、`npm run db:types`、`npm run lint`、`npm run typecheck`、`npm run test:unit`。

## 交給實作階段決定的細節
- `app/admin/page.tsx` 長條圖寬度使用 inline `style={{ width: `${percent}%` }}` 呈現平滑視覺比例，最小顯示 0% 且不溢出容器。
