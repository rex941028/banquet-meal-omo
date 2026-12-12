# Supabase 模擬付款實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 解耦資料層模式與金流模式，讓本機 Supabase 模式可直接使用既有的「模擬付款成功／失敗」流程走完正式資料庫交易，同時保留綠界程式碼與既有 E2E 測試相容性。

**Architecture:** 在 `lib/env.ts` 新增 `PaymentMode`、`paymentMode()` 與 `isPaymentMock()` 作為金流模式的單一判斷來源；`app/(shop)/checkout/pay/page.tsx` 與 `app/actions/demo.ts` 改依 `isPaymentMock()` 切換模擬付款與綠界表單，不更動資料庫 schema、SQL functions 與綠界驗簽邏輯。

**Tech Stack:** Next.js 15 App Router, TypeScript (strict), Vitest

**Spec:** [docs/superpowers/specs/2026-12-12-supabase-mock-payment-design.md](../specs/2026-12-12-supabase-mock-payment-design.md)

## Global Constraints

- 所有環境判斷維持於伺服器端模組（`lib/env.ts` 保持 `import 'server-only'`），不得暴露金流密鑰給前端。
- TypeScript strict mode，嚴禁 `any`。
- UI 文字一律使用台灣繁體中文，且保留「模擬付款成功」、「模擬付款失敗」按鈕文字以相容 E2E 測試。
- 模擬付款 Action 仍須驗證登入身分與 `order.memberId === member.id`，且僅在 `isPaymentMock()` 為 `true` 時允許執行。
- 不提交 `.env.local` 或任何機密；環境範本更新於 `.env.example`。

## Review Focus

- `PAYMENT_MODE` 含前後空白或大小寫變化（如 `" MOCK "`、`"ECPay"`）時，應正常解析不誤判。
- `PAYMENT_MODE` 設為非預期字串（如 `"sandbox"`）時，應退回自動偵測而非直接導向未設定金鑰的綠界。
- 綠界三欄（`ECPAY_MERCHANT_ID`、`ECPAY_HASH_KEY`、`ECPAY_HASH_IV`）僅部分填寫或含 `your-` 佔位值時，自動偵測必須回傳 `'mock'`。
- `DATA_MODE=demo`（記憶體展示模式）即使設了 `PAYMENT_MODE=ecpay` 與完整金鑰，仍固定回傳 `'mock'`。
- 當 `paymentMode() === 'ecpay'` 時，`simulatePayment` 必須拒絕執行並拋錯，避免在啟用綠界時繞過付款。

---

### Task 1: 在 `lib/env.ts` 實作 `paymentMode()` 與 `isPaymentMock()`（TDD）

**Files:**
- Modify: `lib/env.ts:1-29`
- Create: `tests/unit/env.test.ts`

**Interfaces:**
- Consumes: `dataMode()`, `ecpayConfig()` in `lib/env.ts`
- Produces:
  - `export type PaymentMode = 'mock' | 'ecpay'`
  - `export function paymentMode(): PaymentMode`
  - `export function isPaymentMock(): boolean`

- [ ] **Step 1: Write the failing unit tests in `tests/unit/env.test.ts`**

撰寫測試覆蓋以下 7 個行為（每次測試前後還原 `process.env`）：
1. 記憶體模式（缺少 Supabase env 或 `DATA_MODE=demo`）即使設了 `PAYMENT_MODE=ecpay` 與完整綠界金鑰，仍回傳 `'mock'` 且 `isPaymentMock() === true`。
2. Supabase 模式下設定 `PAYMENT_MODE=mock`（含空白與大小寫 `" MOCK "`）回傳 `'mock'`。
3. Supabase 模式下設定 `PAYMENT_MODE=ecpay`（含大小寫 `"ECPay"`）回傳 `'ecpay'` 且 `isPaymentMock() === false`。
4. Supabase 模式下未設 `PAYMENT_MODE`，且 `ECPAY_HASH_KEY` / `ECPAY_HASH_IV` 為空或仍為 `your-hash-key` / `your-hash-iv` 佔位值時，自動回傳 `'mock'`。
5. Supabase 模式下未設 `PAYMENT_MODE`，且 `ECPAY_MERCHANT_ID`、`ECPAY_HASH_KEY`、`ECPAY_HASH_IV` 皆為真實非佔位值時，自動回傳 `'ecpay'`。
6. Supabase 模式下 `PAYMENT_MODE` 為未知值（如 `"sandbox"`）時，退回自動偵測（無真實金鑰 → `'mock'`；有真實金鑰 → `'ecpay'`）。

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/env.test.ts`
Expected: FAIL（`paymentMode` 與 `isPaymentMock` 尚未匯出）

- [ ] **Step 3: Implement `PaymentMode`, `paymentMode()`, `isPaymentMock()` in `lib/env.ts`**

在 `lib/env.ts` 新增：
- 內部 helper `hasRealEcpayCredentials(): boolean`：檢查 `merchantId`、`hashKey`、`hashIV` 經 `.trim()` 後皆非空且不以 `your-` 開頭（不分大小寫）。
- `export type PaymentMode = 'mock' | 'ecpay';`
- `export function paymentMode(): PaymentMode`：先判斷 `if (isDemo()) return 'mock';`，接著讀 `(process.env.PAYMENT_MODE ?? '').trim().toLowerCase()`，`'mock'` 回傳 `'mock'`、`'ecpay'` 回傳 `'ecpay'`，其餘依 `hasRealEcpayCredentials()` 決定。
- `export function isPaymentMock(): boolean { return paymentMode() === 'mock'; }`

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/env.test.ts`
Expected: PASS（所有案例綠燈）

---

### Task 2: 切換付款頁、模擬付款 Action 與環境設定為 `isPaymentMock()`

**Files:**
- Modify: `app/(shop)/checkout/pay/page.tsx:1-59`
- Modify: `app/actions/demo.ts:1-25`
- Modify: `.env.example:1-28`
- Modify (local only, untracked): `.env.local`

**Interfaces:**
- Consumes: `isDemo()`, `isPaymentMock()` from `lib/env.ts`
- Produces:
  - `PayPage` 在 `isPaymentMock()` 為 `true` 時顯示模擬付款 UI（依 `isDemo()` 顯示對應提示文案）；否則跳轉綠界。
  - `simulatePayment` 在 `!isPaymentMock()` 時拋錯；執行付款後 `revalidatePath('/', 'layout')`。

- [ ] **Step 1: Update `app/actions/demo.ts`**

- 改為匯入 `revalidatePath`（from `next/cache`）與 `isPaymentMock`（from `@/lib/env`）。
- 將 `if (!isDemo()) throw new Error('Payment simulation is disabled outside demo mode');` 改為 `if (!isPaymentMock()) throw new Error('Payment simulation is disabled when PAYMENT_MODE=ecpay');`。
- 在 `await applyPaymentResult(...)` 之後、`redirect(...)` 之前呼叫 `revalidatePath('/', 'layout')`。

- [ ] **Step 2: Update `app/(shop)/checkout/pay/page.tsx`**

- 匯入 `isDemo, isPaymentMock`（from `@/lib/env`）。
- 將 `if (!isDemo())` 改為 `if (!isPaymentMock())`。
- 頁面上方小標籤改為：
  - `isDemo()` 時：`展示模式：正式環境會導向綠界付款頁`
  - 非 `isDemo()`（Supabase + 模擬付款）時：`模擬付款模式：付款結果將直接寫入資料庫（未串接綠界）`
- 保持 `模擬付款成功`、`模擬付款失敗` 按鈕文字不變。

- [ ] **Step 3: Update `.env.example` and local `.env.local`**

- 在 `.env.example` 的綠界設定區上方加入：
  ```
  # 金流模式：mock（模擬付款，課堂展示建議）| ecpay（綠界）| 留空則依綠界金鑰自動判斷
  PAYMENT_MODE=mock
  ```
- 在本機 `.env.local` 若尚未包含 `PAYMENT_MODE=`，補上 `PAYMENT_MODE=mock`。

- [ ] **Step 4: Run full verification suite**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
Expected: 全數 EXIT 0，所有單元測試（含 `tests/unit/env.test.ts`）通過。
（注意：避免在開發伺服器執行中跑 `npm run build` 覆寫 `.next/`；如需 build 驗證再另行提醒重啟 `npm run dev`。）
