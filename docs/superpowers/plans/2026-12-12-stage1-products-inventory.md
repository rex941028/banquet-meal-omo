# 階段一：商品圖片、後台新增商品與進貨批號管理 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 為既有 5 道招牌菜配上高質感圖片，並在後台補齊圖片上傳（Supabase Storage / 展示模式 data URL）、新增商品、新增進貨批號（透過 DB function 含稽核紀錄）與即期／過期警示徽章。

**Architecture:** 圖片資產以靜態圖配給既有 5 道菜，新上傳檔案統一由 Server Action 驗證後於 Supabase 模式寫入公開 `product-images` bucket、於記憶體模式轉為 data URL；新增商品擴充既有的 `ProductForm` 並遵守食品標示必填鐵律；新增進貨批號走新的 `SECURITY DEFINER` RPC `create_inventory_lot`，效期狀態以純函式 `lotExpiryStatus` 計算並在 `/admin/inventory` 呈現徽章。

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS v4, Zod, Supabase (Postgres + Storage + RLS), Vitest, pgTAP

**Spec:** [docs/superpowers/specs/2026-12-12-stage1-products-inventory-design.md](../specs/2026-12-12-stage1-products-inventory-design.md)

## Global Constraints

- 零新增 npm 套件（使用專案既有套件與原生 Web/Next/Supabase API）。
- TypeScript strict mode，嚴禁 `any`；金額一律整數新台幣。
- UI 文字一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。
- 庫存異動一律透過 Postgres `SECURITY DEFINER` function 執行，且新增 DB function 須明確設定最小執行權限（僅 `authenticated` 並於內部檢查 `public.is_admin()`，撤銷 `public, anon`）。
- 現有 9 筆種子批號數量與效期維持不動，不破壞既有單元測試與 pgTAP 測試斷言。
- 避免於開發伺服器執行期間覆寫 `.next/`（驗證以 `lint`、`typecheck`、`test:unit`、`supabase test db` 為主）。

## Review Focus

- 表單未選取新圖片時瀏覽器送出的空 `File`（`size === 0`）必須視為「未更換圖片」，不可覆寫既有 `imageUrl` 或報錯。
- `create_inventory_lot` 與 `memoryRepo.createLot` 必須對 `lotNo` 執行 `trim()` 後檢查重複，防止以空白繞過同據點批號唯一性。
- 台北時區效期邊界：`expiresOn` 為台北「今日」時 `daysLeft = 0`（`expiring_soon`，仍可售）；「昨日」才為 `expired`（不列入可售）。
- 後台建立或儲存商品時，即使繞過前端 `disabled` 送出 `intent=publish`，只要食品標示不完整，伺服器端仍必須拒絕上架並維持 `is_active = false`。
- 上傳檔案 MIME type（如 `image/svg+xml`）或檔案大小（`> 4MB`）不符時，必須在伺服器端拒絕並回傳繁體中文錯誤訊息。

---

### Task 1: 生成 5 道菜色圖片、調整上傳上限並更新 Seed

**Files:**
- Create: `public/images/products/fo-tiao-qiang.png`
- Create: `public/images/products/hong-xun-mi-gao.png`
- Create: `public/images/products/dong-po-rou.png`
- Create: `public/images/products/yu-chi-geng.png`
- Create: `public/images/products/wu-liu-ju.png`
- Modify: `next.config.ts:1-8`
- Modify: `lib/data/seed.ts:15-115`
- Modify: `supabase/seed.sql:8-23`

**Interfaces:**
- Produces: 靜態圖片路徑 `/images/products/<slug>.png` 寫入 5 道種子商品的 `imageUrl` / `image_url`，以及 `next.config.ts` 的 `experimental.serverActions.bodySizeLimit = '5mb'`。

- [ ] **Step 1: Generate 5 banquet dish photos using `image-generator`**

為 `fo-tiao-qiang`（佛跳牆）、`hong-xun-mi-gao`（紅蟳米糕）、`dong-po-rou`（東坡肉）、`yu-chi-geng`（魚翅羹）、`wu-liu-ju`（五柳枝）生成統一溫暖台式婚宴擺盤風格的 4:3 實拍質感美食圖，存入 `public/images/products/<slug>.png`。

- [ ] **Step 2: Configure Server Action upload limit in `next.config.ts`**

在 `next.config.ts` 加入 `experimental: { serverActions: { bodySizeLimit: '5mb' } }`。

- [ ] **Step 3: Populate `imageUrl` / `image_url` in `lib/data/seed.ts` and `supabase/seed.sql`**

將 5 道種子商品的 `imageUrl`（`seed.ts`）與 `image_url`（`seed.sql`）設為對應 `/images/products/<slug>.png`（其餘欄位與 9 筆批號維持不動）。

- [ ] **Step 4: Verify files and tests**

Run: `npm run typecheck; npm run test:unit`
Expected: EXIT 0，現有單元測試全部通過，5 張圖片皆存在於 `public/images/products/`。

---

### Task 2: 實作批號效期判斷與圖片驗證／上傳模組（TDD）

**Files:**
- Create: `lib/inventory/expiry.ts`
- Create: `tests/unit/expiry.test.ts`
- Create: `lib/products/image.ts`
- Create: `tests/unit/product-image.test.ts`

**Interfaces:**
- Consumes: `dataMode()` from `lib/env.ts`, `createServerSupabase()` from `lib/data/supabase/server.ts`
- Produces:
  - `lib/inventory/expiry.ts`:
    - `export const EXPIRING_SOON_DAYS = 30`
    - `export type LotExpiryState = { status: 'expired' } | { status: 'expiring_soon'; daysLeft: number } | { status: 'ok'; daysLeft: number }`
    - `export function lotExpiryStatus(expiresOn: string, now?: Date): LotExpiryState`
  - `lib/products/image.ts`:
    - `export const MAX_PRODUCT_IMAGE_BYTES = 4 * 1024 * 1024`
    - `export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const`
    - `export function validateProductImage(file: File | null | undefined): { ok: true; file: File | null } | { ok: false; message: string }`
    - `export async function uploadProductImage(slug: string, file: File | null | undefined): Promise<{ ok: true; imageUrl?: string } | { ok: false; message: string }>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/expiry.test.ts` and `tests/unit/product-image.test.ts`**

`tests/unit/expiry.test.ts` 覆蓋：
- 台北時間 `2026-12-12T10:00:00+08:00` 基準下：`2026-12-11` → `{ status: 'expired' }`、`2026-12-12` → `{ status: 'expiring_soon', daysLeft: 0 }`、`2027-01-11`（+30 天）→ `{ status: 'expiring_soon', daysLeft: 30 }`、`2027-01-12`（+31 天）→ `{ status: 'ok', daysLeft: 31 }`。
- UTC 跨日邊界：`2026-12-11T17:00:00Z`（台北為 `2026-12-12 01:00`）時，`2026-12-11` 應為 `expired`，`2026-12-12` 應為 `expiring_soon`（`daysLeft: 0`）。

`tests/unit/product-image.test.ts` 覆蓋：
- `null`、`undefined` 或 `size === 0` 的空 `File` → `{ ok: true, file: null }`。
- 合法 `image/jpeg`、`image/png`、`image/webp`（≤ 4MB）→ `{ ok: true, file }`。
- 不支援格式（如 `image/svg+xml`、`application/pdf`）→ `{ ok: false, message: ... }`。
- 超過 `4MB` → `{ ok: false, message: ... }`。
- 在記憶體展示模式下呼叫 `uploadProductImage('ba-bao-fan', pngFile)` → 回傳 `{ ok: true, imageUrl: 'data:image/png;base64,...' }`；傳空檔 → `{ ok: true, imageUrl: undefined }`。

- [ ] **Step 2: Run tests to verify RED failure**

Run: `npx vitest run tests/unit/expiry.test.ts tests/unit/product-image.test.ts`
Expected: FAIL（模組尚未建立）

- [ ] **Step 3: Implement `lib/inventory/expiry.ts` and `lib/products/image.ts`**

- `lib/inventory/expiry.ts` 以 `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', ... })` 取得台北日曆日，再以純 UTC date diff 計算整數天數。
- `lib/products/image.ts`（第一行加 `import 'server-only'`）：實作 `validateProductImage` 與 `uploadProductImage`（Supabase 模式上傳至 `product-images` bucket 的 `<slug>-<timestamp>.<ext>` 並取 `getPublicUrl`；memory 模式轉 base64 data URL）。

- [ ] **Step 4: Run tests to verify GREEN pass**

Run: `npx vitest run tests/unit/expiry.test.ts tests/unit/product-image.test.ts`
Expected: PASS

---

### Task 3: 資料庫 Migration（Storage bucket + 既有圖片 + `create_inventory_lot`）與 pgTAP 測試

**Files:**
- Create: `supabase/migrations/20261212000200_stage1_products_and_lots.sql`
- Modify: `supabase/tests/database/rls.test.sql`
- Modify: `supabase/tests/database/stock.test.sql`
- Regenerate: `types/database.ts`

**Interfaces:**
- Produces:
  - Storage bucket `product-images`（`public = true`, `file_size_limit = 4194304`, MIME 限 `image/jpeg`, `image/png`, `image/webp`）與最小權限 `storage.objects` RLS。
  - SQL RPC `public.create_inventory_lot(p_product uuid, p_location text, p_lot_no text, p_expires_on date, p_qty integer) returns jsonb`（`security definer`；成功回 `{ ok: true, lot_id: text }`，驗證失敗回 `{ ok: false, message: text }`；非 admin 拋 `42501`）。

- [ ] **Step 1: Write migration `supabase/migrations/20261212000200_stage1_products_and_lots.sql`**

內容包含：
1. `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('product-images', 'product-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp']) on conflict (id) do nothing;`
2. `storage.objects` RLS policies：`product_images_public_read`、`product_images_admin_insert`、`product_images_admin_update`、`product_images_admin_delete`。
3. 補填既有 5 道菜 `image_url`（僅 `where image_url is null`）。
4. 建立 `public.create_inventory_lot(p_product uuid, p_location text, p_lot_no text, p_expires_on date, p_qty integer)`：檢查 `is_admin()`、數量 `> 0`、`trim(p_lot_no) <> ''`、日期非空、商品與據點存在、同 `(product_id, location_id, lot_no)` 不重複（使用 trimmed `v_lot_no`），插入 `inventory_lots` 並同步寫入 `stock_adjustments`（`reason = '新批次入庫'`）。
5. `revoke execute` from `public, anon` 並 `grant execute` to `authenticated`。

- [ ] **Step 2: Add pgTAP tests to `rls.test.sql` and `stock.test.sql`**

- `rls.test.sql`：更新 `plan`，新增驗證 `anon` 與一般會員呼叫 `create_inventory_lot` 拋 `42501`。
- `stock.test.sql`：更新 `plan`，新增驗證 `admin` 建立未過期新批號成功並增加 `product_availability()` 與留下 `stock_adjustments`、重複批號（含前後空白）被拒、建立已過期新批號成功寫入但不增加 `product_availability()`。

- [ ] **Step 3: Apply migration, run pgTAP tests, and regenerate DB types**

Run:
- `$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset`
- `npx supabase test db`
- `npm run db:types`
Expected: `db reset` 成功、pgTAP 全數 PASS、`types/database.ts` 更新並通過 `npm run typecheck`。

---

### Task 4: 擴充 `Repo` 介面與 `memory.ts` / `supabase/repo.ts`（TDD）

**Files:**
- Modify: `lib/data/repo.ts`
- Modify: `lib/data/memory.ts`
- Modify: `lib/data/supabase/repo.ts`
- Modify: `tests/unit/memory-repo.test.ts`

**Interfaces:**
- Consumes: `isLabelComplete()` from `lib/products/label.ts`, `create_inventory_lot` RPC from Task 3
- Produces:
  - `LabelUpdate` 新增 `imageUrl?: string | null`
  - `export interface CreateProductInput extends LabelUpdate { slug: string; tone?: string }`
  - `export interface CreateLotInput { productId: string; locationId: string; lotNo: string; expiresOn: string; qty: number }`
  - `Repo.createProduct(input: CreateProductInput): Promise<{ ok: true; product: Product } | { ok: false; message: string }>`
  - `Repo.createLot(input: CreateLotInput, actorId: string): Promise<{ ok: true; lot: InventoryLot } | { ok: false; message: string }>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/memory-repo.test.ts`**

新增測試覆蓋：
- `createProduct` 建立草稿（標示未齊）與可上架商品（標示齊全、帶 `imageUrl`），且重複 `slug` 回傳 `{ ok: false }`。
- `updateProduct` 未傳 `imageUrl` 時保留原圖，傳新 `imageUrl` 時更新圖片。
- `createLot` 建立未過期批號會即時增加可售庫存並記一筆 `'新批次入庫'` 的 `stock_adjustments`；重複批號（含前後空白）被拒；建立已過期批號寫入批號清單與異動紀錄，但不增加可售庫存。

- [ ] **Step 2: Run tests to verify RED failure**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: FAIL（`createProduct` / `createLot` 尚未實作）

- [ ] **Step 3: Implement `repo.ts`, `memory.ts`, and `supabase/repo.ts`**

- `lib/data/repo.ts`：加入 `CreateProductInput`、`CreateLotInput`、`LabelUpdate.imageUrl?` 與 `Repo` 兩個新方法。
- `lib/data/memory.ts`：實作 `createProduct`、`updateProduct`（僅當 `u.imageUrl !== undefined` 才更新 `imageUrl`）與 `createLot`（`trim()` 批號、檢查重複、寫入 `lots` 與 `adjustments`）。
- `lib/data/supabase/repo.ts`：實作 `createProduct`（攔截 Postgres `23505` 回傳重複代碼訊息）、`updateProduct`（僅當 `u.imageUrl !== undefined` 寫入 `image_url`）與 `createLot`（呼叫 `create_inventory_lot` RPC 並查回該筆 `InventoryLot`）。

- [ ] **Step 4: Run tests to verify GREEN pass**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: PASS

---

### Task 5: 後台 UI 與 Server Actions（新增商品、圖片上傳、新增批號與效期警示）

**Files:**
- Modify: `app/actions/admin.ts`
- Modify: `components/features/admin/product-form.tsx`
- Modify: `app/admin/products/page.tsx`
- Create: `app/admin/products/new/page.tsx`
- Create: `components/features/admin/create-lot-form.tsx`
- Modify: `app/admin/inventory/page.tsx`

**Interfaces:**
- Consumes: `uploadProductImage` (`lib/products/image.ts`), `lotExpiryStatus` (`lib/inventory/expiry.ts`), `Repo.createProduct` / `Repo.updateProduct` / `Repo.createLot`
- Produces:
  - `app/actions/admin.ts`: `createProduct`, `saveProduct`（含圖片上傳）, `createLot`
  - `/admin/products/new` 路由與 `/admin/products` 新增按鈕及縮圖
  - `/admin/inventory` 新增進貨批號表單與效期紅／黃警示徽章

- [ ] **Step 1: Implement `createProduct`, `createLot`, and image upload in `app/actions/admin.ts`**

- `saveProduct`：呼叫 `uploadProductImage(slug, file)`，失敗回傳 `{ ok: false, message }`；成功將 `imageUrl` 傳入 `updateProduct`。
- `createProduct`：驗證 `requireRole(['admin'], '/admin/products/new')`、`slug`（`^[a-z0-9]+(-[a-z0-9]+)*$`）、商品欄位與圖片上傳；建立成功後若 `intent === 'publish'` 且標示齊全則嘗試 `setProductActive(slug, true)`（標示未齊拒絕上架並保留草稿）；最後 `revalidatePath('/', 'layout')` 並導向 `/admin/products/<slug>`。
- `createLot`：驗證 `requireRole(['admin'], '/admin/inventory')` 與 Zod schema（`productId`、`locationId`、`lotNo` 非空、`expiresOn` YYYY-MM-DD、`qty` 正整數），呼叫 `getRepo().createLot(...)` 與 `revalidatePath('/', 'layout')`。

- [ ] **Step 2: Update `ProductForm`, `/admin/products`, and create `/admin/products/new`**

- `ProductForm` 支援 `mode?: 'edit' | 'create'`：
  - `create` 模式使用 `createProduct` action、顯示 `slug` 輸入欄、按鈕顯示「建立草稿／建立商品」與「建立並上架」。
  - 兩種模式都在基本資料區顯示目前照片預覽（`ProductVisual` 或本地 `URL.createObjectURL` 預覽）與 `<input type="file" name="image" accept="image/jpeg,image/png,image/webp" />`。
- `app/admin/products/page.tsx` 加入右上角「新增商品」按鈕（`/admin/products/new`）與每列縮圖。
- 新增 `app/admin/products/new/page.tsx` 渲染麵包屑與 `<ProductForm mode="create" />`。

- [ ] **Step 3: Create `CreateLotForm` and update `/admin/inventory`**

- `components/features/admin/create-lot-form.tsx`：Client Component（`useActionState(createLot, null)`），提供商品選擇、據點選擇、批號輸入、有效期限日期輸入、進貨數量輸入與送出結果提示。
- `app/admin/inventory/page.tsx`：平行查詢 `listLots`、`listAdjustments`、`listProducts({ includeInactive: true })`、`listLocations()`；頂部放 `<CreateLotForm />`；批號表的「有效期限」欄透過 `lotExpiryStatus(l.expiresOn)` 顯示紅色 `已過期（不列入可售）` 或黃色 `即將到期（剩 N 天）` Badge。

- [ ] **Step 4: Run full verification suite**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
- `npx supabase test db`
Expected: 全數 EXIT 0，0 錯誤，所有單元與資料庫測試 PASS。
