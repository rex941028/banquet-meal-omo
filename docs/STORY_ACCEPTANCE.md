# Story 與驗收條件對照表（STORY_ACCEPTANCE.md）

本文件依據《喜宴好味 OMO｜Skills 與 User Story 修正清單》（2026-12-14）整理每條 Story／GitHub Issue 的具體驗收條件（AC）、對應實作測試檔、執行環境與實測結果。

---

## 1. 核心需求驗收矩陣

| Story／Issue | AC 重點 | 情境與預期結果 | 測試檔及案例名稱 | 環境 | 實測結果 |
|---|---|---|---|---|---|
| **31.2 / #17** 下單與轉帳 | 24h 保留、不自動取消、互斥取消與確認 | 轉帳下單保留 24h 庫存；`release_expired` 跳過 `bank_transfer`；逾期不可直接確認；門市取消只釋放一次保留並與確認互斥 | `tests/unit/memory-repo.test.ts`（`implements §2 bank transfer Path A`）<br>`supabase/tests/database/stock.test.sql`（Path A assertions）<br>`tests/e2e/online-purchase.spec.ts`（`staff cancels an unpaid bank transfer order`） | Vitest<br>pgTAP<br>Demo E2E | ✅ 通過 |
| **33.3 / #40** 發券 | 冪等發券、綁定門市與時段、異常可補發 | 確認入帳後於同交易寫入唯一 `PK-xxxxxx` 至 `vouchers`；重複確認不重發；支援 `reissue_order_voucher` 補發 | `tests/unit/memory-repo.test.ts`（`implements §2 bank transfer Path B`）<br>`supabase/tests/database/stock.test.sql`（Path B assertions）<br>`tests/e2e-supabase/real-db.spec.ts`（`real Supabase DB flow`） | Vitest<br>pgTAP<br>Supabase E2E | ✅ 通過 |
| **33.1 / #19** 我的票夾 | 集中呈現可使用／已使用／已失效憑證 | `/account/wallet` 依狀態分頁顯示憑證 QR 與自取時段；訂單明細不再直接暴露重複 QR | `tests/unit/vouchers.test.ts`<br>`tests/e2e/event-qr.spec.ts`<br>`tests/e2e-supabase/real-db.spec.ts` | Vitest<br>Demo E2E<br>Supabase E2E | ✅ 通過 |
| **4.1 / #44** 站內通知 | 關鍵事件觸發通知並可已讀 | 發券、取消、出貨寫入 `notifications`（含 `message`、`link_path`），僅本人可標記已讀 | `supabase/tests/database/rls.test.sql`<br>`tests/unit/memory-repo.test.ts` | pgTAP<br>Vitest | ✅ 通過 |
| **33.2 / #39 & 31.3 / #20** 掃碼與交貨 | 雙重檢核（溫控＋未過期批號）後原子扣庫存 | 錯店、`RD-`/`CP-` 前綴誤掃、未勾溫控或無效批號皆拒收不扣庫存；核銷成功同交易扣 `inventory_lots.qty`、清保留、標記 `used`，二次掃碼拒收 | `tests/unit/memory-repo.test.ts`（Path B + `RD-` + `refundOrder`）<br>`supabase/tests/database/stock.test.sql`<br>`tests/e2e/store-pickup.spec.ts`<br>`tests/e2e-supabase/real-db.spec.ts` | Vitest<br>pgTAP<br>Demo E2E<br>Supabase E2E | ✅ 通過 |
| **31.7 / #18 & 31.5 / #26** 時段與售完防呆 | 分開驗證「時段已滿」與「商品庫存不足」及併發鎖 | 滿額時段顯示警示並停用送出（`SLOT_FULL`）；商品缺貨顯示庫存不足並停用（`OUT_OF_STOCK`）；取消與退款冪等釋放名額；兩人搶最後名額最多一人成功 | `tests/unit/memory-repo.test.ts`（`enforces pickup slot quota` + `staffCancelTransferOrder`）<br>`supabase/tests/database/stock.test.sql`<br>`supabase/tests/stock-concurrency.mjs`（`Pickup slot contention`）<br>`tests/e2e/phase2b.spec.ts` | Vitest<br>pgTAP<br>Concurrency<br>Demo E2E | ✅ 通過 |
| **31.8 / #38** 商品上架檢查 | 缺標示、售價 ≤ 0、零／僅過期庫存不可上架 | 前後端＋DB Trigger 雙層擋下缺標示、售價 ≤ 0 或零未過期庫存上架；補入未過期批號後即可上架 | `tests/unit/publish-readiness.test.ts`（含 `NaN` 邊界）<br>`tests/unit/memory-repo.test.ts`<br>`supabase/tests/database/stock.test.sql`<br>`tests/e2e/access.spec.ts` | Vitest<br>pgTAP<br>Demo E2E | ✅ 通過 |
| **12.10 / #45** 批號溯源與包裝 QR | 公開查驗產地、供應商、驗收日、過敏原且不洩漏庫存數 | `/trace/[lotNo]` 與 `get_lot_trace` 公開可查，回傳產銷履歷與完整網址 QR，不含 `qty`／`location_id` | `tests/unit/memory-repo.test.ts`<br>`supabase/tests/database/rls.test.sql`<br>`tests/e2e/phase2b.spec.ts`<br>`tests/e2e-supabase/real-db.spec.ts` | Vitest<br>pgTAP<br>Demo E2E<br>Supabase E2E | ✅ 通過 |
| **US-01 / US-04 / US-05 / US-8.x** | 喜宴 QR、手機 OTP、POS、RLS 權限與併發防超賣 | Prefetch 不汙染 `event_id`；過期宴席仍可原價買；POS 與自取搶最後一份最多一人成功；RLS 阻擋未授權存取 | `tests/unit/rules.test.ts`、`tests/e2e/event-qr.spec.ts`<br>`supabase/tests/database/rls.test.sql`<br>`supabase/tests/stock-concurrency.mjs` | Vitest<br>pgTAP<br>Concurrency<br>Demo E2E | ✅ 通過 |

---

## 2. 尚未包含項目（待確認／後續版本）

| 項目 | 目前狀態 | 說明 |
|---|---|---|
| **逾期轉帳爭議款項處理決策（#17）** | 待規格確認 | 系統已鎖定超過 24 小時不可直接點擊確認入帳，保留人工取消釋放；逾期後實際匯款或爭議退款規則待團隊與會館定案 |
| **實體退貨逆物流** | 待後續版本 | 冷凍品已交付後的退貨回收流程未納入本學期範圍（僅實作後台 `refund_order` 帳務／點數／憑證作廢處理） |
| **促銷優惠券引擎** | 待後續版本 | 目前優惠僅含喜宴 QR 單筆活動折扣（`events.discount_amount`）與會員點數折抵 |
| **電子發票開立串接** | 待後續版本 | 未串接財政部或加值中心電子發票 API |
| **多會館多門市管理** | 待後續版本 | 資料表已預留 `locations` 與 `pickup_slots.location_id` 外鍵，目前預設營運單一門市（`st-hall`） |

---

## 3. PR 四關審查檢查範本

- [ ] **第一關　需求**：逐條確認 Given、When、Then，包含正常與至少兩個異常或邊界情境。
- [ ] **第二關　測試**：逐條核對 AC、有效斷言、真實資料流（`test:e2e:supabase` / `pgTAP`）與異常情境。
- [ ] **第三關　執行**：附本次 PR 最新 commit 的 GitHub Actions 結果，確認 `lint`、`typecheck`、`test:unit`、`db:types diff`、`test:e2e`、`supabase test db` 與 `stock-concurrency.mjs` 均通過。
- [ ] **第四關　裁決**：審查者記錄姓名、日期及理由，擇一填寫 `Request Changes` 或 `Approve`。
