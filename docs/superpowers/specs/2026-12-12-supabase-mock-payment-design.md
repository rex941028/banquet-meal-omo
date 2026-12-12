# 設計文件：解開 Supabase 模式的模擬付款

- 日期：2026-12-12
- 規模：小範圍改動（Small change）

## 目的與背景
本專案為大學課堂專案，不會正式上架收款，且不規劃實際申請／串接綠界商店金流。目前一旦連上本機 Supabase（非記憶體展示模式），結帳付款頁會強制導向綠界並關閉模擬付款，導致訂單停留在 `pending_payment`，無法在本機 Supabase 完整展示「付款 → 產生取貨 QR → 門市核銷 → 累點 → 宴席報表」整條 OMO 主線。

## 目標、非目標與反目標
- **目標**
  - 將「資料層模式（`supabase` / `memory`）」與「金流模式（`mock` / `ecpay`）」解耦。
  - 在本機 Supabase 模式下，可直接透過「模擬付款成功／失敗」走完正式資料庫交易（`applyPaymentResult → supabaseRepo.commitPayment → DB function commit_payment`）。
  - 保留所有既有綠界簽章、回呼與跳轉程式碼及測試完整運作。
- **非目標**
  - 不串接真實綠界測試／正式金流，不更動 `/api/ecpay/notify` 或 `CheckMacValue` 驗簽邏輯。
  - 不更動資料庫 schema 或 SQL functions。
- **反目標**
  - 不可在正式填入綠界金鑰且顯式設定 `PAYMENT_MODE=ecpay` 時誤開模擬付款。
  - 不可破壞既有 E2E 測試所依賴的按鈕文字（`模擬付款成功`、`模擬付款失敗`）。

## 限制條件
- 所有環境判斷維持於伺服器端模組（[lib/env.ts](../../lib/env.ts) 保持 `import 'server-only'`），不得將金流密鑰暴露給前端。
- 模擬付款 Action 仍須驗證登入身分與訂單擁有者（`order.memberId === member.id`），僅當 `isPaymentMock()` 為 `true` 時才允許執行。
- 程式碼遵守 TypeScript strict（無 `any`），UI 文字遵循台灣繁體中文規範。

## 方案比較與選擇
1. **方案 A（已選用）：獨立金流開關 `PAYMENT_MODE=mock`，未填真實綠界金鑰時自動走模擬**
   - 解耦資料層與金流層，本機接上 Supabase 無須設定綠界即可完整示範，同時保留日後填入綠界金鑰切換的能力。
2. **方案 B（未選用）：嚴格顯式開關 `PAYMENT_MODE=mock`（無自動 fallback）**
   - 較保守但每次新環境都需手動補設定。
3. **方案 C（未選用）：全面移除綠界分支一律模擬付款**
   - 會讓既有綠界跳轉與組表單程式碼成為死碼，不利課堂架構說明。

## 設計細節
1. **`lib/env.ts`**
   - 新增 `export type PaymentMode = 'mock' | 'ecpay';`
   - 新增 `paymentMode(): PaymentMode` 與 `isPaymentMock(): boolean`：
     - `isDemo()`（`dataMode() === 'memory'`）→ 回傳 `'mock'`。
     - `process.env.PAYMENT_MODE === 'mock'` → 回傳 `'mock'`。
     - `process.env.PAYMENT_MODE === 'ecpay'` → 回傳 `'ecpay'`。
     - 其餘情況（未指定 `PAYMENT_MODE`）：檢查 `ECPAY_MERCHANT_ID`、`ECPAY_HASH_KEY`、`ECPAY_HASH_IV` 是否皆有真實非空值且非佔位字樣（例如 `your-` 開頭）；若缺漏或仍為佔位值則回傳 `'mock'`，否則回傳 `'ecpay'`。
2. **`app/(shop)/checkout/pay/page.tsx`**
   - 將 `if (!isDemo())` 改為 `if (!isPaymentMock())`。
   - 頁面上方提示標籤依 `isDemo()` 區分文案：
     - 展示模式維持：「展示模式：正式環境會導向綠界付款頁」
     - Supabase + 模擬付款顯示：「模擬付款模式：付款結果將直接寫入資料庫（未串接綠界）」
   - 保留 `模擬付款成功`、`模擬付款失敗` 按鈕文字不變。
3. **`app/actions/demo.ts`**
   - 將 `if (!isDemo())` 改為 `if (!isPaymentMock())`。
   - 模擬付款成功後呼叫 `revalidatePath('/', 'layout')` 確保會員中心與商品庫存即時更新，再導向 `/checkout/result?order=...`。
4. **環境設定**
   - `.env.example` 與本機 `.env.local` 補上 `PAYMENT_MODE=mock`（含註解說明可設 `mock` / `ecpay` 或留空自動偵測）。
5. **單元測試**
   - 新增 `tests/unit/env.test.ts` 覆蓋 `paymentMode()` / `isPaymentMock()` 所有分支（memory 模式、顯式 `mock`、顯式 `ecpay`、未設且金鑰為空／佔位值、未設且金鑰完整）。

## 交給實作階段決定的細節
- 佔位值偵測函式的具體實作方式（純函式抽離以便 Vitest 單元測試，不影響 `server-only` 邊界）。
