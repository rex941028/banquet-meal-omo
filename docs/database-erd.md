# 喜宴好味 OMO｜資料庫架構圖

一筆現貨訂單會留下三種不同的紀錄。**訂單明細**記錄顧客買了什麼，**庫存保留**記錄哪些批次已被預訂，**出庫批次**則讓門市查到顧客實際領走哪一批食品。

## 1. 從會員到取貨

箭頭從父表指向持有外鍵的子表。圖中只畫核心關聯，箭頭文字說明兩張表如何連結。

```mermaid
flowchart TD
    M["會員 members"] -->|下單| O["訂單 orders"]
    O -->|購買品項| I["訂單明細 order_items"]
    P["商品 products"] -->|對應商品| I
    O -->|入帳| A["付款 payments"]
    O -->|點數異動| D["點數帳 point_ledger"]
    M -->|持有點數| D
    P -->|分批進貨| L["庫存批次 inventory_lots"]
    O -->|下單保留| R["庫存保留 stock_reservations"]
    L -->|保留來源| R
    O -->|核銷取貨| F["出庫批次 order_lot_allocations"]
    L -->|出庫來源| F
    classDef sale fill:#e0edff,stroke:#2563eb,color:#172554
    classDef stock fill:#d1fae5,stroke:#047857,color:#064e3b
    classDef person fill:#fef3c7,stroke:#b45309,color:#78350f
    class O,I,A sale
    class P,L,R,F stock
    class M,D person
```

- **會員與訂單**　同一名會員可以有多張訂單。資料庫允許 `orders.member_id` 為空，因此從訂單查會員時須考慮查不到會員的情況。
- **訂單與商品**　兩者透過 `order_items` 建立多對多關係。明細保存購買時的單價，商品日後改價仍能查到原成交單價。
- **訂單與批次**　套餐可能拆成多項實體商品，同一項商品也可能跨批次供應。查實際出庫要看 `order_lot_allocations`。

## 2. 庫存批次與訂單的實體關聯圖

`PK` 是主鍵，`FK` 是外鍵。多個 PK 欄位共同組成複合主鍵。雙直線代表一筆，圓圈加分叉代表零到多筆。下圖只列關鍵欄位。

```mermaid
erDiagram
    products ||--o{ inventory_lots : "分批入庫"
    locations ||--o{ inventory_lots : "存放"
    inventory_lots ||--o{ stock_reservations : "保留來源"
    orders ||--o{ stock_reservations : "下單保留"
    orders ||--o{ order_lot_allocations : "核銷出庫"
    inventory_lots ||--o{ order_lot_allocations : "追溯批次"
    products ||--o{ order_lot_allocations : "實際商品"
    products {
        uuid id PK
    }
    locations {
        text id PK
    }
    orders {
        uuid id PK
        uuid member_id FK
        integer total
    }
    inventory_lots {
        text id PK
        uuid product_id FK
        text location_id FK
        text lot_no
        date expires_on
        integer qty
    }
    stock_reservations {
        bigint id PK
        uuid order_id FK
        text lot_id FK
        integer qty
    }
    order_lot_allocations {
        uuid order_id PK, FK
        text lot_id PK, FK
        uuid product_id FK
        integer qty
    }
```

### 範例：門市有兩批佛跳牆，顧客買五份

假設兩批都還有效，較早到期的 A 批有 3 份，B 批有 8 份，沒有其他訂單保留。

| 階段 | A 批實體量 | B 批實體量 | 保留量 | 可售量 |
| --- | ---: | ---: | ---: | ---: |
| 下單前 | 3 | 8 | 0 | 11 |
| 下單後 | 3 | 8 | 5 | 6 |
| 確認入帳 | 3 | 8 | 5 | 6 |
| 門市核銷 | 0 | 6 | 0 | 6 |

1. **下單**　先按批次 ID 的固定順序鎖定相關資料列，再依有效期限分配（FEFO，先到期先出）。A 批保留 3 份、B 批保留 2 份。鎖定順序用來降低死結風險，分配順序決定先出哪一批。
2. **等待轉帳**　可售量是有效批次的實體量扣掉保留量。若 24 小時未付款，逾時作業取消訂單、釋放保留，這個例子的可售量就回到 11 份。
3. **核銷取貨**　將兩批分配寫入出庫紀錄，扣除實體量並解除保留。可售量仍是 6 份，避免重複扣庫存。

## 3. 全部資料表與外鍵索引

依據 [main 快照 6bb190e 的 migrations](https://github.com/rex941028/banquet-meal-omo/tree/6bb190ec724b4097f4a6dd3bd965a398d25cd1e9/supabase/migrations)，在本機 PostgreSQL 載入 46 個 migration 後讀取約束。涵蓋 `public` 的 **46 張資料表、84 條外鍵**。Supabase 管理的 `auth.users` 僅列為參照目標。未讀取正式環境資料。

下表以「本表欄位 → 目標表」表示外鍵，方向與第一張圖相反。目標欄位均為 `id`。`?` 表示可留空，`★` 表示該欄位單獨具有唯一性。

### 會員與權益

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 會員 | `members` | `id` | `id`★ → `auth.users` |
| 生日 | `member_birthdays` | `member_id` | `member_id`★ → `members` |
| 生日禮 | `birthday_gifts` | `id` | `member_id` → `members` |
| 會員等級 | `member_tiers` | `member_id` | `member_id`★ → `members` |
| 等級異動 | `member_tier_changes` | `id` | `member_id` → `members` |
| 點數明細 | `point_ledger` | `id` | `member_id` → `members`<br>`order_id`? → `orders` |
| 推薦碼 | `referral_codes` | `member_id` | `member_id`★ → `members` |
| 推薦關係 | `referrals` | `referee_id` | `order_id`? → `orders`<br>`referee_id`★ → `members`<br>`referrer_id` → `members` |
| 兌換券 | `redemption_tickets` | `id` | `member_id` → `members`<br>`used_by`? → `members` |
| 收藏 | `favorites` | `member_id, product_id` | `member_id` → `members`<br>`product_id` → `products` |

### 商品與優惠

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 商品 | `products` | `id` | — |
| 套餐組成 | `bundle_items` | `bundle_id, product_id` | `bundle_id` → `products`<br>`product_id` → `products` |
| 加購方案 | `addon_offers` | `product_id` | `product_id`★ → `products` |
| 滿額活動 | `promotions` | `id` | `gift_product_id`? → `products` |
| 優惠券 | `coupons` | `id` | — |
| 會員票夾 | `member_coupons` | `id` | `coupon_id` → `coupons`<br>`member_id` → `members`<br>`order_id`? → `orders` |
| 禮盒設定 | `gift_box_settings` | `product_id` | `product_id`★ → `products` |
| 禮盒需求 | `gift_requests` | `id` | `member_id`? → `members`<br>`product_id` → `products` |
| 預購檔期 | `preorder_campaigns` | `id` | — |
| 預購品項 | `preorder_items` | `campaign_id, product_id` | `campaign_id` → `preorder_campaigns`<br>`product_id` → `products` |

### 訂單與門市

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 訂單 | `orders` | `id` | `member_id`? → `members`<br>`pickup_location_id`? → `locations`<br>`pickup_slot_id`? → `pickup_slots`<br>`preorder_campaign_id`? → `preorder_campaigns`<br>`promotion_id`? → `promotions` |
| 訂單明細 | `order_items` | `order_id, product_id` | `order_id` → `orders`<br>`product_id` → `products` |
| 訂單贈品 | `order_gifts` | `order_id, product_id` | `order_id` → `orders`<br>`product_id` → `products` |
| 入帳紀錄 | `payments` | `reference_no` | `confirmed_by`? → `members`<br>`order_id` → `orders` |
| 據點 | `locations` | `id` | — |
| 取貨時段 | `pickup_slots` | `id` | `location_id` → `locations` |
| 商品評價 | `product_reviews` | `id` | `member_id` → `members`<br>`order_id` → `orders`<br>`product_id` → `products` |

### 庫存與追溯

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 庫存批次 | `inventory_lots` | `id` | `location_id` → `locations`<br>`product_id` → `products` |
| 庫存保留 | `stock_reservations` | `id` | `lot_id` → `inventory_lots`<br>`order_id` → `orders` |
| 出庫批次 | `order_lot_allocations` | `order_id, lot_id` | `lot_id` → `inventory_lots`<br>`order_id` → `orders`<br>`product_id` → `products` |
| 庫存調整 | `stock_adjustments` | `id` | `actor_id`? → `members`<br>`lot_id` → `inventory_lots` |
| 安全庫存 | `product_stock_settings` | `product_id` | `product_id`★ → `products` |
| 庫存警示 | `stock_alerts` | `id` | `lot_id`? → `inventory_lots`<br>`product_id` → `products` |
| 到貨登記 | `restock_requests` | `member_id, product_id` | `member_id` → `members`<br>`product_id` → `products` |
| 溯源紀錄 | `trace_records` | `id` | `product_id` → `products`<br>`updated_by`? → `members` |
| 批次召回 | `lot_recalls` | `id` | `recalled_by` → `members` |

### 退貨與退款

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 退貨單 | `order_returns` | `id` | `handled_by` → `members`<br>`order_id` → `orders` |
| 退貨明細 | `order_return_items` | `id` | `lot_id`? → `inventory_lots`<br>`product_id` → `products`<br>`return_id` → `order_returns` |
| 退款紀錄 | `order_refunds` | `id` | `order_id` → `orders`<br>`refunded_by`? → `members`<br>`return_id`?★ → `order_returns` |
| 檢驗與報廢 | `stock_disposals` | `id` | `actor_id`? → `members`<br>`lot_id`? → `inventory_lots`<br>`order_id` → `orders`<br>`product_id` → `products`<br>`return_id`? → `order_returns` |

### 通知與後台

| 用途 | 資料表 | 主鍵 | 外鍵 → 目標表 |
| --- | --- | --- | --- |
| 通知 | `notifications` | `id` | `member_id` → `members`<br>`order_id`? → `orders`<br>`point_entry_id`? → `point_ledger`<br>`product_id`? → `products`<br>`recall_id`? → `lot_recalls` |
| 通知投遞 | `notification_deliveries` | `id` | `notification_id` → `notifications` |
| 客服對話 | `chat_turns` | `id` | `followed_up_by`? → `members`<br>`member_id`? → `members` |
| 後台已讀 | `admin_inbox_reads` | `staff_id, item_key` | `staff_id` → `members` |
| 操作紀錄 | `admin_audit_log` | `id` | `actor_id` → `members` |
| 操作覆核 | `admin_audit_reviews` | `audit_id` | `audit_id`★ → `admin_audit_log`<br>`reviewer_id` → `members` |
