# 階段三：OMO 營運儀表板與門市 POS 點數折抵 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 將 `/admin` 升級為視覺化 OMO 營運總覽儀表板，並讓門市 `/store/pos` 支援最小個資揭露的會員點數查詢與與線上一致的點數折抵（最高 20%）。

**Architecture:** 新增純分析模組 `lib/orders/analytics.ts` 統一聚合三通路營收、熱銷菜色 Top 5 與庫存異常數；資料庫新增 `lookup_member_for_pos` RPC 並擴充 `pos_sale(..., p_use_points default false)` 共用 `_compute_order_quote`；`Repo` 雙實作同步支援並接上 `/admin` 與 `/store/pos` UI。

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS v4, Supabase (Postgres + RLS), Vitest, pgTAP

**Spec:** [docs/superpowers/specs/2026-12-12-stage3-omo-dashboard-pos-points-design.md](../specs/2026-12-12-stage3-omo-dashboard-pos-points-design.md)

## Global Constraints

- 零新增 npm 套件；TypeScript strict mode（嚴禁 `any`）；金額與點數一律整數運算。
- 不包含門市鏡頭掃 QR 核銷功能。
- 新增／變更的 `SECURITY DEFINER` RPC 必須顯式 `revoke ... from public, anon`、`grant ... to authenticated`，內部驗證 `public.is_staff()`，且不可放寬 `members` 表的 RLS。
- 既有 3 參數呼叫 `pos_sale(p_lines, p_location, p_member_phone)` 必須 100% 向下相容。
- UI 與錯誤文案一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。
- 避免於開發伺服器執行期間覆寫 `.next/`（驗證以 `lint`、`typecheck`、`test:unit`、`supabase test db` 為主）。

## Review Focus

- POS 查詢會員 A 後若修改或清空手機號碼，前端必須立即重置查詢到的會員資料與折抵勾選，防止誤顯示他人點數或誤折抵。
- `pos_sale` 傳入 `p_use_points = true` 但未提供 `p_member_phone` 時，必須安全忽略折抵（`points_used = 0`），不可拋錯。
- 無有效訂單（`totalRevenue = 0`）或僅有待付款／取消／退款訂單時，儀表板所有百分比必須回傳 `0`，絕不出現 `NaN`。
- `pos_sale` 擴充第 4 參數前必須先 `drop function if exists public.pos_sale(jsonb, text, text)` 並重新設定 `revoke`/`grant`，避免 overload 歧義或權限外洩。
- 熱銷菜色排行須依 `productId` 聚合並使用歷史成交價快照 `unitPrice * qty`，避免商品改價後扭曲歷史營收。

---

### Task 1: 實作 OMO 營運分析純邏輯模組 `lib/orders/analytics.ts`（TDD）

**Files:**
- Create: `lib/orders/analytics.ts`
- Create: `tests/unit/analytics.test.ts`

**Interfaces:**
- Consumes: `AdminOrderRow` (`lib/data/repo.ts`), `lotExpiryStatus` (`lib/inventory/expiry.ts`), `Channel`, `InventoryLot`, `Order` (`types/domain.ts`)
- Produces:
  - `export interface ChannelSummary { channel: Channel; orders: number; revenue: number; sharePercent: number }`
  - `export interface DishRank { productId: string; name: string; qtySold: number; revenue: number }`
  - `export interface OmoAnalytics`
  - `export function computeOmoAnalytics(rows: readonly AdminOrderRow[], lots: readonly InventoryLot[], now?: Date): OmoAnalytics`

- [ ] **Step 1: Write failing unit tests in `tests/unit/analytics.test.ts`**

覆蓋：
- 空訂單與全為 `pending_payment`/`cancelled`/`refunded` 訂單時：所有營收／筆數／百分比皆為 `0`、`topDishes` 為空陣列、三通路陣列固定順序 `['online', 'qr', 'store']`。
- 混合有效與無效訂單時：正確排除無效訂單，計算總營收、總筆數、喜宴 QR 筆數／營收／占比，以及三通路營收與四捨五入百分比。
- 熱銷菜色排行：依 `productId` 聚合多筆訂單的 `qtySold` 與歷史成交額 `unitPrice * qty`，依 `revenue` 降序（同金額依 `qtySold` 降序）最多取前 5 名。
- 庫存異常計數：正確區分 `expiredLots`（`< 今日`）、`expiringSoonLots`（`0..30 天`）與 `lowStockLots`（未過期且 `qty <= 2`；已過期批號即使 `qty <= 2` 也不重複計入低庫存）。

- [ ] **Step 2: Run test to verify RED failure**

Run: `npx vitest run tests/unit/analytics.test.ts`
Expected: FAIL（模組尚未建立）

- [ ] **Step 3: Implement `lib/orders/analytics.ts`**

實作 `computeOmoAnalytics`，嚴格使用整數計算與 `lotExpiryStatus(lot.expiresOn, now)`。

- [ ] **Step 4: Run test to verify GREEN pass**

Run: `npx vitest run tests/unit/analytics.test.ts`
Expected: PASS

---

### Task 2: 資料庫 Migration（`lookup_member_for_pos` 與擴充 `pos_sale`）與 pgTAP 測試

**Files:**
- Create: `supabase/migrations/20261212000400_stage3_pos_points.sql`
- Modify: `supabase/tests/database/rls.test.sql`
- Modify: `supabase/tests/database/stock.test.sql`
- Regenerate: `types/database.ts`

**Interfaces:**
- Produces:
  - `public.lookup_member_for_pos(p_phone text) returns jsonb`（`{ found: true, display_name, points }` 或 `{ found: false }`；非 `staff`/`admin` 拋 `42501`）
  - `public.pos_sale(p_lines jsonb, p_location text, p_member_phone text, p_use_points boolean default false) returns jsonb`

- [ ] **Step 1: Write migration `supabase/migrations/20261212000400_stage3_pos_points.sql`**

- 建立 `public.lookup_member_for_pos(p_phone text)`（檢查 `is_staff()`、僅回傳 `display_name` 與 `points`、`revoke ... from public, anon`、`grant ... to authenticated`）。
- `drop function if exists public.pos_sale(jsonb, text, text);`
- 建立 4 參數 `public.pos_sale(p_lines jsonb, p_location text, p_member_phone text, p_use_points boolean default false)`：
  - 鎖定會員列（若有傳入 `p_member_phone`）。
  - 呼叫 `public._compute_order_quote(v_subtotal, 'pickup', 0, coalesce(v_member.points, 0), coalesce(p_use_points, false) and v_member.id is not null)`。
  - 寫入 `orders`（`subtotal`, `points_used`, `total`）、扣減門市 FEFO 庫存、先寫折抵帳本（若有 `points_used > 0`）再依 `v_quote.total` 累點。
  - `revoke execute` from `public, anon`、`grant execute` to `authenticated`。

- [ ] **Step 2: Add pgTAP tests to `rls.test.sql` and `stock.test.sql`**

- `rls.test.sql`：新增驗證 `anon` 與一般會員呼叫 `lookup_member_for_pos` 拋 `42501`；門市人員 `staff` 可呼叫 `lookup_member_for_pos('0912345678')` 取得 `found = true` 與 `points`（同時既有測試持續證明 `staff` 無法直接查 `members` 表）。
- `stock.test.sql`：新增驗證 `pos_sale(..., '0912345678', true)` 套用 20% 折抵上限、寫入正確 `points_used` 與 `total`、先扣折抵點數再依實付累點；且 `pos_sale(..., null, true)` 安全忽略折抵（`points_used = 0`）。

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
- Consumes: `lookup_member_for_pos`, `pos_sale(..., p_use_points)` from Task 2; `computeQuote`, `pointsEarnedFor` from `lib/orders/pricing.ts`
- Produces:
  - `export interface PosMemberPreview { displayName: string; points: number }`
  - `Repo.lookupPosMember(phone: string): Promise<PosMemberPreview | null>`
  - `Repo.posSale(lines: CartLine[], locationId: string, memberPhone: string | null, staffId: string, usePoints?: boolean): Promise<PosSaleResult>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/memory-repo.test.ts`**

新增測試覆蓋：
- `lookupPosMember` 查既有手機回傳 `{ displayName, points }`，查無手機回傳 `null`。
- `posSale(..., true)` 套用 20% 上限折抵（例如紅蟳米糕 880 元、小美 120 點 → 最多折 `floor(880*20/100) = 176`，小美剩 120 點故折 120 點、實付 760、累 7 點、餘額變 7 點，且 `point_ledger` 留下折抵與累點兩筆）。
- `posSale(..., null, staff.id, true)` 無會員時安全忽略折抵（`pointsUsed === 0`、`total === subtotal`）。

- [ ] **Step 2: Run tests to verify RED failure**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: FAIL（`lookupPosMember` 尚未實作、`posSale` 未套用 `usePoints`）

- [ ] **Step 3: Implement `repo.ts`, `memory.ts`, and `supabase/repo.ts`**

- `lib/data/repo.ts`：加入 `PosMemberPreview`、`lookupPosMember` 並更新 `posSale` 第 5 選填參數 `usePoints?: boolean`。
- `lib/data/memory.ts`：實作 `lookupPosMember`；`posSale` 改用 `computeQuote` 計算 `pointsUsed` 與 `total`，寫入 `order.pointsUsed` / `order.total`、先扣折抵再依 `total` 累點。
- `lib/data/supabase/repo.ts`：實作 `lookupPosMember`（呼叫 `lookup_member_for_pos` RPC）；`posSale` 傳入 `p_use_points: Boolean(usePoints)`。

- [ ] **Step 4: Run tests to verify GREEN pass**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: PASS

---

### Task 4: 後台 `/admin` OMO 儀表板與門市 POS 點數折抵 UI / Actions

**Files:**
- Modify: `app/admin/layout.tsx`
- Modify: `app/admin/page.tsx`
- Modify: `app/actions/store.ts`
- Modify: `components/features/store/pos-terminal.tsx`

**Interfaces:**
- Consumes: `computeOmoAnalytics` (`lib/orders/analytics.ts`), `Repo.lookupPosMember`, `Repo.posSale(..., usePoints)`, `computeQuote`, `PRICING_RULES` (`lib/orders/pricing.ts`)
- Produces:
  - `/admin` 營運總覽儀表板與側邊欄「營運總覽」項目
  - `app/actions/store.ts`: `lookupPosMemberAction(phone: string)`、`posCheckout` 支援 `usePoints` 並回傳 `{ ok: true, number, total, pointsUsed, points }`
  - `PosTerminal` 查詢點數、勾選折抵、即時金額預覽與收款完成明細

- [ ] **Step 1: Upgrade `/admin` layout and dashboard page**

- `app/admin/layout.tsx`：`items` 首項加入 `{ href: '/admin', label: '營運總覽', exact: true }`。
- `app/admin/page.tsx`：平行查詢 `listAllOrders()`、`listEventStats()`、`listLots()`，以 `computeOmoAnalytics` 計算指標並呈現：
  - 4 張 KPI 卡（總有效營收、有效訂單數、喜宴 QR 占比、庫存效期與低庫存提醒附 `/admin/inventory` 連結）。
  - 三通路營收對比（線上／喜宴 QR／門市 POS，含占比橫條）。
  - 熱銷菜色 Top 5（份數與金額橫條）。
  - 近期喜宴場次成效（前 5 場＋桌卡 QR 連結與 `/admin/events` 連結）。

- [ ] **Step 2: Add `lookupPosMemberAction` and `usePoints` support in `app/actions/store.ts`**

- `lookupPosMemberAction(rawPhone: string)`：驗證 `requireRole(['staff', 'admin'], '/store/pos')` 與 `normalizeTwPhone`，呼叫 `getRepo().lookupPosMember(phone)`，回傳 `{ ok: true, member }` 或友善繁中訊息。
- `posCheckout`：讀取 `usePoints = Boolean(phone) && formData.get('usePoints') === 'on'`，呼叫 `repo.posSale(lines, storeId, phone, staff.id, usePoints)`，回傳 `{ ok: true, number: res.order.number, total: res.order.total, pointsUsed: res.order.pointsUsed, points: phone ? pointsEarnedFor(res.order.total) : 0 }`。

- [ ] **Step 3: Upgrade `components/features/store/pos-terminal.tsx`**

- 手機欄位右側加「查詢點數」按鈕（使用 `useTransition` 呼叫 `lookupPosMemberAction`）。
- 手機輸入文字改變時立即清除已查詢的 `member` 與 `usePoints` 勾選狀態，並同步重設錯誤訊息。
- 查到會員且 `member.points > 0` 時顯示「使用點數折抵（可用 N 點，最高折應付 20%）」checkbox（`name="usePoints"`），搭配 `computeQuote` 即時顯示小計、點數折抵與應收金額。
- 收款完成頁顯示實收金額、折抵點數（若有）與新獲得點數（若有）。

- [ ] **Step 4: Run full verification suite**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
- `npx supabase test db`
Expected: 全數 EXIT 0，0 錯誤，所有單元與資料庫測試 PASS。
