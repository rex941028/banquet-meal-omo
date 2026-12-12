# 階段二：訂單詳情、篩選、手動取消與退款 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 補齊後台訂單篩選與單筆詳情頁、會員與後台手動取消待付款訂單，以及依交付狀態區分冷凍庫存回補的管理者退款流程，並確保門市核銷、宴席統計與點數餘額全面一致。

**Architecture:** 新增 `lib/orders/filter.ts` 負責訂單篩選純邏輯；新增 `SECURITY DEFINER` RPC `cancel_order` 與 `refund_order` 在單一 Postgres transaction 內完成列鎖、庫存釋放／條件式回補與防負數點數結算；`Repo` 雙驅動（`memory.ts` / `supabase/repo.ts`）鏡像實作並同步排除 `refunded` 宴席營收；後台、會員中心與門市核銷頁全面接上操作與警示。

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS v4, Supabase (Postgres + RLS), Vitest, pgTAP

**Spec:** [docs/superpowers/specs/2026-12-12-stage2-orders-lifecycle-design.md](../specs/2026-12-12-stage2-orders-lifecycle-design.md)

## Global Constraints

- 零新增 npm 套件；TypeScript strict mode（嚴禁 `any`）；金額與點數一律整數運算。
- 庫存與點數異動必須在 Postgres `SECURITY DEFINER` function 內以列鎖執行，並設定最小執行權限（`revoke ... from public, anon`，`grant ... to authenticated`，內部驗證 `auth.uid()` / `public.is_admin()`）。
- UI 與錯誤文案一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。
- 避免於開發伺服器執行期間覆寫 `.next/`（驗證以 `lint`、`typecheck`、`test:unit`、`supabase test db` 為主）。

## Review Focus

- 會員花掉原本獲得的累點後，管理者對原訂單退款時，收回點數必須上限於目前餘額（最多扣至 `0`），不可觸發 `members.points >= 0` 失敗。
- 一般會員嘗試取消「他人訂單」必須拋 `42501`；嘗試取消「非 `pending_payment` 訂單」必須回傳失敗且不更動庫存或點數。
- 未交付訂單退款回補庫存時，若該商品在目標據點已無未過期批號，退款仍須順利完成（`restocked: false`）；若有未過期批號則回補至最早未過期批號並記一筆 `stock_adjustments`。
- 已交付訂單（`shipped`、`delivered`、`picked_up`）退款時，絕不可回補庫存或寫入 `stock_adjustments`，且須回傳 `restocked: false`。
- 已退款自取訂單保留 `pickup_token`，但在 `/store` 查詢或核銷時必須拒絕並明確顯示「此訂單已退款」（而非「訂單尚未付款」）。

---

### Task 1: 實作後台訂單篩選純邏輯模組 `lib/orders/filter.ts`（TDD）

**Files:**
- Create: `lib/orders/filter.ts`
- Create: `tests/unit/order-filter.test.ts`

**Interfaces:**
- Consumes: `AdminOrderRow` from `lib/data/repo.ts`, `Channel`, `OrderStatus` from `types/domain.ts`
- Produces:
  - `export interface OrderFilter { status?: OrderStatus | ''; channel?: Channel | ''; q?: string }`
  - `export function filterAdminOrders(rows: readonly AdminOrderRow[], filter: OrderFilter): AdminOrderRow[]`

- [ ] **Step 1: Write failing unit tests in `tests/unit/order-filter.test.ts`**

覆蓋：
- 無篩選條件時回傳全部訂單。
- 依 `status` 篩選（含 `cancelled`、`refunded`）。
- 依 `channel` 篩選（`online`、`qr`、`store`）。
- 依 `q`（含前後空白、大小寫不同）比對 `order.number` 與 `customerName`。
- 組合 `status + channel + q` 同時生效。

- [ ] **Step 2: Run test to verify RED failure**

Run: `npx vitest run tests/unit/order-filter.test.ts`
Expected: FAIL（模組尚未建立）

- [ ] **Step 3: Implement `lib/orders/filter.ts`**

以純函式過濾 `rows`，回傳新陣列不變動原陣列。

- [ ] **Step 4: Run test to verify GREEN pass**

Run: `npx vitest run tests/unit/order-filter.test.ts`
Expected: PASS

---

### Task 2: 資料庫 Migration（`cancel_order` 與 `refund_order` RPC）與 pgTAP 測試

**Files:**
- Create: `supabase/migrations/20261212000300_stage2_order_cancel_refund.sql`
- Modify: `supabase/tests/database/rls.test.sql`
- Modify: `supabase/tests/database/stock.test.sql`
- Regenerate: `types/database.ts`

**Interfaces:**
- Produces:
  - `public.cancel_order(p_order uuid) returns jsonb`（`{ ok: true }` 或 `{ ok: false, message: text }`；無權限拋 `42501`）
  - `public.refund_order(p_order uuid) returns jsonb`（`{ ok: true, restocked: boolean }` 或 `{ ok: false, message: text }`；非 admin 拋 `42501`）

- [ ] **Step 1: Write migration `supabase/migrations/20261212000300_stage2_order_cancel_refund.sql`**

依規格實作 `cancel_order` 與 `refund_order`：
- `cancel_order`：檢查 `auth.uid()`、鎖定訂單、檢查本人或 `is_admin()`、僅限 `pending_payment`、釋放 `stock_reservations`、退回 `points_used`（若有）、更新 `status = 'cancelled', expires_at = null`。
- `refund_order`：檢查 `is_admin()`、鎖定訂單、檢查狀態屬於 6 種已付款狀態之一、對 `paid`/`preparing`/`ready_for_pickup` 依 `product_id` 排序回補至目標據點最早未過期批號並記 `stock_adjustments`（`reason = '訂單 ' || v_order.number || ' 退款回補'`）、對 `shipped`/`delivered`/`picked_up` 不回補、鎖定會員退回 `points_used` 並以 `least(v_balance, v_earned)` 收回累點、更新 `status = 'refunded', expires_at = null`（保留 `pickup_token`）。
- 兩者皆 `revoke execute ... from public, anon` 並 `grant execute ... to authenticated`。

- [ ] **Step 2: Add pgTAP tests to `rls.test.sql` and `stock.test.sql`**

- `rls.test.sql`：新增驗證 `anon` 與非本人會員呼叫 `cancel_order` 拋 `42501`；`anon` 與一般會員呼叫 `refund_order` 拋 `42501`。
- `stock.test.sql`：新增驗證：
  - 會員本人呼叫 `cancel_order` 成功釋放保留庫存並退回折抵點數；對已取消／已付款訂單再次取消回傳 `ok = false`。
  - 管理者對未交付（`ready_for_pickup`）訂單呼叫 `refund_order` 回傳 `ok = true, restocked = true`，庫存回補且寫入 `stock_adjustments`，且 `redeem_pickup` 回傳 `not_ready`，重複退款回傳 `ok = false`。
  - 管理者對已交付（`picked_up`）訂單呼叫 `refund_order` 回傳 `ok = true, restocked = false`，庫存不變；且會員點數餘額低於原累點時安全扣至 `0` 不拋錯。

- [ ] **Step 3: Apply migration, run pgTAP tests, and regenerate DB types**

Run:
- `$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset`
- `npx supabase test db`
- `npm run db:types`
Expected: `db reset` 成功、pgTAP 全數 PASS、`types/database.ts` 更新完成。

---

### Task 3: 擴充 `Repo` 介面與 `memory.ts` / `supabase/repo.ts`（TDD）

**Files:**
- Modify: `lib/data/repo.ts`
- Modify: `lib/data/memory.ts`
- Modify: `lib/data/supabase/repo.ts`
- Modify: `tests/unit/memory-repo.test.ts`

**Interfaces:**
- Consumes: `cancel_order`, `refund_order` RPC from Task 2
- Produces:
  - `Repo.getAdminOrder(orderId: string): Promise<AdminOrderRow | null>`
  - `Repo.cancelOrder(orderId: string, actorId: string, isAdmin: boolean): Promise<{ ok: boolean; message?: string }>`
  - `Repo.refundOrder(orderId: string, actorId: string): Promise<{ ok: boolean; restocked?: boolean; message?: string }>`
  - `Repo.listEventStats()` 排除 `refunded` 訂單

- [ ] **Step 1: Write failing unit tests in `tests/unit/memory-repo.test.ts`**

新增測試覆蓋：
- `cancelOrder`：他人取消被拒；本人取消待付款訂單即時釋放保留庫存並退回折抵點數；已付款訂單無法取消。
- `refundOrder`（未交付）：狀態轉 `refunded`、`restocked === true`、庫存回補至最早未過期批號並寫入 `stock_adjustments`、退回折抵點數並收回累點、原取貨碼核銷回傳 `not_ready`、重複退款被拒、宴席統計不再計入該筆訂單與營收。
- `refundOrder`（已交付 `picked_up` + 點數餘額不足情境）：狀態轉 `refunded`、`restocked === false`、庫存不增加、會員點數最多扣至 `0` 不為負數。
- `getAdminOrder`：回傳訂單與顧客姓名，不存在回傳 `null`。

- [ ] **Step 2: Run tests to verify RED failure**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: FAIL（`cancelOrder` / `refundOrder` / `getAdminOrder` 尚未實作）

- [ ] **Step 3: Implement `repo.ts`, `memory.ts`, and `supabase/repo.ts`**

- `lib/data/memory.ts`：
  - 修正 `uniquePickupToken` 只檢查 `o.status === 'ready_for_pickup'`（對齊 Postgres unique index）。
  - 實作 `getAdminOrder`、`cancelOrder`、`refundOrder`（與 SQL 邏輯一致）。
  - `listEventStats` 改排除 `pending_payment`、`cancelled`、`refunded`。
- `lib/data/supabase/repo.ts`：
  - 實作 `getAdminOrder`、`cancelOrder`（呼叫 `cancel_order` RPC）、`refundOrder`（呼叫 `refund_order` RPC）。
  - `listEventStats` 改為 `.not('status', 'in', '(pending_payment,cancelled,refunded)')`。

- [ ] **Step 4: Run tests to verify GREEN pass**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: PASS

---

### Task 4: Server Actions 與 UI（後台訂單篩選與詳情、會員取消、門市已退款警示）

**Files:**
- Modify: `app/actions/orders.ts`
- Modify: `app/actions/admin.ts`
- Modify: `app/(account)/account/page.tsx`
- Modify: `app/(account)/account/orders/[id]/page.tsx`
- Modify: `app/store/page.tsx`
- Modify: `app/admin/orders/page.tsx`
- Create: `components/features/admin/order-action-panel.tsx`
- Create: `app/admin/orders/[id]/page.tsx`

**Interfaces:**
- Consumes: `filterAdminOrders` (`lib/orders/filter.ts`), `Repo.getAdminOrder` / `cancelOrder` / `refundOrder`, `DEFAULT_VENUE_NAME` (`lib/utils.ts`)
- Produces:
  - `app/actions/orders.ts`: `cancelMyOrder(formData)`
  - `app/actions/admin.ts`: `cancelOrderAdmin(_prev, formData)`, `refundOrderAdmin(_prev, formData)`
  - `/admin/orders` 篩選與 `/admin/orders/[id]` 詳情操作頁
  - `/account` 顯示所有狀態訂單、`/account/orders/[id]` 取消待付款與狀態提示
  - `/store` 掃到已退款訂單顯示「此訂單已退款」

- [ ] **Step 1: Add Server Actions in `app/actions/orders.ts` and `app/actions/admin.ts`**

- `cancelMyOrder(formData)`：驗證登入，呼叫 `repo.cancelOrder(orderId, member.id, member.role === 'admin')`，`revalidatePath('/', 'layout')`。
- `cancelOrderAdmin(_prev, formData)`：驗證 `requireRole(['admin'], '/admin/orders')`，呼叫 `repo.cancelOrder(orderId, admin.id, true)`，`revalidatePath('/', 'layout')`，回傳 `FormState`。
- `refundOrderAdmin(_prev, formData)`：驗證 `requireRole(['admin'], '/admin/orders')`，呼叫 `repo.refundOrder(orderId, admin.id)`，`revalidatePath('/', 'layout')`，依 `res.restocked` 回傳清楚繁中成功訊息（是否回補庫存）。
- `advanceOrder`：改為 `revalidatePath('/admin/orders', 'layout')` 與 `revalidatePath('/account', 'layout')`。

- [ ] **Step 2: Update `/account`, `/account/orders/[id]`, and `/store`**

- `app/(account)/account/page.tsx`：移除 `orders.filter((o) => o.status !== 'cancelled' || o.pointsUsed > 0)`，直接呈現所有訂單。
- `app/(account)/account/orders/[id]/page.tsx`：待付款卡片加上「取消訂單」表單按鈕；`cancelled` / `refunded` 狀態加提示卡片；將 `[會館名稱]` 替換為 `DEFAULT_VENUE_NAME`。
- `app/store/page.tsx`：於 `lookup?.status === 'not_ready'` 分支判斷 `lookup.order.status === 'refunded'`，顯示「此訂單已退款 — 這筆訂單已辦理退款，不可交貨」。

- [ ] **Step 3: Update `/admin/orders` and create `/admin/orders/[id]` + `OrderActionPanel`**

- `app/admin/orders/page.tsx`：接受 `searchParams: Promise<{ status?: string; channel?: string; q?: string }>`，套用 `filterAdminOrders()`，頂部加 GET 篩選表單（狀態、通路、關鍵字、重設），訂單編號與右側「詳情」連至 `/admin/orders/[id]`。
- `components/features/admin/order-action-panel.tsx`：Client Component，處理推進宅配狀態、取消待付款訂單、以及二段式展開確認的「執行退款」（清楚提示此訂單是否會回補冷凍庫存）。
- `app/admin/orders/[id]/page.tsx`：顯示完整單筆訂單資訊（含明細、金額拆解、來源與喜宴連結、宅配地址或自取門市／取貨碼／核銷時間、訂單時間軸與 `OrderActionPanel`）。

- [ ] **Step 4: Run full verification suite**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
- `npx supabase test db`
Expected: 全數 EXIT 0，0 錯誤，所有單元與資料庫測試 PASS。
