# 設計文件：階段二 — 訂單詳情、篩選、手動取消與退款

- 日期：2026-12-12
- 規模：子專案（階段二／共四階段）

## 目的與背景
目前後台 `/admin/orders` 僅列出訂單摘要並推進宅配狀態，管理者無法點進單筆訂單查看明細與收件地址、無法依狀態或通路篩選；會員下錯單或管理者需要取消待付款訂單時只能等逾時排程；且系統雖然定義了 `refunded` 狀態，卻沒有退款流程（含點數結算與冷凍庫存處置）。本階段補齊訂單從下單、出貨到取消／退款的完整生命週期。

## 目標、非目標與反目標
- **目標**
  1. `/admin/orders` 支援依訂單狀態、通路來源（線上／喜宴 QR／門市）與關鍵字（訂單編號或顧客姓名）篩選。
  2. 新增後台單筆訂單詳情頁 `/admin/orders/[id]`，顯示商品明細、金額拆解、來源通路與宴席資訊、收件地址／自取資訊、狀態時間軸與管理操作。
  3. 實作手動取消待付款訂單（`pending_payment → cancelled`）：透過 DB function `cancel_order(p_order)`，允許訂單本人（於 `/account/orders/[id]`）或管理者（於 `/admin/orders/[id]`）即時釋放保留庫存並退回折抵點數。
  4. 實作管理者退款（`refund_order(p_order)`，採用**方案 A**）：
     - 尚未出貨／未取貨（`paid`、`preparing`、`ready_for_pickup`）：狀態改為 `refunded`，自動將數量回補至對應據點最早未過期批號並寫入 `stock_adjustments` 稽核紀錄。
     - 已出貨／已送達／已取貨（`shipped`、`delivered`、`picked_up`）：依冷凍食品安全規範允許退款但**不回補庫存**。
     - 點數結算：退回折抵的 `points_used`，並收回原本獲得的累點（上限為會員目前點數餘額，避免違反 `members.points >= 0` 約束），全程記錄在 `point_ledger`。
  5. 宴席成效統計（`listEventStats`）排除已退款（`refunded`）訂單，確保報表營收準確。
  6. 順手修正會員訂單頁（`app/(account)/account/orders/[id]/page.tsx`）殘留的 `[會館名稱]` 佔位字樣，改用 `DEFAULT_VENUE_NAME`。
- **非目標**
  - 不串接綠界線上自動刷退 API（本專案不串接真實金流）。
  - 不實作部分品項退款（僅整筆訂單退款）。
  - 不修改既有 `notifications.kind` 資料表約束（保持最小 schema 變更）。
- **反目標**
  - 不可允許非本人且非管理者取消他人訂單。
  - 不可允許非管理者執行退款或查詢他人後台訂單詳情。
  - 退款收回點數絕不可因會員餘額不足而拋出 DB CHECK 錯誤導致退款失敗。
  - 已退款訂單不可重複退款，亦不可在門市核銷取貨。

## 限制條件
- 零新增 npm 套件；TypeScript strict（無 `any`）；金額與點數一律整數運算。
- 庫存與點數異動必須在 Postgres `SECURITY DEFINER` function 的單一 transaction 內以列鎖執行。
- UI 與錯誤訊息一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。

## 方案比較與選擇
1. **方案 A（已選用）：依交付狀態區分是否回補冷凍庫存**
   - 尚未交付（`paid` / `preparing` / `ready_for_pickup`）回補庫存並留稽核紀錄；已交付（`shipped` / `delivered` / `picked_up`）依冷凍食安規範不回補庫存。兼顧食安邏輯與完整課堂 Demo 情境。
2. **方案 B（未選用）：僅允許未交付訂單退款**
   - 較單純但無法示範已出貨／已取貨客訴退款。

## 設計細節

### 1. 純邏輯篩選模組（`lib/orders/filter.ts`）
- `export interface OrderFilter { status?: OrderStatus | ''; channel?: Channel | ''; q?: string }`
- `export function filterAdminOrders(rows: readonly AdminOrderRow[], filter: OrderFilter): AdminOrderRow[]`
  - 依 `status`、`channel` 精確過濾，並對 `q.trim().toLowerCase()` 比對 `row.order.number` 與 `row.customerName`。

### 2. 資料庫 Migration（`20261212000300_stage2_order_cancel_refund.sql`）
- **`public.cancel_order(p_order uuid) returns jsonb`**（`security definer`, `set search_path = public`）：
  - `if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;`
  - 鎖定 `orders` 列（`for update`），不存在回 `{ ok: false, message: '找不到訂單' }`。
  - 權限檢查：`if v_order.member_id is distinct from auth.uid() and not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;`
  - 狀態檢查：`if v_order.status <> 'pending_payment' then return { ok: false, message: '只有待付款訂單才能取消' }; end if;`
  - 刪除 `stock_reservations where order_id = v_order.id`。
  - 若 `v_order.member_id is not null and v_order.points_used > 0`：鎖定該會員列並呼叫 `public._add_points(v_order.member_id, v_order.points_used, '訂單 ' || v_order.number || ' 取消，退回折抵點數', v_order.id)`。
  - 更新 `orders set status = 'cancelled', expires_at = null where id = v_order.id`。
  - 回傳 `{ ok: true }`。
  - `revoke execute` from `public, anon`；`grant execute` to `authenticated`。
- **`public.refund_order(p_order uuid) returns jsonb`**（`security definer`, `set search_path = public`）：
  - `if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;`
  - 鎖定 `orders` 列（`for update`），不存在回 `{ ok: false, message: '找不到訂單' }`。
  - 狀態檢查：須為 `('paid', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'picked_up')`，否則回 `{ ok: false, message: '目前訂單狀態無法退款' }`。
  - 庫存回補（僅當 `v_order.status in ('paid', 'preparing', 'ready_for_pickup')`）：
    - 決定目標據點：`case when v_order.fulfillment = 'pickup' then coalesce(v_order.pickup_location_id, public._location_for('pickup')) else public._location_for('delivery') end`。
    - 依 `product_id` 排序走訪 `order_items`：查詢該商品在目標據點 `expires_on >= (now() at time zone 'Asia/Taipei')::date` 的最早一批（`order by expires_on, id limit 1 for update`）；若找到則 `update public.inventory_lots set qty = qty + item.qty` 並插入 `public.stock_adjustments (lot_id, delta, reason, actor_id)`（`reason = '訂單 ' || v_order.number || ' 退款回補'`）。
    - 以布林值 `v_restocked` 記錄是否實際回補（至少回補一筆即為 `true`）。
  - 點數結算（若 `v_order.member_id is not null`）：
    - 鎖定 `members` 列（`for update`）。
    - 若 `v_order.points_used > 0`：退回折抵點數（`reason = '訂單 ' || v_order.number || ' 退款，退回折抵點數'`）。
    - 計算 `v_earned := public._points_earned_for(v_order.total)`；查該會員最新點數餘額 `v_balance`，`v_clawback := least(v_balance, v_earned)`；若 `v_clawback > 0`，執行 `public._add_points(v_order.member_id, -v_clawback, '訂單 ' || v_order.number || ' 退款，收回累點', v_order.id)`。
  - 更新 `orders set status = 'refunded', expires_at = null where id = v_order.id`（**設計決定**：保留原 `pickup_token` 供後台留存紀錄，並在 `/store` 頁面分流顯示「此訂單已退款，不可交貨」；同步修正 `memory.ts` `uniquePickupToken` 只排除 `ready_for_pickup`，與 Postgres unique index 對齊）。
  - 回傳 `{ ok: true, restocked: v_restocked }`。
  - `revoke execute` from `public, anon`；`grant execute` to `authenticated`。

### 3. `Repo` 介面與雙實作（`lib/data/`）
- `Repo` 新增：
  - `getAdminOrder(orderId: string): Promise<AdminOrderRow | null>`
  - `cancelOrder(orderId: string, actorId: string, isAdmin: boolean): Promise<{ ok: boolean; message?: string }>`
  - `refundOrder(orderId: string, actorId: string): Promise<{ ok: boolean; restocked?: boolean; message?: string }>`
- `memory.ts` 與 `supabase/repo.ts` 同步實作上述 3 方法，並讓 `listEventStats()` 排除 `refunded` 狀態（改為排除 `pending_payment`、`cancelled`、`refunded`）。

### 4. Server Actions 與頁面 UI
- `app/actions/orders.ts`：新增 `cancelMyOrder(formData)`（驗證登入、呼叫 `repo.cancelOrder`、`revalidatePath('/', 'layout')`）。
- `app/actions/admin.ts`：新增 `cancelOrderAdmin(_prev, formData)` 與 `refundOrderAdmin(_prev, formData)`（回傳 `FormState` 並 `revalidatePath('/', 'layout')`），並讓 `advanceOrder` 也 `revalidatePath('/admin/orders', 'layout')`。
- `app/(account)/account/page.tsx`：
  - **（設計決定）**移除 `o.status !== 'cancelled' || o.pointsUsed > 0` 的過濾，讓會員手動取消或逾時取消的訂單都能在「我的訂單」清楚顯示「已取消」狀態紀錄。
- `app/(account)/account/orders/[id]/page.tsx`：
  - 待付款卡片加上「取消訂單」按鈕（呼叫 `cancelMyOrder`）。
  - `cancelled` 與 `refunded` 狀態顯示清楚狀態說明卡片。
  - 第 47 行 `[會館名稱]` 換成 `DEFAULT_VENUE_NAME`。
- `app/store/page.tsx`：
  - 當 `lookup?.status === 'not_ready'` 且 `lookup.order.status === 'refunded'` 時，顯示紅色警示「此訂單已退款 — 這筆訂單已辦理退款，不可交貨」，避免誤顯示成「訂單尚未付款」。
- `app/admin/orders/page.tsx`：
  - 讀取 `searchParams`（`status`、`channel`、`q`），透過 `filterAdminOrders()` 篩選並顯示筆數摘要與 GET 篩選表單。
  - 訂單編號與操作欄提供連結前往 `/admin/orders/[id]`。
- 新增 `app/admin/orders/[id]/page.tsx` + `components/features/admin/order-action-panel.tsx`：
  - 呈現訂單編號、狀態 Badge、通路來源與喜宴連結、下單時間、顧客名稱、商品明細與金額拆解、宅配地址或自取門市／取貨碼／核銷時間、訂單進度時間軸。
  - 依狀態提供對應操作：推進宅配狀態、取消待付款訂單、執行退款（清楚標示該狀態退款「會自動回補庫存」或「已交付冷凍商品不回補庫存」並附確認按鈕）。

## 驗證與測試要求
- 單元測試（Vitest）：
  - `tests/unit/order-filter.test.ts`：覆蓋狀態、通路、訂單編號／姓名大小寫搜尋與組合篩選。
  - `tests/unit/memory-repo.test.ts`：覆蓋 `cancelOrder`（本人與管理者可取消、他人被拒、釋放庫存與退回點數、非待付款被拒）、`refundOrder`（未出貨回補庫存與留異動紀錄、已出貨／已取貨不回補庫存、退回折抵點數並收回累點、餘額不足時扣至 0 不變負數、重複退款被拒、退款後取貨碼失效、宴席統計排除已退款訂單）。
- 資料庫 pgTAP 測試：
  - `supabase/tests/database/rls.test.sql`：驗證他人無法取消別人訂單、非管理者無法呼叫 `refund_order`。
  - `supabase/tests/database/stock.test.sql`：驗證 `cancel_order` 釋放保留與退點數；`refund_order` 對未交付訂單回補庫存與留 `stock_adjustments`、對已交付訂單不回補庫存、會員點數不足時扣至 0 不報錯、重複退款被拒。

## 交給實作階段決定的細節
- `order-action-panel.tsx` 退款操作採用二段式展開確認（或 inline 確認區）避免誤觸，不依賴瀏覽器原生 `window.confirm` 以確保行動裝置與無障礙體驗一致。
