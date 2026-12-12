# 設計文件：階段四 — 擴充喜宴範例商品、前台搜尋排序、會員改名與通知已讀

- 日期：2026-12-12
- 規模：子專案（階段四／共四階段）

## 目的與背景
目前站內僅有 4 道上架範例商品（且「甜點」分類為空），前台 `/products` 只能依分類點選、無法搜尋或依價格排序；會員中心 `/account` 雖在資料庫早已預留 `members.display_name` 更新權限與 `notifications.read_at` 已讀欄位，但尚未接上操作介面。本階段擴充 5 道經典喜宴菜色（含高質感菜色實拍圖與雙據點批號），並補齊前台搜尋排序、會員姓名編輯與通知已讀功能，讓整體展示更豐富且前後端欄位零閒置。

## 目標、非目標與反目標
- **目標**
  1. **新增 5 道經典台式喜宴範例商品**（總計 9 道上架商品 + 1 道既有草稿 `wu-liu-ju`，補齊「湯品／主食／主菜／甜點」全部四個分類），均附高質感菜色實拍圖（`public/images/products/<slug>.jpg`）、完整法定食品標示以及中央倉（`wh-main`）與門市冷凍櫃（`st-hall`）進貨批號：
     - `suan-rong-ming-xia` — 蒜蓉蒸明蝦（主菜，NT$780）
     - `wu-gu-ji-tang` — 人蔘烏骨雞湯（湯品，NT$920）
     - `hai-xian-xi-lu-rou` — 蘭陽西魯肉（湯品，NT$580）
     - `ying-hua-xia-you-fan` — 櫻花蝦干貝米糕（主食，NT$660）
     - `gui-yuan-ba-bao-fan` — 桂圓八寶甜米糕（甜點，NT$380）
  2. **前台商品搜尋與排序（`/products`）**：支援關鍵字搜尋（比對商品名稱、簡介、成分與分類）＋分類篩選＋排序（精選預設／價格由低到高／價格由高到低），並支援一鍵清除篩選；首頁「本月熱賣」顯示前 6 道精選商品（含既有 4 道經典菜以相容 E2E），點擊「看全部」瀏覽完整 9 道商品。
  3. **會員編輯顯示姓名（`/account`）**：串接既有 RLS `members_self_update`（`grant update (display_name)`），讓會員可隨時修改顯示名稱，並同步反映至會員中心與結帳頁預設收件人。
  4. **站內通知標記已讀（`/account`）**：將 `Notification` 補上 `readAt: string | null`，串接既有 RLS `notifications_mark_read`，在會員中心顯示未讀數徽章、未讀視覺區分、單筆「標記已讀」與「全部已讀」按鈕。
- **非目標**
  - 不新增商品評價／收藏清單、不更動既有 5 道商品（特別保留 `wu-liu-ju` 草稿與原有 9 筆批號數量不變）。
  - 不變更 `members` 與 `notifications` 既有的 RLS 策略（兩者皆已完備）。
  - 不新增任何第三方 npm 套件。
- **反目標**
  - 新增商品 `slug` 不可與單元測試使用的 `ba-bao-fan` 衝突（本設計使用 `gui-yuan-ba-bao-fan`）。
  - 不可影響既有 E2E 與單元測試對原 5 道商品及 9 筆批號的斷言。
  - 不可允許會員透過改名 Action 修改 `role` 或 `points`（仍由 DB column-level GRANT 保護）。

## 限制條件
- 零新增 npm 套件；TypeScript strict mode（嚴禁 `any`）；金額一律整數新台幣。
- 手機優先（375px 寬度下 `/products` 搜尋列、分類晶片與 `/account` 卡片不產生水平溢出）。
- UI 與錯誤文案一律使用台灣繁體中文；程式碼註解與 commit message 使用英文。

## 設計細節

### 1. 新增 5 道喜宴範例商品與圖片（`public/images/products/` + `seed.ts` + `seed.sql` + `rls.test.sql`）
- 5 張圖片存於 `public/images/products/{suan-rong-ming-xia,wu-gu-ji-tang,hai-xian-xi-lu-rou,ying-hua-xia-you-fan,gui-yuan-ba-bao-fan}.jpg`。
- 固定 UUID 延續既有編號：`11111111-0000-4000-8000-000000000006` 至 `...000000000010`，批號 ID 為 `lot-10` 至 `lot-19`（每道菜各有中央倉與門市冷凍櫃 1 批，效期皆於未來 120–240 天，確保雙通路皆有庫存）。
- `lib/data/seed.ts` 與 `supabase/seed.sql` 保持完全同步。
- 更新 `supabase/tests/database/rls.test.sql` 第 17 行斷言：由 `4` 改為 `9`（`anon sees only the 9 active products`）。

### 2. 前台商品搜尋與排序（`lib/products/filter.ts` + `app/(shop)/products/page.tsx` + `app/(shop)/page.tsx`）
- 新增純函式模組 `lib/products/filter.ts`：
  - `export type ProductSort = 'featured' | 'price_asc' | 'price_desc';`
  - `export interface ProductFilter { category?: string; q?: string; sort?: ProductSort }`
  - `export function filterAndSortProducts<T extends Product>(products: readonly T[], filter: ProductFilter): T[]`
    - 先依 `category` 過濾，再依 `q.trim().toLowerCase()` 比對 `name`、`description`、`category` 與 `ingredients.join(' ')`。
    - 再依 `sort` 排序（不變動原陣列）：`price_asc` 依 `price` 升序、`price_desc` 依 `price` 降序、`featured` 維持原順序。
- `app/(shop)/products/page.tsx`：
  - 讀取 `searchParams: Promise<{ cat?: string; q?: string; sort?: string }>`。
  - 頂部新增 GET 搜尋與排序表單（綁定 `key={`${cat}|${q}|${sort}`}` 確保點擊「重設」軟導航時同步清空欄位）。
  - 分類晶片連結保留目前的 `q` 與 `sort` 查詢參數，切換分類不會遺失搜尋關鍵字。
  - 顯示符合商品筆數；查無結果時顯示友善空狀態與「查看全部商品」按鈕。
- `app/(shop)/page.tsx`：首頁「本月熱賣」呈現 `products.slice(0, 6)`（包含原本 4 道經典菜與 2 道新品），並在右側連結寫「看全部（9）」。

### 3. 會員編輯姓名與通知標記已讀（`types/domain.ts` + `lib/data/` + `app/actions/account.ts` + `/account`）
- `types/domain.ts`：`Notification` 新增 `readAt: string | null`。
- `lib/data/repo.ts`：`Repo` 新增：
  - `updateMemberName(memberId: string, displayName: string): Promise<{ ok: boolean; message?: string }>`
  - `markNotificationRead(memberId: string, notificationId: string): Promise<void>`
  - `markAllNotificationsRead(memberId: string): Promise<void>`
- `lib/data/memory.ts`：
  - 建立通知時加上 `readAt: null`。
  - 實作 `updateMemberName`、`markNotificationRead`、`markAllNotificationsRead`。
- `lib/data/supabase/repo.ts`：
  - `listNotifications` 補上映射 `readAt: (r.read_at as string | null) ?? null`。
  - `updateMemberName`：`await sb.from('members').update({ display_name: name }).eq('id', memberId)`（受限於既有 column-level `grant update (display_name)` 與 `members_self_update` RLS）。
  - `markNotificationRead`：`await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notificationId).eq('member_id', memberId).is('read_at', null)`。
  - `markAllNotificationsRead`：`await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('member_id', memberId).is('read_at', null)`。
- `app/actions/account.ts`（新檔）：
  - `updateMemberNameAction(_prev, formData)`：驗證登入、`displayName` 經 `trim()` 長度 1–20 字，呼叫 `repo.updateMemberName` 並 `revalidatePath('/', 'layout')`。
  - `markNotificationReadAction(formData)` 與 `markAllNotificationsReadAction()`：驗證登入、呼叫對應 repo 方法並 `revalidatePath('/account')`。
- `components/features/account/profile-name-form.tsx`（Client Component）：以 `<details>` 展開式表單讓會員編輯顯示名稱，避免佔用會員卡片首屏空間，送出後保留回饋訊息。
- `app/(account)/account/page.tsx`：
  - 會員卡片內放入 `<ProfileNameForm currentName={member.displayName} />`。
  - 通知區顯示未讀數 Badge（例如 `2 則未讀`），有未讀時右上角顯示「全部已讀」按鈕；每則通知依 `readAt` 區分樣式（未讀顯示紅點與「標記已讀」按鈕；已讀淡化並顯示「已讀」），顯示上限調為最近 10 則。

## 驗證與測試要求
- 單元測試（Vitest）：
  - `tests/unit/product-filter.test.ts`：覆蓋分類、關鍵字（名稱／簡介／成分／大小寫）、價格升／降序與組合篩選。
  - `tests/unit/memory-repo.test.ts`：補上 `updateMemberName`、`markNotificationRead`、`markAllNotificationsRead`（含不影響他人通知）以及 9 道上架商品與 4 大分類完整性確認。
- 資料庫 pgTAP 測試：
  - `supabase/tests/database/rls.test.sql`：更新 `anon` 可見上架商品數為 `9`，並補上驗證會員可更新自己的 `display_name`、可將自己的通知標記已讀（更新 `read_at`），且無法修改他人通知。
- 全套驗證：`npx supabase db reset`、`npx supabase test db`、`npm run lint`、`npm run typecheck`、`npm run test:unit`。

## 交給實作階段決定的細節
- 5 道新菜色的圖片生成 prompt 延續階段一統一的台式婚宴暖光擺盤風格與 4:3 比例。
