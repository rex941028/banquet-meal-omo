# 喜宴好味 OMO：正式 Supabase 套用說明（給專案擁有者）

這個資料夾裡是 2026-12-19 這一批的資料庫變更，以及商品資料。**目前都還沒有在正式 Supabase 上執行。**

所有檔案都在 Supabase 後台的 **SQL Editor** 執行，一次貼上一整個檔案再按 Run。請不要用 `supabase db reset`，也不要用 `supabase db push`。

## 執行前

1. **先備份**：到 Database → Backups 確認有最新的備份，或先手動備份一次。第 1 支 migration 會刪掉資料，刪了就救不回來，細節見下方「會刪掉的東西」。
2. **跟網站部署一起排時間**：新的程式（main，PR #60～#66）要搭配新的資料表才能運作，舊的程式則不能用新的資料表。所以套用 migration 和部署新版網站要排在同一段時間連著做，中間會短暫無法下單。

## 執行順序

| 步驟 | 檔案 | 會不會改資料 | 說明 |
| :--- | :--- | :--- | :--- |
| 0 | `00_check_current.sql` | 不會（唯讀） | 查目前套用到哪裡。6 列都是 false 才往下做。也會列出第 1 支會刪掉多少資料 |
| 1 | `01a_migrations_dryrun.sql` | 不會（最後會 ROLLBACK） | 6 支 migration 完整試跑一次。中途出錯就停下來，把錯誤訊息貼回討論串 |
| 2 | `01b_migrations_apply.sql` | **會** | 正式套用 6 支 migration，全部放在同一個交易裡，中途出錯會全部復原。最後會寫進 Supabase CLI 的 migration 紀錄 |
| 3 | 部署新版網站 | — | Vercel 部署 main |
| 4 | `02_products_upsert.sql` | **會** | 寫入 28 道菜（示範 3 道＋Verbum 15 道＋新菜 10 道）。可以重複執行。示範用的佛跳牆、魚翅羹只會下架，不會刪除 |
| 5 | `03_demo_stock_optional.sql` | **會**（選用） | 示範用的庫存數量，**不是真實庫存**。正式營運請在後台登記實際入庫，通常不要執行這份 |
| 6 | `04_verify.sql` | 不會（唯讀） | 第一段的每一欄都應該是 true。第二段在第 7 步之前、第三段在第 8 步之前會是 false 或空白，這是正常的 |
| 7 | `05a_refunds_dryrun.sql` → `05b_refunds_apply.sql` | 05a 不會，05b **會** | **只有在 PR #74（取貨 5 天、15 天內退款）合併、跟網站一起部署時才做。** 先跑 05a 試跑，通過後再跑 05b，最後重跑一次 04 |
| 8 | `06a_chat_dryrun.sql` → `06b_chat_apply.sql` | 06a 不會，06b **會** | **只有在 AI 客服聊天機器人（小約）的 PR 合併、跟網站一起部署時才做。** 先跑 06a 試跑，通過後再跑 06b，最後重跑一次 04（最後一段的 `anon_can_log_chat` 應該是 false） |

`migrations/` 資料夾是 migration 的原始檔：

- 前 6 支跟 repo main 上的內容完全相同，01a 和 01b 就是把它們依序串起來。
- 第 7 支 `20261219060000_refunds_and_rule_updates` 取自 PR #74 的分支 `feat/rules-refunds`，05a 和 05b 用的就是它。
- 第 8 支 `20261219070000_chat_turns` 取自聊天機器人第一版的 patch，這個 PR 還沒開。06a 和 06b 用的就是它。

## 6 支 migration

1. `20261219010000_pickup_transfer_only`：改成只能門市自取、銀行轉帳。拿掉綠界、宅配、POS 和喜宴桌卡 QR。
2. `20261219020000_deduct_stock_at_pickup`：實體庫存改在取貨時才扣，新增 `order_lot_allocations` 表。
3. `20261219021500_product_nutrition`：`products` 加 `nutrition` 欄位，用來放營養標示。
4. `20261219030000_points_expiry`：點數 12 個月到期、先到期的先用，會員可以取消待付款的訂單。
5. `20261219040000_returns_by_storage_type`：依保存溫層登記退貨，新增 `order_returns`、`order_return_items`、`stock_disposals` 三張表，以及 `products.storage_type` 欄位。
6. `20261219050000_pickup_deadline`：取貨期限、取貨前提醒、逾期處理，`orders` 加 `pickup_due_at` 欄位。

## 第 7 支（PR #74，還沒合併）

`20261219060000_refunds_and_rule_updates` 做了這幾件事：

- 取貨期限改成 5 天，**目前等待取貨的訂單會延長 2 天**。
- 新增 `order_refunds` 表，退貨和逾期退款都要在 15 天內退款。
- 逾期的常溫商品會退款。
- 點數到期前 30 天提醒，`notifications` 加 `point_entry_id` 欄位。

這支沒有刪除任何東西。PR #74 合併前如果又改了內容，05a 和 05b 要重新產生。

## 第 8 支（聊天機器人，PR 還沒開）

`20261219070000_chat_turns` 只新增東西，沒有改到既有資料：

- 新增 `chat_turns` 表，用來記錄客服的問答，個資會先遮蔽才存進來。
- 新增兩個函式：`log_chat_turn` 和 `mark_chat_followed_up`。

`log_chat_turn` 只有 `service_role` 能執行，也就是只能由網站的伺服器寫入對話紀錄；訪客和會員都不能直接呼叫。04 的最後一段會確認這一點，`anon_can_log_chat` 應該是 false。

## 會刪掉的東西（第 1 支）

- `events` 整張表：喜宴桌卡的活動頁與折扣。
- `orders` 的 `channel`、`event_id`、`fulfillment`、`shipping_fee`、`shipping_address`、`discount` 欄位。
- `payments` 的 `rtn_code`、`raw` 欄位：綠界的回傳紀錄。
- 函式 `commit_payment`、`pos_sale`、`advance_order`，以及舊版的 `place_order`。

如果這些資料要留存，請先匯出。舊訂單本身會保留，新的約束條件用 `NOT VALID` 加上，不會檢查、也不會改寫舊的資料列。

## 已經驗證過的

在 PGlite（Postgres 17）上模擬了兩種情況：一種是正式庫已經跑過前 6 支 migration 和舊示範資料，另一種是完全空的資料庫。兩種都照上面的順序跑過：

- 01a 跑完後，資料完全沒變，`events` 表還在。
- 01b 跑完，6 支 migration 都成功，CLI 紀錄寫入 6 筆。
- 02 和 03 各跑兩次都沒有錯誤，上架商品 27 個。
- 04 的每一欄都是 true。
- 05a 跑完沒留下變更，05b 套用成功。
- 06a 跑完沒留下變更，06b 套用成功，CLI 紀錄共 8 筆。

PGlite 不是 Supabase，沒有驗證到 RLS 的實際權限和排程。所以在正式庫上一樣要先跑 01a。

## 要注意

- `02_products_upsert.sql` 是從 PR #72（菜單擴充到 28 道）產生的。PR #72 合併前如果又改了內容，這份要重新產生。
- 營養標示是同類商品的參考值，不是檢驗數據，正式販售前要送驗。來源見 `docs/nutrition-sources.md`。
- 8 道 Verbum 商品的照片還是連到 verbum-wedding 的 Storage，其餘照片放在網站的 `public/products/`。
