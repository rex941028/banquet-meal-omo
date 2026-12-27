# 系統架構與工程規範 (ARCHITECTURE.md)

## 1. 專案簡介
**喜宴好味 OMO 電商**：把婚宴會館宴席上最受歡迎的菜色（例如佛跳牆、紅蟳米糕、東坡肉、魚翅羹）製成冷凍調理包，線上下單、會館門市自取，並以 OMO（Online-Merge-Offline）整合會員、庫存與訂單。

### 目標使用者
| 角色 | 情境 |
| :--- | :--- |
| 喜宴賓客 | 吃完喜宴覺得好吃，回家上線下單，回會館門市自取 |
| 一般消費者 | 在線上商店購買年菜、家常宴客菜，到會館門市自取 |
| 新人 | 訂購調理包禮盒作為喜宴伴手禮 / 謝卡回禮 |
| 會館門市人員 | 確認轉帳入帳、核銷自取訂單、盤點冷凍櫃庫存 |
| 管理者 | 上架商品、管理庫存與批號、確認入帳、查看銷售成效 |

### OMO 核心情境
1. **線上導線下**：線上下單、銀行轉帳，門市確認入帳後發出取貨 QR code，到店出示由門市人員核銷（全部門市自取，spec 31.5）。
2. **不做線上金流與宅配**：依 spec 11.6，本階段不串接金流，也沒有冷凍宅配；喜宴桌卡 QR 與門市 POS 也已刪除（2026-12-19）。
3. **統一會員**：以手機號碼（或 LINE 登入）為唯一會員身分，線上與門市消費都累積同一個點數錢包。
4. **單一庫存**：線上與門市共用同一份庫存資料，依「倉庫 / 門市冷凍櫃」分別記錄，避免超賣。

---

## 2. 技術堆疊（小組討論結論）

| 層級 | 選擇 | 理由 |
| :--- | :--- | :--- |
| 框架 | Next.js（App Router，預設 React Server Components） | SEO 友善的商品頁；前後端同一個專案；部署容易 |
| 語言 | TypeScript（Strict，嚴禁 `any`） | 訂單、金額等資料結構需要嚴格型別 |
| UI | Tailwind CSS，基礎元件自行維護在 `components/ui/` | 寫法參考 shadcn/ui（variant 加 `cn()`），沒有用 shadcn CLI 產生，也沒有 `components.json` |
| 資料庫 / 驗證 / 檔案 | Supabase（PostgreSQL、Auth、Storage） | 電商的訂單、庫存屬關聯式資料，需要交易（transaction）防止超賣；Row Level Security 控制權限 |
| 付款 | 銀行轉帳，門市在後台確認入帳 | spec 11.6：本階段不實作線上金流 |
| 取貨 | 會館門市自取 | 調理包需全程 -18°C 冷凍，門市冷凍櫃保留 |
| 登入 | Supabase Auth：手機 OTP + LINE Login | 喜宴賓客多半使用 LINE，降低註冊門檻 |
| 測試 | Vitest（單元）、Playwright（E2E） | 與 Next.js 整合良好 |
| 部署 | Vercel | 與 Next.js 原生整合、預覽環境自動建立 |

> 曾考慮 Firebase（Firestore），但 NoSQL 不易處理「扣庫存 + 建立訂單」的一致性與報表查詢，因此選 Supabase。

---

## 3. 目錄結構

根目錄只放 Next.js 與工具規定的設定檔（`package.json`、`tsconfig.json`、`next.config.ts`、`eslint.config.mjs`、`vitest.config.mts`、`playwright.config.ts`、`postcss.config.mjs`、`vercel.json`、`.env.example`）與 `README.md`；其他內容依下表分類。

```
├── .github/
│   ├── copilot-instructions.md    # 專案憲法（10 行內）
│   ├── CODEOWNERS                 # 目錄負責人（與 docs/TEAM.md 一致）
│   ├── workflows/ci.yml           # CI：lint、型別、單元、build、E2E、pgTAP
│   ├── skills/<name>/SKILL.md     # Agent Skills：所有 agent 共用的 SOP
│   └── agents/<name>.agent.md     # 自訂 Agent：專屬角色（如 product-copywriter）
├── docs/
│   ├── ARCHITECTURE.md            # 本檔：架構、目錄、資料模型、領域規則
│   ├── PRD.md                     # 產品需求文件
│   ├── TEAM.md                    # 分工與目錄對應
│   ├── test-traceability.md       # 測試與驗收條件對照
│   ├── refactor-report.md         # 重構報告
│   └── mcp.md 等                  # MCP、客服、政策、營養與文案的說明和來源
├── data/
│   └── products.json              # 商品資料草稿（由 dish-to-product skill 維護，不是程式碼）
│
├── app/                           # 路由（頁面、Server Actions、Route Handlers）
│   ├── (shop)/                    # 前台：首頁、商品、購物車、結帳、轉帳資訊、登入、預購、禮盒、專欄、政策頁
│   ├── (account)/                 # 會員中心：訂單、點數、票夾、收藏、通知、取貨 QR code
│   ├── store/                     # 門市自取核銷、退貨、退款、兌換券（限門市人員）
│   ├── admin/                     # 後台：商品、庫存、訂單與確認入帳、行銷活動、數據分析、員工（限管理者；報表檢視只能看數據分析）
│   ├── api/
│   │   ├── cron/                  # expire-orders（每 5 分鐘）、daily（每日）
│   │   ├── analytics/、mcp/       # 唯讀的統計 API 與 MCP（要帶 token）
│   │   ├── chat/                  # 小約客服
│   │   └── trace/                 # 產銷履歷證明檔
│   ├── actions/                   # Server Actions（依領域分檔，例如 orders、cart、store、admin、auth）
│   ├── layout.tsx
│   └── globals.css                # Tailwind 與 CSS 變數（Design Tokens）
├── components/                    # 純展示元件，不直接存取資料
│   ├── ui/                        # 基礎元件（button、card、badge、field、notice）
│   ├── common/                    # 跨頁共用（頁首、底部分頁列、QR code、空狀態）
│   └── features/<feature>/        # 依功能分類（account、admin、analytics、catalog、checkout、store 等）
├── lib/                           # 商業邏輯與資料存取，依領域分資料夾
│   ├── data/                      # 資料存取層：getRepo() 依環境切換實作
│   │   ├── index.ts               #   getRepo()
│   │   ├── repo.ts                #   Repo 介面（兩種實作的共同合約）
│   │   ├── memory.ts、seed.ts     #   展示模式：記憶體實作與示範資料
│   │   └── supabase/              #   正式模式
│   │       ├── repo.ts            #     Supabase 版 Repo（寫入都呼叫 DB function）
│   │       ├── server.ts          #     伺服器端 client（cookie session / service role）
│   │       └── client.ts          #     瀏覽器端 client（anon key）
│   ├── orders/
│   │   ├── pricing.ts             #   金額、點數規則（與 SQL 同步）
│   │   └── status.ts              #   訂單狀態文字、顏色、時間軸
│   ├── auth/                      # 登入 session 與角色檢查
│   ├── cart/                      # 購物車 cookie
│   ├── products/                  # 食品標示檢查、搜尋與篩選、商品卡
│   ├── analytics/、mcp/           # 報表、指標、營運模擬與 MCP 工具
│   ├── chat/                      # 小約客服的規則與回答
│   ├── <其他領域>/                # coupons、promotions、preorders、returns、staff 等，各自放規則
│   ├── env.ts                     # 環境變數與展示模式判斷
│   └── utils.ts                   # cn()、formatTWD() 等共用函式
├── types/                         # 資料模型（domain.ts）與跨領域合約（contracts.ts）
│
├── supabase/
│   ├── migrations/                # 資料表、RLS、DB functions 的 SQL migration
│   ├── seed.sql                   # 測試資料
│   └── tests/database/            # pgTAP（RLS、防超賣、確認入帳冪等）
└── tests/
    ├── unit/                      # Vitest
    └── e2e/                       # Playwright（375px 手機）
```

> `supabase/`（根目錄）是資料庫本身（SQL）；`lib/data/supabase/` 是網站連線到資料庫的程式。兩者用途不同。

### 資料存取層
所有頁面與 Server Action 透過 `lib/data` 的 `getRepo()` 存取資料。有 Supabase 金鑰時使用 `lib/data/supabase/repo.ts`（每個寫入都呼叫上表的 DB function）；沒有時使用 `lib/data/memory.ts` 展示模式，以相同規則在記憶體中模擬，讓沒有 Docker 的組員也能 `npm run dev` 展示。金額規則集中在 `lib/orders/pricing.ts`，與 SQL 同步修改。

### 架構原則
1. **元件純展示**：`components/` 只負責畫面，不直接查詢 Supabase；資料透過 props 或 `lib/` 的函式取得。
2. **Server / Client 邊界**：預設 Server Components；只有需要互動（購物車、表單）才加 `'use client'`。
3. **金鑰隔離**：`SUPABASE_SERVICE_ROLE_KEY` 只能在 Server Actions 與 Route Handlers 使用，嚴禁出現在 Client Components 或 `NEXT_PUBLIC_*` 變數。
4. **伺服器專用模組加上 `server-only` 防護**：`lib/data/supabase/server.ts` 等只能在伺服器執行的檔案，第一行必須是 `import 'server-only';`。若被 Client Component 引入，build 時會直接報錯，避免金鑰或伺服器邏輯被打包進瀏覽器。

### 為什麼預設使用 Server Components
App Router 的元件預設就是 Server Component；本專案規定**只在需要互動時才加 `'use client'`**，原因如下：

| 理由 | 說明 |
| :--- | :--- |
| 手機載入速度 | 顧客多半用手機行動網路進站，Server Component 不把元件程式碼送到瀏覽器，JS 體積小、首屏快 |
| 安全 | 資料查詢與金鑰留在伺服器，呼應「價格以伺服器為準」與金鑰隔離原則 |
| SEO | 商品名稱、價格、成分直接輸出在 HTML，搜尋引擎可完整索引 |
| 程式簡潔 | 可直接 `await` 查詢資料庫，不需額外寫 API、`useEffect` 與 loading 狀態 |

**需要 `'use client'` 的情況**：使用 React Hooks（`useState`、`useEffect`）、瀏覽器事件（`onClick`、`onChange`）或瀏覽器 API（`localStorage`、相機）。本專案中主要是購物車、加入購物車按鈕、結帳表單、門市 QR 核銷掃描器。

**拆分方式**：頁面本身維持 Server Component 負責取資料，把需要互動的部分拆成小的 Client Component，以 props 傳入資料：

```tsx
// app/(shop)/products/[slug]/page.tsx — Server Component（預設）
export default async function ProductPage({ params }: { params: { slug: string } }) {
  const product = await getProductBySlug(params.slug); // 在伺服器查詢
  return (
    <>
      <ProductInfo product={product} />            {/* 純展示，留在伺服器 */}
      <AddToCartButton productId={product.id} />   {/* 需要互動，檔案內宣告 'use client' */}
    </>
  );
}
```

---

## 4. 資料模型（主要資料表）

| 資料表 | 主要欄位 | 說明 |
| :--- | :--- | :--- |
| `products` | `id`、`slug`、`name`、`price`（int）、`servings`、`ingredients`、`allergens`、`nutrition`、`storage_note`、`is_active` | 商品與食品標示資訊 |
| `inventory_lots` | `product_id`、`location_id`、`lot_no`、`expires_on`、`qty` | 依批號與效期管理庫存，出貨採先到期先出（FEFO） |
| `locations` | `id`、`type`（`warehouse` / `store`）、`name` | 中央倉庫與各會館門市冷凍櫃 |
| `members` | `id`（= auth user）、`phone`、`line_user_id`、`points` | 統一會員 |
| `orders` | `id`、`member_id`、`status`、`subtotal`、`points_used`、`total`（= `subtotal − points_used`）、`request_key`（同一會員不可重複） | 金額皆為整數新台幣；全部門市自取、轉帳付款 |
| `order_items` | `order_id`、`product_id`、`qty`、`unit_price` | 下單當下的價格快照 |
| `point_ledger` | `member_id`、`order_id`、`delta`、`reason`、`kind`、`expires_at`、`remaining`、`source_expires_at` | 點數異動紀錄（不可直接改 `members.points`）。入點（`earn`／`refund`／`adjust`）各自有到期日與剩餘點數；扣點（`redeem`／`expire`／`clawback`）依到期日先到期先用。`members.points` 永遠等於未到期入點的 `remaining` 加總 |
| `stock_reservations` | `order_id`、`lot_id`、`qty` | 訂單保留的批號數量；下單時建立、確認入帳後仍保留、取貨核銷時轉扣除、逾時刪除；預購訂單在核銷（或逾期處理）時才建立 |
| `order_lot_allocations` | `order_id`、`product_id`、`lot_id`、`qty` | 取貨時實際交出的批號（退貨、召回追溯用） |
| `payments` | `reference_no`（PK，= 訂單編號）、`order_id`、`method`（`transfer`）、`amount`、`confirmed_by`、`confirmed_at` | 確認入帳紀錄；一筆訂單只會確認一次 |
| `notifications` | `member_id`、`kind`（`ready_for_pickup`／`pickup_reminder`／`pickup_overdue`）、`order_id`、`read_at` | 站內通知；取貨提醒與逾期通知每筆訂單只發一次，即為發送紀錄 |
| `stock_adjustments` | `lot_id`、`delta`、`reason`、`actor_id` | 管理者手動調整庫存、退貨回補的紀錄（原因必填） |
| `order_returns` | `order_id`、`request_key`（唯一）、`reason`、`handled_by`、`points_refunded`、`points_clawed_back` | 退貨紀錄；同一個 `request_key` 只處理一次，寫入後不可修改或刪除 |
| `order_return_items` | `return_id`、`product_id`、`lot_id`、`qty`、`condition`、`disposition`（`restock`／`quarantine`） | 每項退貨商品的檢查結果與處理方式（不可修改） |
| `stock_disposals` | `source`（`return`／`overdue`）、`order_id`、`product_id`、`lot_id`、`qty`、`reason`、`actor_id` | 食安檢驗／報廢池；進來的商品不回補庫存（不可修改） |

補充欄位：`products.storage_type`（`frozen` 冷凍品／`ambient` 常溫禮盒／`goods` 實體小物，決定退貨能否回補）、`members.role`（`customer` / `staff` / `admin`）、`orders.number`（同時作為轉帳備註）、`orders.payment_method`（`transfer`）、`orders.points_used`、`orders.pickup_location_id`、`orders.pickup_token`、`orders.picked_up_at`、`orders.expires_at`、`orders.pickup_due_at`（取貨期限）。

### DB functions（最新版見 `supabase/migrations/20261219010000_pickup_transfer_only.sql`）
| Function | 呼叫者 | 用途 |
| :--- | :--- | :--- |
| `place_order_once` | 會員（Server Action `createOrder`） | 結帳的入口：同一個 request key 只成立一筆訂單，重複送達時回傳原本那筆；沒有成立的請求不記 key，可以修正後再送。內部呼叫 `place_order` |
| `place_order` | 由 `place_order_once` 呼叫 | 重算金額與點數、依 FEFO 保留門市庫存 24 小時、建立 `pending_payment` 訂單 |
| `confirm_payment` | 門市人員或管理者（後台「確認入帳」） | 冪等；核對金額、狀態改為 `ready_for_pickup`、產生取貨碼、累點、通知；庫存維持保留，不扣實體庫存 |
| `release_expired` | service role（Vercel Cron） | 取消逾時訂單、釋放保留、退回折抵點數 |
| `redeem_pickup` | 門市人員 | 查詢或核銷取貨碼；核銷時在同一個交易內把保留轉成實際扣庫存並記錄批號；已取貨回報時間，不重複扣庫存；預購訂單庫存不足時回 `no_stock` 與缺少的商品，不核銷 |
| `cancel_order` | 會員本人 | 取消自己待轉帳的訂單；釋放保留、退回折抵點數，冪等 |
| `expire_points` | service role（每日 Cron `/api/cron/daily`） | 讓超過 12 個月的入點到期，冪等 |
| `register_return` | 門市人員 | 依商品類型登錄退貨：冷凍品只能轉入報廢池，常溫禮盒未拆封、實體小物完好才可回補；依退貨比例退回折抵點數、扣回累積點數；同一個 request key 只處理一次 |
| `process_pickup_deadlines` | service role（每日 Cron `/api/cron/daily`） | 期限前 24 小時發取貨提醒；逾期訂單改為 `overdue`、取貨碼失效，冷凍品扣庫存進報廢池，常溫禮盒與小物釋放回可售庫存並建立退款紀錄、調整點數；冪等 |
| `mark_refund_paid` | 門市人員 | 退款匯出後標記已退款，記錄處理人；冪等 |
| `remind_expiring_points` | service role（每日 Cron `/api/cron/daily`） | 30 天內到期的入點各提醒一次 |
| `adjust_stock` | 管理者 | 調整庫存（留紀錄） |
| `product_availability` | 所有人 | 各商品各地點可售數量（不揭露批號） |

點數規則（暫定，待會館確認，#8）：實付每 NT$100 得 1 點（無條件捨去），1 點折 NT$1；折抵上限為小計 20%，不超過餘額；入點自取得起 12 個月到期，扣點先用先到期的；訂單取消或退貨退回的點數沿用原本最晚到期日，但至少保留 30 天。規則同時寫在 `lib/orders/pricing.ts`、`lib/points/rules.ts` 與 SQL，要一起改。

會員等級（21.1，暫定門檻待會館確認）：近 12 個月取貨完成（含之後退貨）的訂單實付金額，扣掉退貨退款，滿 NT$3,000 為銀卡（點數 1.5 倍）、滿 NT$8,000 為金卡（2 倍），其餘一般會員（1 倍）。等級存在 `member_tiers`（會員只能讀自己的，不能改；`members` 會員可自行更新，所以不放那裡），只有等級真的改變才寫 `member_tier_changes`。`_refresh_member_tier` 每次都從訂單與退款重算，所以取貨（`orders` 狀態改成 `picked_up` 的觸發器）、退貨退款（`order_refunds` 新增或金額改變的觸發器）與每日排程 `refresh_member_tiers` 重跑結果一致。點數在確認入帳時（`_fulfill_paid_order`）依當下等級發放，`point_ledger.multiplier_pct` 記倍率；退貨與逾期扣回改用該訂單實際發放的點數 `_order_points_earned`，不再用實付金額重算。門市 `pos_sale` 目前前端未使用，仍按基本倍率。規則同時寫在 `lib/members/tiers.ts` 與 SQL，要一起改。

生日禮（US-04.5，暫定 100 點待會館確認）：會員在會員中心填月、日（`set_my_birthday`，之後只能再改一次，不存在的日期被拒），存在 `member_birthdays`（會員只能讀自己的，不能直接改）。`birthday_gifts` 以 `(member_id, gift_year)` 唯一，保證每人每年（台北時間）只發一次；`_grant_birthday_gift` 在生日月份新增一列、以 `point_ledger.kind = 'birthday'` 入點（一般 12 個月到期）並建立 `birthday_gift` 通知。每日排程 `grant_birthday_gifts`（只給 service role）發當月壽星，所以多數人在 1 日拿到；在生日月才填的人儲存時當下補發；改生日不會讓同一年再拿一次。規則同時寫在 `lib/members/birthday.ts` 與 SQL。

推薦碼（21.14，暫定雙方各 50 點待會館確認）：每位會員一組 `R`＋6 碼（排除 0/O/1/I），第一次看時由 `_referral_code_for` 產生並存在 `referral_codes`（會員只能讀自己的）。新會員在第一次下單前用 `apply_referral_code` 輸入朋友的碼（不分大小寫、忽略空白），自己的碼、查無、已輸入過、已下過單都會被拒並回傳原因；`referrals` 以被推薦人為主鍵，所以每人只會觸發一次，只能透過函式寫入，雙方與管理員可讀。被推薦人第一張訂單變成 `picked_up` 時觸發 `_reward_referral`：狀態 `pending → rewarded`、記下訂單，雙方各以 `point_ledger.kind = 'referral'` 入 50 點並建立 `referral_reward` 通知；取消的訂單不會取貨，所以不發點。送點的那張訂單登錄退貨時 `_void_referral` 把推薦改成 `void`，雙方各扣回 50 點（不超過餘額），之後不再發放。規則同時寫在 `lib/members/referral.ts` 與 SQL。

LINE 登入（1.5）：登入頁的「使用 LINE 登入」連到 `/auth/line`，用 httpOnly cookie 記下 state、nonce 與登入後要去的站內路徑，再導向 LINE 授權頁（`LINE_CHANNEL_ID`、`LINE_CHANNEL_SECRET`，Callback `<網站>/auth/line/callback`；未設定時正式模式不顯示按鈕，展示模式改用 `/auth/line/demo` 模擬授權頁）。`/auth/line/callback` 比對 state、用 code 換 ID token 並交給 LINE 驗證（含 nonce）取得 LINE user ID：已綁定的會員直接登入並導回原頁（Supabase 模式由 service role 為手機會員設一個不寄信的佔位信箱、產生一次性 magic link token，伺服器端換成 session）；還沒綁定的把 LINE user ID 以 HMAC 簽章存在 10 分鐘的 cookie，請顧客驗證手機，驗證成功後由 service role 呼叫 `bind_member_line` 綁到那位會員（已是會員就沿用原帳號、點數與訂單）；取消或失敗則回登入頁顯示原因、不建立登入狀態。`members.line_user_id` 唯一，會員只能改 `display_name`，所以不能自行綁定；已綁定別人的 LINE、或會員已綁另一個 LINE 都會被拒。綁定後 4.1 通知就會走 LINE。規則在 `lib/auth/line-rules.ts`、`lib/auth/line.ts` 與 SQL。

操作紀錄（補充 US-14.1）：`admin_audit_log` 由資料庫自己寫——`payments` 新增（確認入帳）、`orders` 變成 `picked_up`（核銷）、`order_refunds` 填上 `refunded_at`（退款）、`products.price` 改變（改價）、`inventory_lots` 新增（新增批號）、`stock_adjustments` 新增（調整庫存）、`members.role` 改變（權限變更）各有一個 trigger，透過 `_audit` 記下操作員工（`auth.uid()` 或該列的 `confirmed_by`／`refunded_by`／`actor_id`）、對象、金額或前後值；沒有登入員工的排程與 seed 不記。紀錄與覆核（`admin_audit_reviews`）都有 trigger 擋掉 update、delete、truncate，連資料庫擁有者也改不了；只有管理者讀得到。退款超過 NT$2,000 時 `needs_review`，在今日總覽「退款需第二人覆核」出現，直到另一位管理者用 `review_audit_entry` 覆核（付款的人不能覆核自己的）。後台頁 `/admin/audit` 依台北日期分組、可依動作、員工、日期篩選。規則在 `lib/audit/rules.ts`、`memory.ts` 與 SQL。

員工與權限（補充 US-14.4）：角色多了 `viewer`（報表檢視），`members.disabled_at` 記停用。`current_role_name()` 對停用帳號回 null，所以 `is_staff()`／`is_admin()` 與所有 RLS 在對方下一次請求就失效；`getSession()` 也把停用帳號當成未登入，手機驗證與 LINE 登入都會拒絕，Supabase 模式另外用 service role 對該 Auth 使用者設 ban。後台 `/admin/staff` 用 `admin_add_staff`、`admin_set_staff_role`、`admin_set_staff_disabled`（只給管理者；不能停用自己、不能降級或停用最後一位管理者，以 advisory lock 排隊）；新手機由 service role 先建 Auth 使用者。角色與停用變更都由 trigger 寫進操作紀錄。報表檢視可進後台 layout，但 `middleware.ts` 把路徑帶給 layout，只放行 `/admin/analytics` 底下；報表資料由伺服器以 service role 讀取（他在資料庫沒有讀取全部訂單的權限）。規則在 `lib/staff/rules.ts`、`memory.ts` 與 SQL。

後台通知（補充 US-14.3）：通知清單不另存，每次由 `lib/inbox/build.ts` 從當下待處理的事組出來（待確認轉帳、低庫存／無庫存、7 天內到期或已過期批號、客服轉真人未跟進、14 天內未隱藏的新評價），每則有穩定的 key（例如 `transfer:<訂單>`、`low:<商品>:<等級>`，等級改變就是新的一則）。只把「誰讀過哪個 key」存在 `admin_inbox_reads`（RLS：只能讀寫自己的、要是員工），所以一個人讀了不會影響別人。後台頁首的「通知」顯示未讀數（0 不顯示、超過 99 顯示 99+），`/admin/inbox` 點一則會標已讀並導到處理頁，也可全部標為已讀。

後台導覽（補充 US-14.2）：流程與步驟寫在 `lib/tour/flows.ts`（每步有頁面路徑、要亮的 CSS 選擇器、標題與說明），共六條：顧客下單到結帳、轉帳對帳到取貨、門市核銷、商品上架與食品標示、庫存與效期警示、報表與模擬。後台頁首的「導覽」（`TourLauncher`）選流程；`TourRunner` 放在根 layout，所以導覽可以跨前台、門市與後台頁面，它把狀態存在 localStorage（`bmo-admin-tour`），跳出或關閉分頁後可以繼續或重新開始。元素找不到（約 1.5 秒）就改成置中說明。說明框位置由 `placeCard` 計算：手機貼底、電腦放在元素下方（放不下就上方），都限制在畫面內。不用資料庫。

菜單商品卡（US-12.6）：卡片要顯示什麼寫在 `lib/products/card.ts`（拆標語與菜名、角標優先序 已售完 → 只剩 N 份 → 年菜預購 → 熱銷、停用原因、熱銷計算）。「熱銷」是近 30 天已付款（不含退款、退貨）份數前 3 名，由 `lib/recommend/hot.ts` 在伺服器用 service role 算、快取一小時，只把商品 id 傳給前台，失敗就不顯示角標。照片放在固定 4:3 框內，沒照片或載入失敗都換成品牌磚紅底加菜名（`ProductVisual`）。

取貨期限（對照業界與消保法調整，見 `docs/policy-research.md`）：確認入帳後到第 5 天（台北時間）結束前取貨，期限前一天提醒。逾期時冷凍品報廢、不退款（消保法第 19 條合理例外，結帳頁與商品頁事先告知）；常溫禮盒與小物回到可售庫存，依實付比例建立退款紀錄，並依比例退回折抵點數、扣回累積點數。規則同時寫在 `lib/orders/pickup-deadline.ts`、`lib/refunds/rules.ts` 與 SQL，要一起改。

退款（消保法第 19 條之 2）：每筆退貨、每筆逾期的常溫品都會在 `order_refunds` 建立 15 天後到期的退款紀錄，金額＝實付金額 ×（退回商品金額 ÷ 小計），累計計算、無條件捨去，全退時剛好等於實付。退款由門市人工轉帳，在「待退款」頁按「已退款」（`mark_refund_paid`）。會員可在訂單頁看到自己的退款進度。

電子發票（11.10）：結帳選會員載具（預設）、手機條碼、自然人憑證、公司統編或捐贈碼，只保存所選類型的欄位；格式與統編檢查碼在 `lib/orders/invoice.ts` 與 SQL `_order_invoice`、`invoice_shape` 同時檢查。`place_order` 改為 `(p_lines, p_use_points, p_options)`，發票、取貨時段、優惠券都放在 `p_options`。

取貨時段（31.7）：`pickup_slots` 每家門市每天 11–14、14–17、17–20 三個時段、各 20 名，往後開 14 天（每日排程呼叫 `ensure_pickup_slots`，可重跑）。下單時 `p_options.slot_id` 在同一交易鎖定時段並加一；額滿回 `SLOT_FULL`。會員可在取貨期限前用 `reschedule_pickup` 改到有名額的時段，兩個時段依 id 順序鎖定後轉移；取消與 24 小時逾期由 `_release_slot` 回補一次。確認入帳時取貨期限取「5 天規則」與「所選時段當天結束」較晚者。取貨碼跟訂單走，改時段不換碼，所以永遠只有一張有效憑證。規則在 `lib/orders/pickup-slots.ts` 與 SQL 兩邊同步。

年節預購（US-12.1）：`preorder_campaigns` 設開放／截止時間、早鳥截止、可取貨日期範圍（必須在截止日之後），`preorder_items` 設每項商品的早鳥價與限量份數，`sold` 記已訂份數。預購份數獨立計算，下單時不保留門市現貨批號；到貨後管理者先在 `/admin/inventory` 登記到批號，取貨核銷時 `_hold_preorder_stock` 依先到期先出扣庫存並寫入 `order_lot_allocations`，召回才查得到；庫存不足就不核銷並顯示缺少的商品。取貨日前 3 天起（暫定，待會館確認），已付款預購的需求量由 `_preorders_due` 從可售數量扣除，避免被一般訂單買走。逾期未取時冷凍品同樣連同批號報廢。`place_preorder` 在交易內鎖住檔期的份數列（固定順序，避免死結），檢查檔期開放、取貨日在範圍內且晚於今天、份數未滿，早鳥期間取早鳥價與原價較低者（建立檔期時早鳥價必須低於原價），建立待轉帳訂單並記錄 `orders.preorder_campaign_id`、`preorder_pickup_on`。確認入帳後取貨期限從取貨日起算（`_fulfill_paid_order` 取較晚者）。取消或 24 小時未轉帳由觸發器 `_release_preorder_quota` 退回份數一次。暫定政策（待會館確認）：預購訂單不適用優惠券、滿額活動與點數折抵。前台 `/preorder`、`/preorder/[id]`，商品卡與商品頁標示「預購中」、截止倒數與剩餘份數；後台 `/admin/preorders` 建立、暫停檔期。規則在 `lib/preorders/rules.ts` 與 SQL 同步。

組合套餐與加購（US-12.2）：組合就是一筆商品（分類「組合」），由 `bundle_items` 列出組成商品與數量，沒有自己的批號。組合的可售量是各組成商品 floor(可售量 ÷ 數量) 的最小值（`product_availability` 與 `_free_at`），任一項不足就顯示售完；下單時保留的是各組成商品的批號，並把組合內容快照存在 `order_items.components`。同一筆訂單裡的單品、組合組成與加購會合併計算需求，不會超賣。結帳加購由 `addon_offers` 設定加購價與每單上限（後台 `/admin/bundles`，`save_addon_offer`），`p_options.addons` 送出；上限內用加購價、超過的份數用原價（同一項加購分成多行送出時，先加總再套上限），差額記在 `orders.addon_discount`，`order_items.addon_qty` 記幾份是加購價。加購要搭配主商品（購物車裡至少一項不是加購品的商品），也不計入滿額活動與優惠券門檻；點數上限為扣掉活動與加購價後小計的 20%。`total = subtotal - promotion_discount - addon_discount - discount - points_used`。退貨仍以商品單價計算，組合退貨轉檢驗池；依比例分攤留給 31.4 後續處理。規則在 `lib/bundles/rules.ts` 與 SQL 同步。

滿額活動（6.3）：`promotions` 三種類型：滿額折（spend_off）、滿件折（qty_off，門檻是件數）、滿額贈（spend_gift，送指定商品）；可限定分類與期間，後台 `/admin/promotions` 用 `save_promotion` 新增、暫停或恢復。下單時 `_best_promotion` 自動挑一個對顧客最划算的有效活動（贈品以售價計；同值時折扣優先，再來是先結束的），不用代碼。贈品只在門市庫存扣掉這筆訂單自己要用的份數（含套餐內容與加購品）後仍足夠時送出：和訂單同一交易鎖住贈品批號、記在 `order_gifts` 並保留庫存，取貨核銷時一起扣，取消時一起釋放；送完就改套下一個活動，並在購物車與結帳頁提示。折抵順序：活動 → 優惠券 → 點數，`total = subtotal - promotion_discount - discount - points_used`，最低為 0；點數上限改為「活動後小計」的 20%。購物車與結帳頁用 `lib/promotions/cart.ts` 預覽並顯示「再買 NT$X／再 N 件可享…」，規則在 `lib/promotions/rules.ts` 與 SQL 同步。退款仍以商品單價計算，未分攤活動折扣（與優惠券相同，之後隨 31.4 一起處理）。

優惠券（21.2、21.15）：`coupons` 存券的內容（固定金額或折扣比例＋上限、門檻、期間、限定分類），`member_coupons` 是會員票夾，每人每券一張。下單時 `p_options.member_coupon_id` 鎖住該列，檢查本人、未使用、期間、門檻、有適用商品後，和訂單同一交易標成已使用；取消與 24 小時逾期由 `_release_coupon` 退回一次，逾期未取不退。`orders.discount` 重新加回，`total = subtotal - discount - points_used`。暫定政策（待會館確認）：券和點數可併用，先折券，點數最多折小計 20% 且不超過折券後金額。後台 `/admin/coupons` 用 `issue_coupon` 發給全部會員或單一手機；一個代碼只對應一張券，再次發放時內容（名稱、折扣、上限、門檻、分類、到期日）相同就補發給還沒有的會員，不同就拒絕並提示換代碼。規則在 `lib/coupons/rules.ts` 與 SQL 同步。

商品評價（21.3、21.8）：`product_reviews` 每筆訂單每個商品一則（`unique (order_id, product_id)`），1～5 星、文字最多 300 字，`author_label` 存遮罩後的名字（「陳**」）。只能透過 `submit_review` 寫入：本人訂單、已取貨（`picked_up`／`returned`）、商品在訂單內；再送一次就是修改，修改不會解除隱藏。RLS：沒隱藏的大家都看得到，隱藏的只有作者和門市人員看得到；平均星等只算沒隱藏的。管理者在 `/admin/reviews` 用 `moderate_review` 隱藏與回覆。規則在 `lib/reviews/rules.ts` 與 SQL 同步。

兌換券（32.1）：`redemption_tickets` 每張券屬於一位會員，號碼 `RD`＋6 位數（取貨碼是 6 位數，同一個掃描欄就分得出來），有開始與到期時間。管理者在 `/admin/tickets` 用 `issue_ticket` 發給全部顧客或單一手機；門市在 `/store/tickets`（或自取核銷的掃描欄）用 `redeem_ticket` 查詢與兌換，`for update` 鎖列，每張只能兌換一次。兌換券不扣庫存。票夾 `/account/wallet` 直接讀訂單（取貨憑證）、`member_coupons`、`redemption_tickets`，不另存一份票券。

收藏（3.2）：`favorites` 主鍵 `(member_id, product_id)`，RLS 只能讀、加、刪自己的列，且只能收藏上架中的商品。商品 RLS 對會員隱藏下架商品，所以「我的收藏」透過 `list_my_favorites()`（security definer、只回自己的列）讀，下架的商品仍列出並標「已下架」。訪客點收藏時把商品 id 放進 10 分鐘的 `pending_favorite` cookie 再導向登入，由 `verifyOtp` 登入成功後存入，頁面載入本身不寫資料。規則在 `lib/favorites/rules.ts`。

貨到通知（US-12.3）：`restock_requests` 主鍵 `(member_id, product_id)`，RLS 只能讀、加、刪自己的列，只能登記上架商品。`notify_restocked()`（只給 service role）找出取貨門市可售量大於 0 的登記，在同一個語句裡刪除登記並新增 `back_in_stock` 通知（`notifications.product_id`），所以重跑或很快又售完都不會重發。`inventory_lots` 數量增加時由觸發器馬上執行，每 5 分鐘的 `expire-orders` 排程也會跑一次，接住訂單取消釋出的庫存。LINE 副本由 `claim_notification_deliveries` 多回傳 `product_slug` 組連結。訪客登記用 10 分鐘的 `pending_restock` cookie，登入成功時存入。

批號召回（US-13.2）：`inventory_lots.recalled_at` 有值的批號不算進 `_inventory_lot_availability`，不再販售或保留。`lot_recall_preview(lot_no)` 與 `recall_lot(lot_no, reason)` 只有管理者能執行（否則 42501），批號比對不分大小寫。已取貨訂單由 `order_lot_allocations` 加上訂單狀態 `picked_up`／`returned` 找出，手機遮成 `0912-***-678`。召回時把未取貨訂單的保留改到同門市其他批號，不夠的留在原批號並計為缺貨；每位會員新增一則 `lot_recall` 通知（`notifications.recall_id`，部分唯一索引保證一人一則），連到最近一筆訂單。`lot_recalls` 一個批號一列（`lot_key` 唯一），用 advisory lock 防止同時召回，觸發器禁止修改與刪除；召回前依序鎖住未取貨訂單、要通知的會員、相關商品的所有批號（各依 id），和下單、取貨的鎖定順序一致，不會互相死結；只有管理者能讀。後台頁 `/admin/recalls`。

通知與 LINE（4.1）：站內通知 `notifications` 仍是唯一來源（每個事件一則，靠既有唯一索引）。觸發器替每則通知排一筆 `notification_deliveries`：會員沒連結 LINE 就記「未發送」與原因。每 5 分鐘的排程用 `claim_notification_deliveries`（skip locked、每次算一次嘗試、租約 10 分鐘）取出、`lib/notifications/line.ts` 呼叫 LINE Messaging API、再用 `record_notification_delivery` 回報；失敗在 5／30／120 分鐘後重試，第 4 次失敗停下，後台 `/admin/notifications` 可按重試。沒設 `LINE_CHANNEL_ACCESS_TOKEN` 時一律記為未發送，不會堆積重試。會員在 `/account/notifications` 看全部通知。

產銷履歷（12.10，供 31.3 查詢）：`trace_records` 每個「商品＋批號」一份，批號必須存在於 `inventory_lots`。證明檔（PDF／JPG／PNG、5 MB，暫定）放私有 bucket `trace-docs`：伺服器先上傳，`save_trace_record` 拒絕就把檔案刪掉，換檔時刪舊檔。只有已發布的紀錄對外可見（RLS），證明檔由 `/api/trace/[id]/document` 產生 10 分鐘簽名連結。包裝 QR 指向 `/trace/<商品>/<批號>`，後台 `/admin/trace` 上傳並顯示 QR。Server Action 上限調到 6 MB（next.config.ts）。

新人禮盒（US-07）：禮盒就是既有的常溫商品（`storage_type = 'ambient'`），另在 `gift_box_settings` 設最低訂購量與備貨天數，不在 products 加旗標。`/gifts` 列禮盒、`/gifts/[slug]` 填數量、交貨日期（門市自取，PR #50 後沒有宅配）與聯絡資料，`submit_gift_request` 檢查標示完整、整數數量介於最低量與全館可供應量、日期在備貨期後 120 天內、聯絡資料，並以 `request_key` 防重複送出。需求不付款，後台 `/admin/gifts` 由門市確認承接後再請對方轉帳。規則在 `lib/gifts/rules.ts` 與 SQL 同步。

庫存與效期警示（30.3）：每項商品在 `product_stock_settings` 設門市安全庫存（預設 3，0 表示不提醒）。門市可售量低於安全庫存為「低庫存」、0 為「已售完」；有剩量的批號 30 天內到期列為 d30、7 天內為 d7，到期日（台北）隔天起為「已過期」。`_inventory_lot_availability` 一律排除過期批號，所以下單、可售量與禮盒供應量都不會算到過期品。已召回的批號（US-13.2）同樣不算進警示的可售量，也不列為快到期；過了到期日才以「已過期」列出，提醒報廢。後台 `/admin/alerts` 用 `stock_alert_snapshot` 依急迫度列出並設定安全庫存；每日排程 `raise_stock_alerts` 把新警示寫進 `stock_alerts`（kind＋商品＋批號＋級別唯一），重跑不重複。規則在 `lib/inventory/alerts.ts` 與 SQL 同步；數據分析的今日總覽讀 `repo.listStockAlerts()`，不另算一套。

點數到期提醒：每日排程 `remind_expiring_points` 對 30 天內到期、還有餘額的入點各發一次通知。

轉帳期限：下單後保留 24 小時，逾時由 `release_expired` 取消。所有訂單都保留 `st-hall` 門市冷凍櫃的庫存。

### 訂單狀態流程
```
pending_payment →（確認入帳）→ ready_for_pickup → picked_up
pending_payment → cancelled（逾時未轉帳或會員自行取消，釋放保留庫存、退回點數）
ready_for_pickup → overdue（超過取貨期限，每日排程處理）
picked_up → returned（全部商品都已退貨；部分退貨時維持 picked_up）
ready_for_pickup → refunded
```

---

## 5. 領域鐵律（Domain Rules）
1. **金額一律整數**：新台幣沒有小數，所有金額以 `integer` 儲存與計算，嚴禁浮點數；顯示時用 `formatTWD()`。
2. **庫存只能透過 DB function 異動**：下單時呼叫 `place_order_once()`（保留），確認入帳呼叫 `confirm_payment()`（仍保留），取貨核銷呼叫 `redeem_pickup()`（扣除），逾時呼叫 `release_expired()`（釋放）；全部在 Postgres transaction 內以 `SELECT … FOR UPDATE` 鎖列執行，防止超賣。下單與取貨會一次鎖多個批號，一律依 `inventory_lots.id` 順序（`order by id for update`），否則購物車順序相反的兩筆訂單會互相等待，被資料庫中止（40P01）。
3. **價格以伺服器為準**：結帳時由伺服器重新計算金額，絕不採信前端傳來的價格。
4. **入帳以門市確認為準**：只有門市人員或管理者能呼叫 `confirm_payment()`，金額必須等於應付金額，且需冪等（重複確認只處理一次）。
5. **只提供門市自取**：調理包一律在會館門市冷凍櫃取貨，不提供宅配或常溫超商取貨。
6. **食品標示必填**：商品上架前必須填寫成分、過敏原、營養標示、保存方式與有效期限（依《食品安全衛生管理法》）。
7. **個資保護**：會員手機只有本人與管理者可讀取（RLS），日誌不得記錄完整個資。

---

## 6. UI 與設計系統規範
- 顏色、間距、圓角使用 `globals.css` 的 CSS 變數（`bg-background`、`text-foreground`、`border-border`）；品牌主色為喜氣紅與金色，定義在 `--primary` 與 `--accent`。
- 條件式 class 一律使用 `@/lib/utils` 的 `cn()`。
- 需要新元件時，先看 `components/ui/` 有沒有可用的，沒有再依同樣寫法新增。
- **手機優先**：顧客多半用手機下單與出示取貨 QR，所有前台頁面以 375px 寬度設計，再往上擴充。

---

## 7. 測試與驗收標準
所有 Pull Request 合併前必須通過：
1. **Lint / 型別**：`npm run lint`、`npx tsc --noEmit`
2. **單元測試（Vitest）**：`npm run test:unit`，範圍為 `lib/` 中的金額計算、點數規則、展示模式的下單與確認入帳。
3. **E2E 測試（Playwright）**：`npx playwright test`，至少涵蓋：
   - 線上購買：瀏覽 → 加入購物車 → 結帳 → 轉帳資訊 → 後台確認入帳 → 取貨 QR
   - 門市自取：確認入帳 → 門市人員核銷 → 狀態變為 `picked_up`，重複核銷被拒
4. **RLS 測試**：未登入或非本人無法讀取他人訂單與會員資料。

---

## 8. 在地化與繁體中文（台灣）用語規範
所有使用者看得到的文字一律使用**繁體中文（台灣慣用詞）**。

| 必須使用 | 禁止使用 |
| :--- | :--- |
| 使用者 / 會員 | 用戶 |
| 登入 / 登出 | 登錄 / 退出 |
| 購物車 | 購物籃 |
| 結帳 | 結算 |
| 宅配 | 快遞 |
| 訂單 | 訂單號（單獨使用時寫「訂單編號」） |
| 設定 | 設置 |
| 預設 | 默認 |
| 資訊 | 信息 |
| 建立 | 創建 |
| 優惠券 | 優惠卷 |
| 調理包 | 料理包、預製菜 |

> 寫給 Agent 的工程規則（instructions、skills）維持英文；寫給人看的文件與 UI 文字使用繁體中文。
