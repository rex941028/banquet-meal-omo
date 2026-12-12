# 階段四：擴充喜宴範例商品、前台搜尋排序、會員改名與通知已讀 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增 5 道經典喜宴招牌菜（含實拍風格圖片與雙據點批號，補齊四大分類共 9 道上架商品），並補齊前台商品搜尋排序、會員編輯顯示姓名與站內通知標記已讀功能。

**Architecture:** 靜態菜色圖放 `public/images/products/` 並同步寫入 `seed.ts` 與 `seed.sql`；前台篩選排序抽離成純函式 `lib/products/filter.ts` 以便 TDD；會員改名與通知已讀直接複用資料庫既有 `members_self_update` 與 `notifications_mark_read` RLS，於 `Repo` 雙驅動與 `app/actions/account.ts` 串接。

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS v4, Zod, Supabase (Postgres + RLS), Vitest, pgTAP

**Spec:** [docs/superpowers/specs/2026-12-12-stage4-shop-member-catalog-design.md](../specs/2026-12-12-stage4-shop-member-catalog-design.md)

## Global Constraints

- 零新增 npm 套件；TypeScript strict mode（嚴禁 `any`）；金額一律整數新台幣。
- 保留原有 5 道商品（含草稿 `wu-liu-ju`）與 9 筆批號不變，不破壞既有單元測試、E2E 與 pgTAP 斷言。
- 新增商品 `slug` 不得使用 `ba-bao-fan`（避開 `memory-repo.test.ts` 測試用 slug），改用 `gui-yuan-ba-bao-fan`。
- 不放寬既有 `members` / `notifications` RLS，改名僅允許更新 `display_name`。
- 375px 手機寬度無水平溢出；UI 與錯誤文案一律台灣繁體中文；程式碼註解與 commit message 使用英文。
- 避免於開發伺服器執行期間覆寫 `.next/`（驗證以 `lint`、`typecheck`、`test:unit`、`supabase test db` 為主）。

## Review Focus

- `/products` 切換分類晶片必須保留 `q` 與 `sort`；送出搜尋表單必須保留目前 `cat`；點擊「重設」軟導航時須透過 `<form key>` 同步清空非受控欄位。
- `supabaseRepo.listProducts()` 必須加上 `.order('id')` 次排序，避免同批 `seed.sql` 寫入相同 `created_at` 時首頁前 6 商品順序不穩定。
- `markNotificationRead` 在雙驅動中皆須同時驗證 `id` 與 `memberId`，防止跨帳號修改他人通知，並於 `readAt` 已存在時維持冪等不覆蓋原時間。
- `updateMemberName` 須驗證經 `trim()` 後長度 1–20 字元，空字串或超長須回傳繁中錯誤訊息。
- 375px 手機寬度下 `/products` 搜尋排序表單與 `/account` 通知列均使用可換行 flex/grid 排版，不產生水平捲軸。

---

### Task 1: 生成 5 道新菜色圖片、擴充 Seed 與更新 pgTAP 權限測試

**Files:**
- Create: `public/images/products/suan-rong-ming-xia.jpg`
- Create: `public/images/products/wu-gu-ji-tang.jpg`
- Create: `public/images/products/hai-xian-xi-lu-rou.jpg`
- Create: `public/images/products/ying-hua-xia-you-fan.jpg`
- Create: `public/images/products/gui-yuan-ba-bao-fan.jpg`
- Modify: `lib/data/seed.ts`
- Modify: `supabase/seed.sql`
- Modify: `supabase/tests/database/rls.test.sql`

**Interfaces:**
- Produces: 5 道新上架商品（UUID `...0006`–`...0010`、圖片 `/images/products/<slug>.jpg`、批號 `lot-10`–`lot-19`）同步寫入 `seed.ts` 與 `seed.sql`。

- [ ] **Step 1: Generate 5 banquet dish photos using `image-generator`**

依規格生成 `suan-rong-ming-xia`（蒜蓉蒸明蝦）、`wu-gu-ji-tang`（人蔘烏骨雞湯）、`hai-xian-xi-lu-rou`（蘭陽西魯肉）、`ying-hua-xia-you-fan`（櫻花蝦干貝米糕）、`gui-yuan-ba-bao-fan`（桂圓八寶甜米糕）5 張 4:3 實拍質感美食圖並複製至 `public/images/products/<slug>.jpg`。

- [ ] **Step 2: Add the 5 dishes and 10 lots (`lot-10`–`lot-19`) to `lib/data/seed.ts` and `supabase/seed.sql`**

完整填寫 5 項法定食品標示、加熱步驟、售價與雙據點批號（效期 120–240 天）；既有 5 道商品與 `lot-1`–`lot-9` 維持不動。

- [ ] **Step 3: Update `supabase/tests/database/rls.test.sql` and run DB reset + pgTAP**

- 更新 `anon` 可見商品數斷言由 `4` 改為 `9`。
- 補測會員可更新自己的 `display_name`、可將自己的通知標記已讀（更新 `read_at`），且無法更新他人通知。
- Run: `$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset; npx supabase test db`
- Expected: `db reset` 成功、pgTAP 全數 PASS。

---

### Task 2: 實作前台商品搜尋與排序純邏輯模組 `lib/products/filter.ts`（TDD）

**Files:**
- Create: `lib/products/filter.ts`
- Create: `tests/unit/product-filter.test.ts`

**Interfaces:**
- Consumes: `Product` (`types/domain.ts`)
- Produces:
  - `export type ProductSort = 'featured' | 'price_asc' | 'price_desc'`
  - `export interface ProductFilter { category?: string; q?: string; sort?: ProductSort }`
  - `export function filterAndSortProducts<T extends Product>(products: readonly T[], filter: ProductFilter): T[]`

- [ ] **Step 1: Write failing unit tests in `tests/unit/product-filter.test.ts`**

覆蓋：
- 無篩選時維持原順序且回傳新陣列不變動原陣列。
- 依分類過濾（含「甜點」分類）。
- 關鍵字搜尋比對 `name`、`description`、`ingredients` 與 `category`（含前後空白與大小寫容錯）。
- 排序 `price_asc`（由低到高）、`price_desc`（由高到低）、`featured`（原順序）。
- 組合 `category + q + sort` 同時套用。

- [ ] **Step 2: Run test to verify RED failure**

Run: `npx vitest run tests/unit/product-filter.test.ts`
Expected: FAIL（模組尚未建立）

- [ ] **Step 3: Implement `lib/products/filter.ts`**

實作純函式 `filterAndSortProducts`。

- [ ] **Step 4: Run test to verify GREEN pass**

Run: `npx vitest run tests/unit/product-filter.test.ts`
Expected: PASS

---

### Task 3: 擴充 `Notification.readAt` 與 `Repo` 雙實作（改名、通知已讀與穩定排序）（TDD）

**Files:**
- Modify: `types/domain.ts`
- Modify: `lib/data/repo.ts`
- Modify: `lib/data/memory.ts`
- Modify: `lib/data/supabase/repo.ts`
- Modify: `tests/unit/memory-repo.test.ts`

**Interfaces:**
- Produces:
  - `Notification.readAt: string | null`
  - `Repo.updateMemberName(memberId: string, displayName: string): Promise<{ ok: boolean; message?: string }>`
  - `Repo.markNotificationRead(memberId: string, notificationId: string): Promise<void>`
  - `Repo.markAllNotificationsRead(memberId: string): Promise<void>`

- [ ] **Step 1: Write failing unit tests in `tests/unit/memory-repo.test.ts`**

新增測試覆蓋：
- 種子目錄提供 9 道上架商品且涵蓋「湯品」、「主食」、「主菜」、「甜點」四分類，且「五柳枝」維持草稿不上架。
- `updateMemberName`：更新成功並即時反映於 `getMember`，空白或超過 20 字回傳失敗。
- `markNotificationRead` 與 `markAllNotificationsRead`：付款產生的新通知預設 `readAt === null`，單筆標記已讀後寫入 `readAt` 且重複標記不覆蓋原時間；跨帳號標記無效；全部已讀將本人所有未讀通知標記 `readAt` 且不影響他人。

- [ ] **Step 2: Run test to verify RED failure**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: FAIL（`updateMemberName` / `markNotificationRead` / `markAllNotificationsRead` 尚未實作）

- [ ] **Step 3: Implement `types/domain.ts`, `lib/data/repo.ts`, `lib/data/memory.ts`, and `lib/data/supabase/repo.ts`**

- `types/domain.ts`：`Notification` 加 `readAt: string | null`。
- `lib/data/repo.ts`：加入三個新方法簽章。
- `lib/data/memory.ts`：建立通知時寫入 `readAt: null`，實作三個新方法（含 `trim()` 長度檢核與冪等檢查）。
- `lib/data/supabase/repo.ts`：`listProducts` 加上 `.order('id')` 次排序；`listNotifications` 映射 `readAt`；實作三個新方法（`markNotificationRead` 與 `markAllNotificationsRead` 均加 `.eq('member_id', memberId).is('read_at', null)`）。

- [ ] **Step 4: Run test to verify GREEN pass**

Run: `npx vitest run tests/unit/memory-repo.test.ts`
Expected: PASS

---

### Task 4: 前台搜尋排序頁與會員中心改名／通知已讀 UI & Actions

**Files:**
- Modify: `app/(shop)/products/page.tsx`
- Modify: `app/(shop)/page.tsx`
- Create: `app/actions/account.ts`
- Create: `components/features/account/profile-name-form.tsx`
- Modify: `app/(account)/account/page.tsx`

**Interfaces:**
- Consumes: `filterAndSortProducts`, `ProductSort` (`lib/products/filter.ts`); `Repo.updateMemberName`, `markNotificationRead`, `markAllNotificationsRead`
- Produces:
  - `/products` 支援 `cat`、`q`、`sort` 組合篩選與排序
  - `/` 首頁呈現精選前 6 道商品與「看全部（N）」
  - `app/actions/account.ts`: `updateMemberNameAction`, `markNotificationReadAction`, `markAllNotificationsReadAction`
  - `/account` 會員改名表單與通知未讀徽章／單筆與全部已讀

- [ ] **Step 1: Upgrade `app/(shop)/products/page.tsx` and `app/(shop)/page.tsx`**

- `products/page.tsx`：接受 `{ cat?, q?, sort? }`，加上帶 `key={`${cat}|${q}|${sort}`}` 與 hidden `cat` 的 GET 搜尋排序表單；分類晶片保留 `q` 與 `sort`；顯示筆數與空狀態重設按鈕。
- `(shop)/page.tsx`：呈現 `products.slice(0, 6)` 與「看全部（`{products.length}`）」。

- [ ] **Step 2: Create `app/actions/account.ts` and `components/features/account/profile-name-form.tsx`**

- `app/actions/account.ts`：實作三個 Server Actions（登入驗證、Zod 驗證、`revalidatePath`）。
- `profile-name-form.tsx`：收合式 `<details>` 編輯顯示名稱表單，送出後保留回饋訊息。

- [ ] **Step 3: Upgrade `app/(account)/account/page.tsx`**

- 會員卡片整合 `<ProfileNameForm currentName={member.displayName} />`。
- 通知區顯示未讀數 Badge、右上角「全部已讀」表單按鈕、最多 10 則通知、未讀與已讀清楚區分並附單筆「標記已讀」按鈕。

- [ ] **Step 4: Run full verification suite**

Run:
- `npm run lint`
- `npm run typecheck`
- `npm run test:unit`
- `npx supabase test db`
Expected: 全數 EXIT 0，0 錯誤，所有單元與資料庫測試 PASS。
