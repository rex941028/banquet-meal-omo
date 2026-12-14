# 系統架構與工程規範 (ARCHITECTURE.md)

## 1. 專案簡介
**喜宴好味 OMO 電商**：把婚宴會館宴席上最受歡迎的菜色製成冷凍調理包，透過「線上商店 + 會館現場」雙通路銷售，並以 OMO（Online-Merge-Offline）整合會員、庫存、自取時段、票夾憑證與批號產銷履歷。

### OMO 核心情境
1. **線下導線上**：喜宴桌卡專屬 QR code（`/e/[eventId]`）帶入宴席優惠與來源追蹤（`channel = 'qr'`、`event_id`），並排除 Next.js 背景 prefetch 汙染。
2. **線上導線下（24 小時轉帳與票夾核銷）**：顧客線上選擇冷凍宅配或會館門市自取時段送出銀行轉帳訂單，保留庫存 24 小時；門市人員確認入帳後發放唯一取貨憑證至「我的票夾」，到店掃碼完成 `−18°C` 溫控與生產批號綁定後於同一交易扣除實體庫存。
3. **統一會員與評價**：以手機 OTP（`auth.users` + `members`）為唯一身分，線上與門市共用點數錢包；完成購買／取貨的會員可於訂單明細提交實名遮罩口碑評價（`product_reviews`）。
4. **單一庫存與包裝溯源**：中央冷凍倉（`wh-main`）供應宅配，門市冷凍櫃（`st-hall`）供應自取與 POS；批號記錄產地、供應商與驗收日期，提供公開 `/trace/[lotNo]` 包裝 QR 查詢而不外洩內部庫存數。

---

## 2. 技術堆疊

| 層級 | 選擇 | 理由 |
| :--- | :--- | :--- |
| 框架 | Next.js 15（App Router，React Server Components） | SEO 友善的商品與溯源頁、前後端同專案、Server Actions |
| 語言 | TypeScript（Strict，嚴禁 `any`） | 訂單、金額、庫存與狀態機需嚴格型別 |
| UI | Tailwind CSS + UI Primitives（`components/ui/`） | 375px 手機優先排版快速、一致的 Design Tokens |
| 資料庫 / Auth / Storage | Supabase（PostgreSQL、Auth Phone OTP、Storage） | 交易（Transaction）＋列鎖（`FOR UPDATE`）防超賣，RLS 嚴格隔離個資與內部庫存 |
| 付款流程 | 銀行轉帳（24 小時保留＋門市雙向核決） | 貼合會館收款實務；保留 `lib/payments/ecpay/` 作為歷史／模擬相容測試模組 |
| 物流與溫控 | −18°C 冷凍宅配、會館門市分時段自取 | 調理包需全程冷凍，拒絕超商常溫取貨 |
| 測試 | Vitest（單元）、pgTAP + 併發腳本（DB）、Playwright（Demo + Local Supabase E2E） | 同時驗證展示模式與真實 Postgres 交易／RLS／併發行為 |

---

## 3. 目錄結構

```text
├── .github/
│   ├── copilot-instructions.md      # 專案憲法
│   ├── pull_request_template.md     # PR 四關審查與 Story/AC 對照範本
│   ├── workflows/ci.yml             # CI：lint、typecheck、unit、db:types diff、build、E2E、pgTAP、concurrency
│   └── skills/<name>/SKILL.md       # 專案專用 Agent Skills（dish-to-product、scaffold-feature、supabase-migration、qa-workflow、pr-preflight）
├── docs/
│   ├── ARCHITECTURE.md              # 本檔：架構、資料模型、跨模組庫存規則
│   ├── PRD.md                       # 產品需求文件（v1.0）
│   ├── STORY_ACCEPTANCE.md          # Story / Issue / AC 驗證對照表與 PR 四關模板
│   └── TEAM.md                      # 團隊分工與目錄對應
├── app/
│   ├── (shop)/                      # 前台：首頁、商品、購物車、結帳（含時段）、轉帳頁、/trace/[lotNo] 包裝 QR 頁
│   ├── (account)/account/           # 會員中心：訂單明細、點數紀錄、/account/wallet 統一票夾
│   ├── e/[eventId]/                 # 喜宴桌卡 QR 落地頁
│   ├── store/                       # 門市工作台（核對轉帳、掃碼溫控批號核銷）與 /store/pos
│   ├── admin/                       # 後台：儀表板、商品上下架檢查、庫存批號與溯源、訂單管理、宴席管理
│   ├── api/                         # export CSV、cron/expire-orders、legacy ecpay/notify
│   └── actions/                     # Server Actions（orders、store、admin、account、auth、cart、reviews、demo）
├── components/                      # 純展示元件（ui/、common/、features/）
├── lib/
│   ├── data/                        # getRepo()、Repo 介面、memory.ts + seed.ts（展示）、supabase/repo.ts（正式）
│   ├── orders/                      # pricing.ts、status.ts、filter.ts、analytics.ts、csv.ts
│   ├── products/                    # label.ts（evaluatePublishReadiness）、bundles.ts、filter.ts、image.ts
│   ├── vouchers/                    # rules.ts（憑證碼正規化、逾期與類型判斷）
│   └── auth/, cart/, events/, inventory/, locations/, payments/, reviews/
├── types/                           # domain.ts、contracts.ts、database.ts（由 npm run db:types 產生）
├── supabase/
│   ├── migrations/                  # Schema、RLS、RPC（至 20261214000200_phase2b_slots_publish_trace.sql）
│   ├── seed.sql                     # 測試種子資料（商品、批號含溯源、時段、測試帳號）
│   └── tests/
│       ├── database/                # pgTAP（refactor-baseline、rls、stock）
│       └── stock-concurrency.mjs    # 庫存搶購 + 時段名額搶購雙併發鎖實測
├── playwright.config.ts             # Demo 模式 E2E（port 3100，tests/e2e/）
└── playwright.supabase.config.ts    # 本機 Supabase 真實資料庫 E2E（port 3101，tests/e2e-supabase/）
```

---

## 4. 資料模型與資料庫函式

### 主要資料表
| 資料表 | 主要欄位 | 說明 |
| :--- | :--- | :--- |
| `locations` | `id`、`type`（`warehouse` / `store`）、`name` | 中央冷凍倉（`wh-main`）與門市冷凍櫃（`st-hall`） |
| `pickup_slots` | `id`、`location_id`、`slot_date`、`label`、`capacity`、`reserved`、`is_open` | 門市自取時段配額（`check (reserved >= 0 and reserved <= capacity)`） |
| `products` | `id`、`slug`、`name`、`price`、`net_weight_g`、`ingredients`、`allergens`、`storage`、`shelf_life_days`、`status`、`is_active` | 商品與食品標示；受 `products_publish_readiness` Trigger 把關上架條件 |
| `inventory_lots` | `id`、`product_id`、`location_id`、`lot_no`、`expires_on`、`qty`、`origin`、`supplier`、`inspected_on` | 批號效期、實體庫存與產銷履歷欄位（FEFO 出貨） |
| `stock_reservations` | `order_id`、`lot_id`、`qty` | 待付款與「未取貨之自取訂單」保留數量 |
| `stock_adjustments` | `lot_id`、`delta`、`reason`、`actor_id` | 庫存異動稽核紀錄（入庫、調整、退款回補） |
| `members` | `id`、`phone`、`display_name`、`role`（`customer`/`staff`/`admin`）、`points` | 統一會員帳戶 |
| `orders` | `id`、`number`、`member_id`、`channel`、`event_id`、`fulfillment`、`status`、`payment_method`、`pickup_location_id`、`pickup_slot_id`、`pickup_slot_label`、`pickup_token`、`transfer_confirmed_by`、`transfer_confirmed_at`、`transfer_note`、`temperature_checked`、`bound_lot_no`、`expires_at`、`total` | 訂單主檔（金額為整數新台幣） |
| `order_items` | `order_id`、`product_id`、`name`、`qty`、`unit_price` | 下單當下商品名稱與單價快照 |
| `vouchers` | `id`、`code`、`kind`、`status`（`active`/`used`/`expired`/`void`/`issue_failed`）、`member_id`、`order_id`、`location_id`、`slot_label`、`valid_until`、`used_at`、`used_by`、`bound_lot_no`、`temperature_checked` | 統一票夾憑證；對每筆訂單的 `pickup` 有效／已使用憑證設部分唯一索引 |
| `notifications` | `id`、`member_id`、`kind`、`order_id`、`message`、`link_path`、`channel_status`、`read_at` | 站內通知 |
| `point_ledger` | `id`、`member_id`、`order_id`、`delta`、`reason` | 點數異動明細 |
| `events` | `id`、`venue`、`couple_name`、`event_date`、`discount_amount`、`valid_until`、`featured_slugs` | 喜宴活動場次 |
| `product_reviews` | `id`、`product_id`、`order_id`、`member_id`、`author_name`、`rating`、`comment` | 購買／取貨會員實名遮罩評價 |
| `payments` | `merchant_trade_no`、`order_id`、`rtn_code`、`trade_amount`、`raw` | 歷史／測試付款回呼冪等紀錄 |

### 跨模組預購庫存異動時點（對齊 31.2 / 33.3 / 31.3）
假設某門市批號可售實體量為 `10`，顧客預購自取 `2` 份：

| 操作 | 實體量 | 保留量 | 可用量 | 資料庫行為 |
| :--- |---:|---:|---:|---|
| 加入購物車 | 10 | 0 | 10 | 僅寫入 Cookie，不保留庫存 |
| 送出轉帳訂單 | 10 | 2 | 8 | `place_order` 寫入 `stock_reservations`、保留 `pickup_slots`、設 24 小時 `expires_at` |
| 路徑 A：24 小時倒數歸零 | 10 | 2 | 8 | `release_expired` 跳過 `bank_transfer`，不自動取消或回補 |
| 路徑 A：門市確認取消 | 10 | 0 | 10 | `staff_cancel_transfer_order` 釋放保留與時段名額（冪等） |
| 路徑 B：期限內確認入帳 | 10 | 2 | 8 | `confirm_bank_transfer` 自取單保持保留量不動，發放唯一 `PK-xxxxxx` 憑證與通知 |
| 路徑 B：門市完成取貨核銷 | 8 | 0 | 8 | `redeem_pickup` 同交易扣 `inventory_lots.qty`、刪保留、綁批號與 `−18°C`、憑證標記 `used` |

### 主要資料庫函式（RPC）
| Function | 呼叫角色 | 用途 |
| :--- | :--- | :--- |
| `place_order` | `authenticated` | 鎖定時段與批號、重算金額與點數、建立 24h 轉帳單或保留單 |
| `confirm_bank_transfer` | `staff` / `admin` | 確認轉帳入帳（逾期禁止直接確認），宅配扣庫存、自取發放唯一憑證 |
| `staff_cancel_transfer_order` | `staff` / `admin` | 門市手動取消待轉帳單並冪等釋放保留庫存與時段名額 |
| `list_pending_transfers` | `staff` / `admin` | `SECURITY DEFINER` 查詢待確認轉帳清單（含宅配與會員姓名） |
| `reissue_order_voucher` | `staff` / `admin` | 異常或未發券狀態補發取貨憑證 |
| `redeem_pickup` | `staff` / `admin` | 掃碼查詢／核銷憑證（強制 `PK-`/6碼隔離、溫控與未過期批號驗證、同交易扣庫存） |
| `cancel_order` | 訂單本人 / `admin` | 取消 `pending_payment` 訂單並釋放保留、時段與點數 |
| `refund_order` | `admin` | 退款：未交貨持保留單只清保留（不膨脹庫存）、已扣庫存單 FEFO 回補、作廢有效憑證與釋放時段 |
| `release_expired` | `service_role` | 排程釋放非 `bank_transfer` 逾期訂單 |
| `create_inventory_lot` / `adjust_stock` | `admin` | 新增批號（含產地／供應商／驗收日）或調整數量並寫入 `stock_adjustments` |
| `get_lot_trace` / `get_latest_lot_no_for_product` | `anon` / `authenticated` | 公開包裝 QR 產銷履歷查詢（絕不回傳 `qty` 或 `location_id`） |
| `lookup_member_for_pos` / `pos_sale` | `staff` / `admin` | POS 會員精簡查詢與現場銷售扣門市庫存 |
| `submit_product_review` | `authenticated` | 驗證購買／取貨資格後寫入或更新評價 |
| `product_availability` | `anon` / `authenticated` | 依未過期批號扣除保留量計算各地點可售數 |

---

## 5. 領域鐵律（Domain Rules）
1. **金額一律整數**：新台幣採 `integer` 儲存計算，禁止浮點數。
2. **庫存與時段只能透過 DB function 異動**：交易內以 `SELECT ... FOR UPDATE` 鎖列防止超賣或超額預訂。
3. **價格與折扣以伺服器為準**：不採信表單金額或未驗證的狀態參數。
4. **冷凍配送限制**：僅支援冷凍宅配與會館門市自取，禁止常溫超商取貨。
5. **雙層上架把關**：`products_publish_readiness` 與 `evaluatePublishReadiness` 強制驗證食品標示 5 項、售價 > 0、且轉為上架時須有未過期可售庫存。
6. **公開溯源與個資隔離**：`get_lot_trace` 不得回傳 `qty`／`location_id`；`orders`／`members`／`vouchers` 受 RLS 嚴格限制。

---

## 6. 測試與驗收標準
所有變更合併前需驗證：
1. **Lint / 型別 / Schema 同步**：`npm run lint`、`npm run typecheck`、`npm run db:types` 一致性（UTF-8 無 BOM、LF）。
2. **單元測試**：`npm run test:unit`（Vitest）。
3. **資料庫測試與併發實測**：`npx supabase test db`（pgTAP）與 `node supabase/tests/stock-concurrency.mjs`（庫存搶購＋時段名額搶購）。
4. **雙環境 E2E 測試**：
   - `npm run test:e2e`（`DATA_MODE=demo`，port `3100`，`tests/e2e/`）
   - `npm run test:e2e:supabase`（`DATA_MODE=supabase` 連線本機真實 Postgres，port `3101`，`tests/e2e-supabase/`）
