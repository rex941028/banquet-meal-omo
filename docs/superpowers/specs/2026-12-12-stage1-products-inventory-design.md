# 設計文件：階段一 — 商品圖片、後台新增商品與進貨批號管理

- 日期：2026-12-12
- 規模：子專案（階段一／共四階段）

## 目的與背景
本系統為喜宴好味 OMO 冷凍調理包電商（大學課堂專案）。目前前台商品仍以純色塊顯示，且後台只能編輯既有商品與加減既有批號數量，缺乏「上架新菜色」、「上傳商品照片」、「新增不同效期的進貨批號」與「效期警示」功能，使商品與 FEFO 庫存的生命週期管理不夠完整。本階段一次補齊這三塊，讓 Demo 畫面質感與後台營運閉環同步到位。

## 目標、非目標與反目標
- **目標**
  1. 為現有 5 道招牌菜（`fo-tiao-qiang`、`hong-xun-mi-gao`、`dong-po-rou`、`yu-chi-geng`、`wu-liu-ju`）配上高質感實拍風格圖片（置於 `public/images/products/`），並同步更新 `lib/data/seed.ts`、`supabase/seed.sql` 與既有資料庫紀錄的 `image_url`。
  2. 後台新增與編輯商品皆支援直接上傳商品圖片（JPG / PNG / WebP、≤ 4MB）：Supabase 模式上傳至公開 Storage bucket `product-images`；記憶體展示模式轉為 data URL，讓無 Docker 環境同樣可展示上傳。
  3. 後台新增「新增商品」頁面（`/admin/products/new`），支援輸入商品代碼（`slug`）、基本資料、圖片與 5 項必填食品標示；維持領域鐵律 6（標示未齊只能存草稿，填完才能上架）。
  4. 後台「庫存與批號」（`/admin/inventory`）新增「新增進貨批號」功能，透過新的 Postgres `SECURITY DEFINER` function `create_inventory_lot` 寫入 `inventory_lots` 並自動記一筆 `'新批次入庫'` 的 `stock_adjustments` 稽核紀錄。
  5. `/admin/inventory` 批號表格標示效期狀態徽章：已過期（`< 今日台北日期`）標紅色「已過期（不列入可售）」、即將到期（`今日起 30 天內`）標黃色「即將到期（剩 N 天）」。
- **非目標**
  - 不實作商品刪除（已有下架功能，避免破壞歷史訂單外鍵）。
  - 不實作圖片裁切器、多圖輪播或倉間庫存調撥（保留在後續階段或不需要）。
  - 不新增任何第三方 npm 套件。
- **反目標**
  - 不可破壞既有商品頁、購物車、結帳與 E2E 測試流程。
  - 不可繞過 DB function 直接從前端寫入 `inventory_lots`（違反領域鐵律 2）。
  - 不可允許非 `admin` 角色透過 Storage 或 RPC 上傳圖片或建立批號。

## 限制條件
- 零新增 npm 套件（遵守 `.github/copilot-instructions.md`）。
- 金額一律整數新台幣；TypeScript strict（嚴禁 `any`）；UI 文字使用台灣繁體中文。
- 所有新增的 `SECURITY DEFINER` 函式必須明確設定最小執行權限（僅 `authenticated` 並於內部檢查 `public.is_admin()`，禁止 `anon`）。
- `next.config.ts` 調整 `experimental.serverActions.bodySizeLimit = '5mb'`，以容納 ≤ 4MB 圖片表單上傳。

## 方案比較與選擇
1. **方案 1（已選用）：Server Action 接檔上傳 → Supabase Storage `product-images`（展示模式轉 data URL）**
   - 權限集中於伺服器端（`requireRole(['admin'])`），與現有表單送出整合單純，雙模式體驗一致且零新套件。
2. **方案 2（未選用）：前端透過 Supabase Browser Client 直傳 Storage**
   - 需額外維護展示模式分支、前端上傳狀態與重試邏輯，對課堂專案過於繁瑣。

## 設計細節

### 1. 商品圖片資產與上傳（`lib/products/image.ts` + Storage migration）
- 靜態圖片存放：`public/images/products/{fo-tiao-qiang,hong-xun-mi-gao,dong-po-rou,yu-chi-geng,wu-liu-ju}.png`（引用路徑 `/images/products/<slug>.png`）。
- 新 migration 建立 Storage bucket `product-images`（`public = true`，`file_size_limit = 4194304`，允許 `image/jpeg`、`image/png`、`image/webp`），並設定 `storage.objects` RLS：
  - `SELECT`：公開允許 `bucket_id = 'product-images'`。
  - `INSERT` / `UPDATE` / `DELETE`：僅 `bucket_id = 'product-images' and public.is_admin()`。
  - 同步更新現有 5 道菜（僅當 `image_url is null`）填入對應 `/images/products/<slug>.png`。
- 伺服器端上傳 helper（`lib/products/image.ts`，含純驗證函式 `validateProductImage` 供單元測試）：
  - 檢查 `File` 是否存在且 `size > 0`；無上傳檔案時回傳 `{ ok: true, imageUrl: undefined }`（維持原圖不變）。
  - 驗證 MIME type 屬於 `image/jpeg`、`image/png`、`image/webp` 且 `size <= 4 * 1024 * 1024`，不符合回傳繁中錯誤訊息。
  - `dataMode() === 'supabase'`：使用 `createServerSupabase().storage.from('product-images').upload(path, buffer, { contentType, upsert: false })`，回傳 `getPublicUrl(path).data.publicUrl`。
  - `dataMode() === 'memory'`：轉為 `data:<mime>;base64,...` 回傳。

### 2. 後台新增商品與圖片編輯
- `lib/data/repo.ts`：
  - `LabelUpdate` 新增可選欄位 `imageUrl?: string | null`（未傳表示保持不變）。
  - 新增 `CreateProductInput = LabelUpdate & { slug: string; tone?: string }`。
  - `Repo` 介面新增 `createProduct(input: CreateProductInput): Promise<{ ok: true; product: Product } | { ok: false; message: string }>`。
- `lib/data/memory.ts` 與 `lib/data/supabase/repo.ts`：
  - `createProduct` 檢查 `slug` 格式（`^[a-z0-9]+(-[a-z0-9]+)*$`）與唯一性；重複時回傳 `{ ok: false, message: '這個商品代碼已被使用，請換一個' }`。
  - 依 `isLabelComplete(input)` 計算 `status`（`'ready' | 'draft'`），建立時先設 `is_active = false`（若使用者按「建立並上架」，由 Action 緊接著呼叫 `setProductActive(slug, true)`）。
  - `updateProduct` 支援在有新 `imageUrl` 時更新 `image_url`。
- 路由與元件：
  - `/admin/products`（[app/admin/products/page.tsx](../../app/admin/products/page.tsx)）：標題列右側加入「新增商品」連結按鈕（`/admin/products/new`），表格第一欄加入商品縮圖預覽（`ProductVisual`）。
  - 新增 `/admin/products/new`（`app/admin/products/new/page.tsx`）：渲染 `ProductForm mode="create"`。
  - 擴充 `ProductForm`（[components/features/admin/product-form.tsx](../../components/features/admin/product-form.tsx)）：
    - 支援 `mode?: 'edit' | 'create'`（預設 `'edit'`）。
    - 建立模式顯示 `slug` 輸入欄（placeholder `例如 ba-bao-fan`，只接受小寫英數字與連字號），成功建立後由 Action 導向 `/admin/products/<slug>`。
    - 基本資料區加入「商品照片」預覽與 `<input type="file" name="image" accept="image/jpeg,image/png,image/webp" />`（選擇本地檔案時即時預覽）。
  - `app/actions/admin.ts`：新增 `createProduct` Action，並讓 `saveProduct` 與 `createProduct` 共用圖片驗證上傳與商品 schema 驗證。

### 3. 後台新增進貨批號與效期警示
- 純邏輯模組 `lib/inventory/expiry.ts`：
  - `export const EXPIRING_SOON_DAYS = 30;`
  - `export type LotExpiryState = { status: 'expired' } | { status: 'expiring_soon'; daysLeft: number } | { status: 'ok'; daysLeft: number };`
  - `export function lotExpiryStatus(expiresOn: string, now?: Date): LotExpiryState`：以 `Asia/Taipei` 日曆日計算 `expiresOn - today` 天數；`< 0` 為 `expired`、`0..30` 為 `expiring_soon`、`> 30` 為 `ok`。
- 資料庫 migration（與 Storage bucket 合併在同一個新 migration `20261212000200_stage1_products_and_lots.sql`）：
  - 新增 `public.create_inventory_lot(p_product uuid, p_location text, p_lot_no text, p_expires_on date, p_qty integer) returns jsonb`（`security definer`, `set search_path = public`）：
    - 驗證 `public.is_admin()`（否則拋 `42501`）。
    - 驗證 `p_qty > 0`、`trim(p_lot_no) <> ''`、`p_expires_on is not null`、商品與據點皆存在。
    - **（設計決定）刻意不限制 `p_expires_on >= 今日`**：允許管理者補登既有冷凍櫃盤點批號，也方便課堂 Demo 現場建立即期／過期批號以直接驗證「顯示紅色過期徽章且不列入前台可售庫存」；現有 9 筆種子批號數量與效期維持不動，不破壞既有測試斷言。
    - 檢查 `(p_product, p_location, trim(p_lot_no))` 是否已存在；若存在回傳 `{ ok: false, message: '此商品在該據點已有相同批號' }`。
    - 寫入 `public.inventory_lots` 並同步寫入 `public.stock_adjustments (lot_id, delta, reason, actor_id)`（`reason = '新批次入庫'`）。
    - `revoke execute ... from public, anon;` 並 `grant execute ... to authenticated;`。
- `Repo` 介面與實作：
  - 新增 `CreateLotInput { productId: string; locationId: string; lotNo: string; expiresOn: string; qty: number }`。
  - 新增 `createLot(input: CreateLotInput, actorId: string): Promise<{ ok: true; lot: InventoryLot } | { ok: false; message: string }>`，於 `memory.ts`（同步記一筆 `stock_adjustments`）與 `supabase/repo.ts`（呼叫 `create_inventory_lot` RPC）雙模式實作。
- 畫面與 Action：
  - `app/actions/admin.ts` 新增 `createLot` Action（`requireRole(['admin'])` + Zod 驗證 + `revalidatePath('/', 'layout')`）。
  - 新增 `components/features/admin/create-lot-form.tsx`：放在 `/admin/inventory` 頁面頂部（商品下拉選單含所有商品、據點下拉選單從 `repo.listLocations()` 讀取、批號文字、有效期限日期、進貨數量）。
  - 更新 `app/admin/inventory/page.tsx`：於「有效期限」欄顯示 `lotExpiryStatus(l.expiresOn)` 對應 Badge（已過期顯示紅色「已過期（不列入可售）」、30 天內顯示黃色「即將到期（剩 N 天）」）。

## 驗證與測試要求
- 單元測試（Vitest）：
  - `tests/unit/expiry.test.ts`：覆蓋已過期、今日到期（0 天）、30 天內、31 天後。
  - `tests/unit/product-image.test.ts`：覆蓋空白無檔、合法 JPG/PNG/WebP、不支援格式、超過 4MB。
  - `tests/unit/memory-repo.test.ts`：補上 `createProduct`（含重複 slug 拒絕、標示完整度判斷、圖片更新）與 `createLot`（含重複批號拒絕、自動寫入異動紀錄、未過期批號增加可售庫存、已過期批號寫入但**不增加**可售庫存）。
- 資料庫 pgTAP 測試：
  - `supabase/tests/database/rls.test.sql`：驗證 `anon` 與一般會員無法呼叫 `create_inventory_lot`。
  - `supabase/tests/database/stock.test.sql`：驗證 `admin` 可建立新批號、重複批號被拒、自動寫入 `stock_adjustments`、未過期批號反映在 `product_availability()`、已過期批號不增加 `product_availability()`。
- 本機資料庫重設與型別同步：`npx supabase db reset`、`npx supabase test db`、`npm run db:types`、`npm run lint`、`npm run typecheck`、`npm run test:unit`。

## 交給實作階段決定的細節
- `ProductForm` 圖片本地預覽使用 `URL.createObjectURL` 並於 unmount／切換時 `revokeObjectURL`。
- 既有 5 道菜的圖片生成 prompt 細節（統一溫暖宴席打光、俯拍或 45 度角、陶瓷器皿擺盤、4:3 比例以貼合商品卡片）。
