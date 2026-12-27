# 測試與驗收條件對照（Test ↔ AC Traceability）

PR 審查第二關要求每個測試都能對應一條驗收條件（AC）。測試名稱一律以 `[章.節][AC-n]` 開頭，章節號與 User Story issue 標題相同（例：`[31.2][AC-1]` 對應 #17 的 AC-1）。新增或修改測試時同步更新本表。

## 已對應

| 測試名稱前綴 | Issue | 檔案 |
| :--- | :--- | :--- |
| `[US-07.2][AC-1]` 禮盒數量達最低量時顯示品項、數量與整數小計 | #32 | `tests/e2e/gift-boxes.spec.ts` |
| `[6.1][AC-4]` 不存在的專欄文章顯示找不到頁面並可回專欄列表 | #57 | `tests/e2e/site-pages.spec.ts` |
| `[補充][US-12.4][AC-1]` 常一起買的菜排最前；商品頁推薦其他菜、不重複本商品 | #88 | `tests/unit/related-products.test.ts`、`tests/e2e/product-page.spec.ts` |
| `[補充][US-12.4][AC-2]` 不推薦本商品、售完或下架的菜 | #88 | `tests/unit/related-products.test.ts` |
| `[補充][US-12.4][AC-3]` 一起買少於 2 筆不採用，以同分類補足 | #88 | `tests/unit/related-products.test.ts` |
| `[31.2][AC-1]` 結帳步驟條標示已完成與目前步驟 | #17 | `tests/unit/front-progress.test.ts` |
| `[補充][US-16.1][AC-1]`～`[AC-3]` 375px 不橫向捲動、主要按鈕至少 44px、後台選單單行 | #150 | `tests/e2e/mobile-ux.spec.ts` |
| `[補充][US-16.2][AC-1]` `[補充][US-16.2][AC-2]` 整數 NT$ 加千分位；非整數一律拒絕 | #151 | `tests/unit/money.test.ts` |
| `[31.2][AC-1]` 轉帳下單、保留 24 小時、等待確認 | #17 | `tests/unit/memory-repo.test.ts`、`tests/e2e/online-purchase.spec.ts` |
| `[31.2][AC-2]` 逾期解除保留並退回點數 | #17 | `tests/unit/memory-repo.test.ts` |
| `[31.2][AC-1]` `[31.2][AC-2]` 轉帳頁保留時間倒數、歸零只提示不取消、一鍵複製 | #17 | `tests/unit/transfer-countdown.test.ts`、`tests/e2e/transfer-page.spec.ts` |
| `[31.2][AC-4]` 結帳前告知取貨期限、冷凍品不適用 7 天鑑賞期、常溫品退款方式 | #17 | `tests/unit/refunds.test.ts` |
| `[31.3][AC-1]` 確認入帳後仍保留、取貨核銷時扣最早批次 | #20 | `tests/unit/memory-repo.test.ts`、`tests/e2e/store-pickup.spec.ts` |
| `[31.3][AC-2]` 未確認入帳的訂單不能取貨 | #20 | `tests/unit/memory-repo.test.ts` |
| `[31.5][AC-3]` 最後一份不超賣 | #26 | `tests/unit/memory-repo.test.ts` |
| `[31.7][AC-1]` 自取運費為零、取貨分店解析 | #18 | `tests/unit/money.test.ts`、`tests/unit/locations.test.ts` |
| `[31.1][AC-2]` 商品頁低庫存以提示色標示 | #14 | `tests/e2e/product-page.spec.ts` |
| `[31.8][AC-1]` `[31.8][AC-2]` 食品標示完整才可上架 | #38 | `tests/unit/rules.test.ts`、`tests/e2e/access.spec.ts` |
| `[12.19][AC-1]` `[12.19][AC-2]` `[12.19][AC-3]` 商品頁顯示完整法定食品資訊（葷素、產地、添加物、廠商、字號），缺任一項不能上架 | 12.19 | `tests/unit/legal-label.test.ts`、`tests/unit/rules.test.ts`、`supabase/tests/database/legal-label.test.sql` |
| `[32.2][AC-3]` 取貨碼只能核銷一次 | #39 | `tests/unit/memory-repo.test.ts` |
| `[32.3][AC-2]` 重複確認入帳不重複發券 | #40 | `tests/unit/memory-repo.test.ts` |
| `[US-02.2][AC-1]` Verbum 25 個食品商品標示完整、有營養標示與門市庫存；菜單 28 道菜，上架的都有照片，而且照片都放在本專案，不連到別的專案 | #15 | `tests/unit/catalog-seed.test.ts` |
| `[11.9][AC-1]` `[11.9][AC-2]` 後台訂單依關鍵字、狀態、台北日期篩選；不合法條件忽略 | #55 | `tests/unit/admin-orders.test.ts` |
| `[11.9][AC-3]` 匯出 CSV 只含篩選結果、BOM、整數金額、防公式；小計減折扣（活動、加購、優惠券）再減點數等於應付金額 | #55 | `tests/unit/admin-orders.test.ts`、`tests/e2e/admin-orders.spec.ts` |
| `[11.9][AC-4]` 訪客不能下載訂單匯出 | #55 | `tests/e2e/admin-orders.spec.ts` |
| `[11.10][AC-1]` 結帳選會員載具、手機條碼、自然人憑證、統編或捐贈，格式正確就和訂單一起保存 | #43 | `tests/unit/invoice.test.ts`、`supabase/tests/database/invoice.test.sql` |
| `[11.10][AC-2]` 號碼缺漏或格式錯誤（含統編檢查碼）即時提示，後端也拒絕 | #43 | `tests/unit/invoice.test.ts`、`supabase/tests/database/invoice.test.sql` |
| `[11.10][AC-3]` 切換到捐贈只保存受贈團體代碼，清除載具與統編 | #43 | `tests/unit/invoice.test.ts`、`supabase/tests/database/invoice.test.sql` |
| `[31.7][AC-1]` 結帳選取貨時段，和訂單同一交易保存並增加已預約數；自取免運；時段晚於 5 天規則時期限延到該日結束 | #18 | `tests/unit/pickup-slots.test.ts`、`supabase/tests/database/pickup-slots.test.sql`、`tests/e2e/pickup-slots.spec.ts` |
| `[31.7][AC-2]` 額滿或已開始的時段標「已額滿」不能選，後端拒絕超額預約 | #18 | `tests/unit/pickup-slots.test.ts`、`supabase/tests/database/pickup-slots.test.sql` |
| `[31.7][AC-3]` 期限內改到有名額的時段（原子轉移）；逾期不可改；取消與 24 小時逾期只回補一次 | #18 | `tests/unit/pickup-slots.test.ts`、`supabase/tests/database/pickup-slots.test.sql` |
| `[補充][US-04.5][AC-1]` 已填生日，生日當月 1 日排程發放一次 100 點生日禮並建立通知（連到點數頁） | #91 | `tests/unit/birthday-gifts.test.ts`、`supabase/tests/database/birthday-gifts.test.sql` |
| `[補充][US-04.5][AC-2]` 排程重跑、當月稍後或同年再執行都不重發；隔年再發一次；會員不能自行寫入或執行排程 | #91 | `tests/unit/birthday-gifts.test.ts`、`supabase/tests/database/birthday-gifts.test.sql` |
| `[補充][US-04.5][AC-3]` 生日月才填生日當下補發；可修改一次且不會重發，第二次修改被拒；不存在的日期被拒 | #91 | `tests/unit/birthday-gifts.test.ts`、`supabase/tests/database/birthday-gifts.test.sql`、`tests/e2e/birthday-gift.spec.ts` |
| `[21.1][AC-1]` 近 12 個月實付達門檻，取貨完成時升等並記錄異動；之後的訂單依新倍率得點，點數帳本記錄倍率；會員中心顯示等級、升等差額與權益；會員只能讀自己的等級 | #90 | `tests/unit/member-tiers.test.ts`、`supabase/tests/database/member-tiers.test.sql`、`tests/e2e/member-tiers.spec.ts` |
| `[21.1][AC-2]` 退貨退款從累積金額扣回、必要時降級並記錄；扣回點數依該訂單實際發放的點數（31.4） | #90 | `tests/unit/member-tiers.test.ts`、`supabase/tests/database/member-tiers.test.sql`、`tests/e2e/member-tiers.spec.ts` |
| `[21.1][AC-3]` 每日排程重跑結果一致，不重複升降級、不另外發點；超過 12 個月的訂單只會被移出一次；會員不能自行改等級、寫異動或執行排程 | #90 | `tests/unit/member-tiers.test.ts`、`supabase/tests/database/member-tiers.test.sql` |
| `[21.14][AC-1]` 每位會員有固定、好辨識的推薦碼；新會員首次下單前輸入朋友的碼，首筆訂單取貨後雙方各得 50 點並各收到一則通知；雙方與管理員看得到推薦紀錄 | #92 | `tests/unit/referral.test.ts`、`supabase/tests/database/referrals.test.sql`、`tests/e2e/referral.spec.ts` |
| `[21.14][AC-2]` 輸入自己的碼、無效碼、第二組碼，或已經下過單，都被拒絕並說明原因；會員不能自行寫入推薦紀錄或查別人的碼 | #92 | `tests/unit/referral.test.ts`、`supabase/tests/database/referrals.test.sql`、`tests/e2e/referral.spec.ts` |
| `[21.14][AC-3]` 首筆訂單取消不發點；之後的取貨只觸發一次；送點的訂單退貨時雙方點數收回、推薦作廢，之後不再發放 | #92 | `tests/unit/referral.test.ts`、`supabase/tests/database/referrals.test.sql` |
| `[1.5][AC-1]` 已綁定 LINE 的顧客用 LINE 登入，直接進入原本要去的頁面，與手機登入是同一個會員；授權網址帶 state 與 nonce，登入後只導向站內路徑（含夾帶 Tab、換行或反斜線的網址） | #93 | `tests/unit/line-login.test.ts`、`supabase/tests/database/line-login.test.sql`、`tests/e2e/line-login.spec.ts`、`tests/e2e/access.spec.ts` |
| `[1.5][AC-2]` 第一次用 LINE 登入先驗證手機，綁定到既有會員、不另建帳號，點數與訂單沿用；等待中的 LINE 身分有簽章與 10 分鐘期限；會員不能自行綁定或改 LINE | #93 | `tests/unit/line-login.test.ts`、`supabase/tests/database/line-login.test.sql`、`tests/e2e/line-login.spec.ts` |
| `[1.5][AC-3]` 取消或授權失敗時顯示原因並提供手機登入，不建立登入狀態；已綁定其他會員的 LINE 不會被搬走 | #93 | `tests/unit/line-login.test.ts`、`supabase/tests/database/line-login.test.sql`、`tests/e2e/line-login.spec.ts` |
| `[US-14.1][AC-1]` 確認入帳、核銷、退款、改價、新增批號、調庫存、權限變更由資料庫自動寫入紀錄（時間、員工、動作、對象、金額或前後值）；沒有登入員工的排程不記；後台依台北日期分組、新的在上，可依動作、員工、日期篩選，每筆連到對象頁 | #135 | `tests/unit/audit-log.test.ts`、`supabase/tests/database/admin-audit-log.test.sql`、`tests/e2e/audit-log.spec.ts` |
| `[US-14.1][AC-2]` 任何人（含資料庫擁有者）都不能修改或刪除紀錄與覆核；畫面沒有編輯或刪除按鈕 | #135 | `tests/unit/audit-log.test.ts`、`supabase/tests/database/admin-audit-log.test.sql`、`tests/e2e/audit-log.spec.ts` |
| `[US-14.1][AC-3]` 門市店員與一般會員開操作紀錄頁會被導回登入；資料庫讀不到任何紀錄、不能覆核 | #135 | `supabase/tests/database/admin-audit-log.test.sql`、`tests/e2e/audit-log.spec.ts` |
| `[US-14.1][AC-4]` 篩選沒有符合的紀錄時顯示「這段期間沒有符合的操作」 | #135 | `tests/unit/audit-log.test.ts`、`tests/e2e/audit-log.spec.ts` |
| `[US-14.1][AC-5]` 退款超過 NT$2,000 標示「需第二人覆核」並出現在今日總覽待辦；付款的管理者不能自己覆核，另一位管理者覆核一次後完成 | #135 | `tests/unit/audit-log.test.ts`、`supabase/tests/database/admin-audit-log.test.sql` |
| `[US-14.4][AC-1]` 管理者以手機新增員工並選角色（管理者、門市店員、報表檢視）；新手機會建立可用驗證碼登入的帳號；報表檢視只能開數據分析，商品、門市等頁被導回登入，資料庫沒有員工或管理權限；非管理者不能新增或自行升級 | #138 | `tests/unit/staff-accounts.test.ts`、`supabase/tests/database/staff-accounts.test.sql`、`tests/e2e/staff-accounts.spec.ts` |
| `[US-14.4][AC-2]` 停用後對方下一次請求即被登出、不能再登入（手機與 LINE），名單顯示「已停用」，變更寫入操作紀錄；可重新啟用 | #138 | `tests/unit/staff-accounts.test.ts`、`supabase/tests/database/staff-accounts.test.sql`、`tests/e2e/staff-accounts.spec.ts` |
| `[US-14.4][AC-3]` 不能停用自己，也不能降級或停用最後一位管理者；還有其他管理者時才可以 | #138 | `tests/unit/staff-accounts.test.ts`、`supabase/tests/database/staff-accounts.test.sql`、`tests/e2e/staff-accounts.spec.ts` |
| `[US-14.4][AC-4]` 手機格式錯誤或已是員工時顯示錯誤，不建立重複帳號 | #138 | `tests/unit/staff-accounts.test.ts`、`supabase/tests/database/staff-accounts.test.sql`、`tests/e2e/staff-accounts.spec.ts` |
| `[US-14.3][AC-1]` 待確認轉帳、低庫存、7 天內到期或已過期批號、客服轉真人、14 天內新評價列進通知，標類型、連到處理頁、新的在上；庫存狀態改變（低 → 無）會再次未讀；待入帳訂單之後又有 100 筆以上新訂單時仍列得出來 | #137 | `tests/unit/admin-inbox.test.ts`、`tests/unit/pending-orders.test.ts` |
| `[US-14.3][AC-2]` 未讀為 0 時鈴鐺不顯示數字 | #137 | `tests/unit/admin-inbox.test.ts`、`tests/e2e/admin-inbox.spec.ts` |
| `[US-14.3][AC-3]` 未讀超過 99 顯示「99+」 | #137 | `tests/unit/admin-inbox.test.ts` |
| `[US-14.3][AC-4]` 點開某則或「全部標為已讀」後未讀數減少，只影響這位員工自己；別人不能替他標已讀、看不到他的已讀 | #137 | `tests/unit/admin-inbox.test.ts`、`supabase/tests/database/admin-inbox-reads.test.sql`、`tests/e2e/admin-inbox.spec.ts` |
| `[US-14.2][AC-1]` 後台右上「導覽」選六條流程之一，畫面變暗、只亮出該步元素並顯示說明，可上一步、下一步、跳出，顯示第幾步與進度條；每條流程逐步走完 | #136 | `tests/unit/admin-tour.test.ts`、`tests/e2e/admin-tour.spec.ts` |
| `[US-14.2][AC-2]` 該步元素不在頁面（例如購物車是空的、沒有待確認轉帳）時改成置中說明，可以繼續下一步 | #136 | `tests/unit/admin-tour.test.ts`、`tests/e2e/admin-tour.spec.ts` |
| `[US-14.2][AC-3]` 跳出或關閉分頁後再開導覽，可從上次的步驟繼續，也可重新開始；壞掉的紀錄會被忽略 | #136 | `tests/unit/admin-tour.test.ts`、`tests/e2e/admin-tour.spec.ts` |
| `[US-14.2][AC-4]` 375px 時說明框不超出畫面、不擋住「下一步」，沒有水平捲動 | #136 | `tests/unit/admin-tour.test.ts`、`tests/e2e/admin-tour.spec.ts` |
| `[US-12.6][AC-1]` 菜單卡片「標語・菜名」拆成小字標語（沒有標語時顯示分類）與粗體菜名；同一列等高；最多一個角標（已售完／只剩 N 份／年菜預購／熱銷）；份量標籤；電腦版按鈕寫「加入」 | #147 | `tests/unit/product-card.test.ts`、`tests/e2e/product-card.spec.ts` |
| `[US-12.6][AC-2]` 菜名超過兩行截斷加「…」，完整名稱在 aria-label 與商品頁 | #147 | `tests/e2e/product-card.spec.ts` |
| `[US-12.6][AC-3]` 已售完顯示角標「已售完」，加入按鈕停用，螢幕閱讀器讀到「已售完，暫時不能加入購物車」 | #147 | `tests/unit/product-card.test.ts`、`tests/e2e/product-card.spec.ts`、`tests/e2e/ac-shop.spec.ts` |
| `[US-12.6][AC-4]` 沒有照片或照片載入失敗時，用品牌磚紅底加菜名的替代圖，放在同樣 4:3 框內不跳動 | #147 | `tests/unit/product-card.test.ts`、`tests/e2e/product-card.spec.ts` |
| `[21.2][AC-1]` 票夾優惠券頁顯示折抵內容、門檻、期限、適用範圍與規則；後台發券每人一張；代碼已用在內容不同的券時拒絕並提示換代碼，內容相同則補發 | #41 | `tests/unit/coupons.test.ts`、`supabase/tests/database/coupons.test.sql`、`tests/e2e/coupons.spec.ts` |
| `[21.2][AC-2]` 過期、已用或不適用時顯示不可用原因 | #41 | `tests/unit/coupons.test.ts` |
| `[21.2][AC-3]` 無券空狀態；看不到他人的券；門市人員不能發券 | #41 | `tests/unit/coupons.test.ts`、`supabase/tests/database/coupons.test.sql` |
| `[21.15][AC-1]` 選券後伺服器重算折抵與總額（先折券再折點數），券與建單同一交易 | #42 | `tests/unit/coupons.test.ts`、`supabase/tests/database/coupons.test.sql`、`tests/e2e/coupons.spec.ts` |
| `[21.15][AC-2]` 過期、非本人、已用、門檻不足或無適用商品，後端拒絕且不建單 | #42 | `tests/unit/coupons.test.ts`、`supabase/tests/database/coupons.test.sql` |
| `[21.15][AC-3]` 同券不能用在兩單；取消或 24 小時未轉帳只退回一次 | #42 | `tests/unit/coupons.test.ts`、`supabase/tests/database/coupons.test.sql` |
| `[4.1][AC-1]` 訂單異動或提醒時通知正確會員，含時間、原因與訂單連結，並排一則 LINE | #44 | `tests/unit/notification-deliveries.test.ts`、`supabase/tests/database/notification-deliveries.test.sql`、`tests/e2e/notifications.spec.ts` |
| `[4.1][AC-2]` 未連結 LINE 記下原因；失敗保存原因並在 5／30／120 分鐘後重試，第 4 次停下等人工重試；同一事件不重複 | #44 | `tests/unit/notification-deliveries.test.ts`、`supabase/tests/database/notification-deliveries.test.sql` |
| `[4.1][AC-3]` 看不到他人的通知；顧客不能讀或重試發送紀錄 | #44 | `tests/unit/notification-deliveries.test.ts`、`supabase/tests/database/notification-deliveries.test.sql` |
| `[12.10][AC-1]` 管理者上傳批號履歷（產地、供應商、驗收日期、過敏原、證明檔），發布後包裝 QR 頁可查 | #45 | `tests/unit/traceability.test.ts`、`supabase/tests/database/traceability.test.sql`、`tests/e2e/traceability.spec.ts` |
| `[12.10][AC-2]` 檔案格式／大小不符、批號或商品不存在、缺檔、未來日期都拒絕並說明，不留半成品；換檔會刪舊檔 | #45 | `tests/unit/traceability.test.ts`、`supabase/tests/database/traceability.test.sql` |
| `[12.10][AC-3]` 非管理者不能改；顧客只看得到該批號已發布的資料；證明檔放私有 bucket | #45 | `tests/unit/traceability.test.ts`、`supabase/tests/database/traceability.test.sql` |
| `[US-07.1][AC-1]` 禮盒頁顯示內容、份量、標示、單價與最低訂購量 | #31 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql`、`tests/e2e/gift-boxes.spec.ts` |
| `[US-07.1][AC-2]` 標示不完整的禮盒不提供訂購並提示洽詢 | #31 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql` |
| `[US-07.1][AC-3]` 停售或不是禮盒的連結顯示不可訂購與其他商品入口 | #31 | `supabase/tests/database/gift-boxes.test.sql`、`tests/e2e/gift-boxes.spec.ts` |
| `[US-07.2][AC-1]` `[US-07.2][AC-2]` 選數量即時顯示整數小計；低於最低量或非整數不能送出 | #32 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql`、`tests/e2e/gift-boxes.spec.ts` |
| `[US-07.2][AC-3]` 超過可供應量提示上限、請聯絡會館 | #32 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql` |
| `[US-07.3][AC-1]` 送出後顯示需求編號、交貨日期與待會館確認，不需線上付款；門市確認承接 | #33 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql`、`tests/e2e/gift-boxes.spec.ts` |
| `[US-07.3][AC-2]` 早於備貨期或超過 120 天的日期被拒 | #33 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql` |
| `[6.3][AC-1]` 達到滿額／滿件門檻自動顯示並套用優惠（整數金額），贈品隨訂單保留庫存；未達門檻顯示差額；只有管理者能建立活動，顧客只看得到進行中的活動 | 6.3 | `tests/unit/promotions.test.ts`、`supabase/tests/database/promotions.test.sql`、`tests/e2e/promotions.spec.ts` |
| `[6.3][AC-2]` 同時符合多個活動只套用最划算的一個；過期、未開始或暫停的活動不套用 | 6.3 | `tests/unit/promotions.test.ts`、`supabase/tests/database/promotions.test.sql`、`tests/e2e/promotions.spec.ts` |
| `[6.3][AC-3]` 贈品不足時不贈送並提示、改套下一個活動；總額最低為 0，點數上限依活動後小計重算；取消訂單一併釋放贈品 | 6.3 | `tests/unit/promotions.test.ts`、`supabase/tests/database/promotions.test.sql` |
| `[6.3][AC-3]` 同一筆訂單的套餐內容或加購品用掉贈品時，訂單照常成立並改套下一個活動；購物車與結帳頁顯示的活動和訂單一致 | #84 | `tests/unit/promotions.test.ts`、`supabase/tests/database/gift-stock.test.sql`、`tests/e2e/promotions.spec.ts` |
| `[補充][US-12.1][AC-1]` 檔期開放且未額滿時選取貨日下單，訂單記錄檔期與取貨日；早鳥期間用早鳥價、之後用原價；早鳥價要低於原價，原價調降到更低時以原價計；不占用現貨；取貨期限從取貨日起算；商品頁標示預購 | US-12.1 | `tests/unit/preorders.test.ts`、`supabase/tests/database/preorders.test.sql`、`tests/e2e/preorders.spec.ts` |
| `[補充][US-12.1][AC-2]` 已截止或已額滿時前台顯示並禁用，後端在交易內再次檢查不超賣；取消退回份數 | US-12.1 | `tests/unit/preorders.test.ts`、`supabase/tests/database/preorders.test.sql`、`tests/e2e/preorders.spec.ts` |
| `[補充][US-12.1][AC-3]` 檔期範圍外或今天的取貨日、檔期外的商品被拒；最後一份最多成功一次；取貨日要在截止之後 | US-12.1 | `tests/unit/preorders.test.ts`、`supabase/tests/database/preorders.test.sql` |
| `[補充][US-12.2][AC-1]` 組合以組合價計價、保留各組成商品庫存、訂單明細列出組成內容；商品頁顯示組合內容 | US-12.2 | `tests/unit/bundles-addons.test.ts`、`supabase/tests/database/bundles-addons.test.sql`、`tests/e2e/bundles-addons.spec.ts` |
| `[補充][US-12.2][AC-2]` 任一組成商品不足時組合顯示售完；後端拒絕且不保留任何組成商品；單品與組合合併計算不超賣 | US-12.2 | `tests/unit/bundles-addons.test.ts`、`supabase/tests/database/bundles-addons.test.sql` |
| `[補充][US-12.2][AC-3]` 加購超過每單上限的份數用原價，同一項分成多行送出也合併計算；沒有主商品不能加購；未設定的商品不能加購；只有管理者能設定加購價（低於原價） | US-12.2 | `tests/unit/bundles-addons.test.ts`、`supabase/tests/database/bundles-addons.test.sql`、`tests/e2e/bundles-addons.spec.ts` |
| `[補充][US-12.5][AC-1]` 會員訂單頁按「再買一次」，可售商品依原數量放進購物車（已在購物車的會累加、同商品多行合併）並前往購物車頁 | #89 | `tests/unit/reorder.test.ts`、`tests/e2e/reorder.spec.ts` |
| `[補充][US-12.5][AC-2]` 下架、售完或庫存不足只加入可售部分（不超過每行 99 份），購物車頁列出未加入或減量的商品與原因 | #89 | `tests/unit/reorder.test.ts` |
| `[補充][US-12.5][AC-3]` 對他人的訂單按再買一次被拒，只顯示「找不到這筆訂單」，購物車不會加入任何商品 | #89 | `tests/e2e/reorder.spec.ts` |
| `[補充][US-08.1][AC-1]` 輸入部分或完整菜名（按 Enter 或搜尋鈕）只列出名稱包含關鍵字的商品；「・」與空白不影響比對，多個詞要全部符合 | #10 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.1][AC-2]` 去除前後空白（網址也跟著整理）；空白搜尋顯示全部商品；全形字轉半形、最多 30 字 | #10 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.1][AC-3]` 沒有符合的商品時顯示「找不到符合」與清除搜尋 | #10 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.2][AC-1]` 搜尋結果切換分類時同時套用菜名與分類並保留搜尋字；分類標籤顯示各分類符合數 | #34 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.2][AC-2]` 指定分類沒有符合時說明其他分類有幾項，提供「看全部分類」與「清除搜尋」；不存在的分類忽略 | #34 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.2][AC-3]` 網址保存搜尋字與分類，重新整理結果一致；清除搜尋回到該分類的完整列表 | #34 | `tests/unit/product-search.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.3][AC-1]` 進階搜尋可選「菜名、介紹與食材都搜」，例如打「干貝」也找到食材有干貝的菜 | #10 | `tests/unit/catalog-filters.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.3][AC-2]` 篩選價格區間、只看有現貨、只看素食、保存方式、不要含有的過敏原，可以同時套用並和分類疊加；同一種過敏原的不同寫法（含麩質之穀物／小麥、牛奶及乳製品／乳製品）合成一個選項、一起排除；沒有符合時說明並提供清除篩選 | #34 | `tests/unit/catalog-filters.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.3][AC-3]` 排序：推薦、價格低到高、價格高到低、有現貨優先；同價依菜單順序；切換分類保留排序 | #34 | `tests/unit/catalog-filters.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[補充][US-08.3][AC-4]` 網址保存全部條件，重新整理一致；每個條件顯示成可個別取消的標籤；網址亂填的值會被忽略、價格顛倒會對調 | #34 | `tests/unit/catalog-filters.test.ts`、`tests/e2e/product-search.spec.ts` |
| `[32.1][AC-1]` 票夾從會員中心進入，分憑證／兌換券／優惠券三頁（分頁上用實心圓圈白字標可使用張數），第二列再分可使用／已使用（憑證叫已取貨、兌換券叫已兌換）／已失效並顯示各類張數，預設可使用；依即將到期（48 小時內）→可使用→已使用→已失效排序；憑證詳情顯示該訂單唯一的取貨 QR、有效期限、可用地點與使用規則 | #19 | `tests/unit/wallet.test.ts`、`tests/e2e/wallet.spec.ts` |
| `[32.1][AC-2]` 已使用的憑證標示使用時間、逾期或退款的標示失效原因，都不再顯示 QR 與取貨碼；過期、停用的優惠券不標可使用；兌換券沒有資料時顯示空狀態 | #19 | `tests/unit/wallet.test.ts`、`tests/e2e/wallet.spec.ts` |
| `[32.1][AC-3]` 他人的票夾看不到這張憑證；訂單頁與結帳完成頁只連到票夾，不自己產生 QR | #19 | `tests/unit/wallet.test.ts`、`tests/e2e/wallet.spec.ts`、`tests/e2e/store-pickup.spec.ts` |
| `[32.1][AC-1]` 兌換券：示範會員有 3 張（2 張可用、1 張過期）；管理者發給一位或全部顧客、每張號碼不同（RD＋6 位數）；票夾顯示 QR、期限、地點；門市掃碼（自取核銷的掃描欄也收）後兌換 | #19 | `tests/unit/wallet.test.ts`、`supabase/tests/database/redemption-tickets.test.sql`、`tests/e2e/wallet.spec.ts` |
| `[32.1][AC-2]` 兌換券只能兌換一次；過期、尚未開始、查無券號都拒絕；已兌換的券在票夾標「已使用」且不再顯示 QR | #19 | `tests/unit/wallet.test.ts`、`supabase/tests/database/redemption-tickets.test.sql`、`tests/e2e/wallet.spec.ts` |
| `[32.1][AC-3]` 他人看不到別人的兌換券；顧客不能兌換、不能繞過 redeem_ticket 改狀態；只有管理者能發券 | #19 | `tests/unit/wallet.test.ts`、`supabase/tests/database/redemption-tickets.test.sql` |
| `[21.3][AC-1]` 已取貨（含取貨後退貨）的會員在訂單頁送出 1～5 星與文字，評價出現在商品頁與評價看板，平均星等更新；顯示遮罩後的名字 | #87 | `tests/unit/reviews.test.ts`、`supabase/tests/database/product-reviews.test.sql`、`tests/e2e/reviews.spec.ts` |
| `[21.3][AC-2]` 沒買過、尚未取貨、或商品不在訂單中時拒絕並說明取貨後才能評價；不能繞過 submit_review 直接寫入 | #87 | `tests/unit/reviews.test.ts`、`supabase/tests/database/product-reviews.test.sql`、`tests/e2e/reviews.spec.ts` |
| `[21.3][AC-3]` 同訂單同商品只保留一則（再送出就是修改）；超過 300 字或星等不在 1～5 拒絕；後台隱藏（21.8）後不顯示也不算平均，作者修改也不會解除隱藏；只有管理者能隱藏與回覆 | #87 | `tests/unit/reviews.test.ts`、`supabase/tests/database/product-reviews.test.sql`、`tests/e2e/reviews.spec.ts` |
| `[3.2][AC-1]` 會員在商品卡或商品頁點收藏，「我的收藏」列出目前價格與庫存並可直接加入購物車；只看得到、改得到自己的清單 | #86 | `tests/unit/favorites.test.ts`、`supabase/tests/database/favorites.test.sql`、`tests/e2e/favorites.spec.ts` |
| `[3.2][AC-2]` 訪客點收藏先導向登入，登入後回到原頁且已收藏；只接受站內路徑；訪客讀不到收藏清單 | #86 | `tests/unit/favorites.test.ts`、`supabase/tests/database/favorites.test.sql`、`tests/e2e/favorites.spec.ts` |
| `[3.2][AC-3]` 收藏的商品售完標「已售完」、下架標「已下架」，都不能加入購物車但可移除；未上架商品不能新收藏 | #86 | `tests/unit/favorites.test.ts`、`supabase/tests/database/favorites.test.sql`、`tests/e2e/favorites.spec.ts` |
| `[US-12.3][AC-1]` 會員在售完商品頁登記貨到通知，門市補貨後收到一則站內通知（含 LINE），連到商品頁；商品下架後改連到菜單 | #85 | `tests/unit/restock.test.ts`、`supabase/tests/database/restock-notices.test.sql`、`tests/e2e/restock-notice.spec.ts` |
| `[US-12.3][AC-2]` 重複登記只留一筆；訪客先導向登入，登入後回原頁並完成登記；可取消；未上架商品不能登記；只看得到自己的登記 | #85 | `tests/unit/restock.test.ts`、`supabase/tests/database/restock-notices.test.sql`、`tests/e2e/restock-notice.spec.ts` |
| `[US-12.3][AC-3]` 每筆登記只通知一次：通知後清除登記，再售完再補貨或排程重跑都不重發；只有門市（取貨點）有貨才算補貨；會員不能自己觸發 | #85 | `tests/unit/restock.test.ts`、`supabase/tests/database/restock-notices.test.sql`、`tests/e2e/restock-notice.spec.ts` |
| `[31.3][AC-1]` `[補充][US-12.1][AC-1]` `[補充][US-12.1][AC-2]` `[31.6][AC-2]` `[US-13.2][AC-1]` 預購取貨時依先到期先出扣庫存並記錄批號，召回查得到；庫存不足時不核銷並顯示缺少的商品；取貨日前 3 天起庫存先留給已付款預購；逾期的冷凍預購連同批號報廢 | #82、#96 | `tests/unit/preorder-lots.test.ts`、`supabase/tests/database/preorder-lots.test.sql`、`tests/e2e/preorders.spec.ts` |
| `[US-13.2][AC-1]` 管理者輸入批號，列出已取貨（含已退貨）訂單、遮罩手機與數量；確認召回後該批號停售，未取貨訂單改用其他批號，每位會員收到一則召回通知 | #96 | `tests/unit/lot-recall.test.ts`、`supabase/tests/database/lot-recalls.test.sql`、`tests/e2e/lot-recall.spec.ts` |
| `[US-13.2][AC-2]` 查無此批號，或批號沒有已取貨訂單，顯示「查無資料」，不能召回、不建立紀錄 | #96 | `tests/unit/lot-recall.test.ts`、`supabase/tests/database/lot-recalls.test.sql`、`tests/e2e/lot-recall.spec.ts` |
| `[US-13.2][AC-3]` 同一批號只召回一次：再按回傳第一次的紀錄、不重發通知；同一會員多筆訂單只收一則；只有管理者能查詢與召回；和下單、取貨同時發生時不會死結 | #96 | `tests/unit/lot-recall.test.ts`、`supabase/tests/database/lot-recalls.test.sql`、`supabase/tests/race-conditions.mjs`、`tests/e2e/lot-recall.spec.ts` |
| `[30.3][AC-1]` 門市可售量低於安全庫存（預設 3、0 為不提醒）或批號 30 天內到期時，後台列出商品、批號、剩餘量與到期日；只有管理者能改安全庫存；已召回的批號不算進可售量，也不列為快到期 | 30.3 | `tests/unit/stock-alerts.test.ts`、`tests/unit/lot-recall.test.ts`、`supabase/tests/database/stock-alerts.test.sql`、`supabase/tests/database/lot-recalls.test.sql`、`tests/e2e/stock-alerts.spec.ts` |
| `[30.3][AC-2]` 過期批號（台北日期隔天起）不計入可售量，標為已過期並建議報廢；已召回的批號過期後也會列出 | 30.3 | `tests/unit/stock-alerts.test.ts`、`tests/unit/lot-recall.test.ts`、`supabase/tests/database/stock-alerts.test.sql`、`supabase/tests/database/lot-recalls.test.sql` |
| `[30.3][AC-3]` 每日排程重跑不重複通知，同一品項同一級別只記一次；沒有警示時顯示一切正常 | 30.3 | `tests/unit/stock-alerts.test.ts`、`supabase/tests/database/stock-alerts.test.sql` |
| `[US-07.3][AC-3]` 聯絡資料缺漏要求補齊；重複送出不新增第二筆 | #33 | `tests/unit/gift-boxes.test.ts`、`supabase/tests/database/gift-boxes.test.sql` |
| `[31.4][AC-1]` 依商品類型退貨：報廢池、合格品回補、記錄處理人與原因、點數依比例調整 | #36 | `tests/unit/returns.test.ts`、`supabase/tests/database/returns.test.sql`、`tests/e2e/store-returns.spec.ts` |
| `[31.4][AC-2]` 冷凍品、已拆封、損壞品不可回補；不可超退、原因必填 | #36 | `tests/unit/returns.test.ts`、`supabase/tests/database/returns.test.sql` |
| `[31.4][AC-3]` 重複提交只處理一次、紀錄不可修改或刪除 | #36 | `tests/unit/returns.test.ts`、`supabase/tests/database/returns.test.sql` |
| `[31.4][AC-4]` 退貨產生 15 天內到期的退款紀錄、金額依實付比例、門市標記已退款只一次、會員只看得到自己的 | #36 | `tests/unit/refunds.test.ts`、`supabase/tests/database/refunds.test.sql` |
| `[31.6][AC-1]` 取貨期限計算、期限前一天提醒並留紀錄 | #37 | `tests/unit/pickup-deadline.test.ts`、`supabase/tests/database/pickup-deadline.test.sql` |
| `[31.6][AC-2]` 逾期改狀態、取貨碼失效、冷凍品報廢、小物回補、通知顧客 | #37 | `tests/unit/pickup-deadline.test.ts`、`supabase/tests/database/pickup-deadline.test.sql` |
| `[31.6][AC-3]` 重跑排程、已取貨或期限未到不處理 | #37 | `tests/unit/pickup-deadline.test.ts`、`supabase/tests/database/pickup-deadline.test.sql` |
| `[31.6][AC-4]` 逾期時冷凍品不退款，常溫禮盒與小物退款並調整點數 | #37 | `tests/unit/refunds.test.ts`、`supabase/tests/database/pickup-deadline.test.sql` |
| `[US-04.1][AC-1]` 手機號碼正規化與遮罩 | #21 | `tests/unit/rules.test.ts` |
| `[US-04.1][AC-3]` 驗證碼要求過於頻繁（429、`over_sms_send_rate_limit`、`over_request_rate_limit`）顯示次數限制提示並留在輸入手機畫面；其他錯誤維持一般傳送失敗提示 | #21、#172 | `tests/unit/otp-error.test.ts` |
| `[3.3][AC-1]` 會員訂單進度（成立、入帳、可取貨、已取貨；取消不顯示） | #22 | `tests/unit/front-progress.test.ts` |
| `[22.1][AC-1]` `[22.1][AC-2]` 小約用共用 FAQ 回答固定問題、問候附快捷按鈕 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.1][AC-3]` `[22.1][AC-4]` 輸入長度上限、每位訪客限流、擋下改寫指令的訊息 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.1][AC-1]` `[22.1][AC-3]` 伺服器記錄訪客對話；anon 與會員不能直接呼叫 log_chat_turn | Epic 22 | `supabase/tests/database/chat.test.sql` |
| `[22.2][AC-1]` `[22.2][AC-2]` 價格、份量、加熱、過敏原、庫存直接取自商品資料 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.2][AC-3]` 只查本人訂單，不承認他人訂單存在 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.2][AC-4]` 轉帳截圖文字對到本人待轉帳訂單，不改訂單狀態 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.3][AC-1]` `[22.3][AC-2]` `[22.3][AC-3]` 要求真人顯示 LINE 與營業時間；退款、損壞、客訴、大量訂購、議價直接轉真人；連續答不出來轉真人並標記待跟進，不重複罐頭回覆；只有門市能結案 | #59 | `tests/unit/chat.test.ts`、`supabase/tests/database/chat.test.sql` |
| `[22.3][AC-1]` 轉真人的 LINE 連結只開站內示意畫面 `/line-demo`，喜宴好味有自己的 LINE 官方帳號前不連到任何真的帳號（12-23 決定） | — | `tests/unit/chat.test.ts`、`tests/e2e/chat.spec.ts`、`tests/e2e/legal-pages.spec.ts` |
| `[22.5][AC-1]` `[22.5][AC-2]` 小約浮動按鈕與對話框、結帳流程不顯示 | Epic 22 | `tests/e2e/chat.spec.ts` |
| `[22.5][AC-3]` `[22.5][AC-4]` 斷線時說明原因、恢復後可繼續問；空白問題不送出 | Epic 22 | `tests/e2e/chat.spec.ts` |
| `[22.6][AC-1]` 未登入查訂單、點數、轉帳截圖時引導登入 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.8][AC-1]` `[22.8][AC-2]` `[22.8][AC-3]` 讀出人數與預算、配湯品主菜主食、超出預算時說明 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.8][AC-4]` 不推薦售完的菜；沒說預算時請顧客補充 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.10][AC-1]` `[22.10][AC-2]` `[22.10][AC-3]` 客服統計、紀錄遮罩個資、門市結案待跟進一次 | Epic 22 | `tests/unit/chat.test.ts`、`supabase/tests/database/chat.test.sql`、`tests/e2e/chat.spec.ts` |
| `[22.10][AC-4]` 訪客與一般會員不能看客服紀錄 | Epic 22 | `tests/e2e/chat.spec.ts` |
| `[22.12][AC-1]` 轉真人一定附 LINE 官方帳號連結 | Epic 22 | `tests/unit/chat.test.ts` |
| `[22.13][AC-1]` 展示模式帶兩週小約示範對話，每次啟動相同 | #149 | `tests/unit/mcp.test.ts` |
| `[22.13][AC-2]` `[22.13][AC-3]` MCP 六個工具唯讀、呼叫後資料不變、不回電話與姓名 | #149 | `tests/unit/mcp.test.ts` |
| `[22.13][AC-4]` `[22.13][AC-5]` 數字與後台報表一致、常一起買、升級門檻、日期區間錯誤 | #149 | `tests/unit/mcp.test.ts` |
| `[US-04.3][AC-1]` 點數帳本、12 個月到期、每日到期只處理一次 | #23 | `tests/unit/points.test.ts`、`tests/unit/memory-repo.test.ts`、`supabase/tests/database/points.test.sql` |
| `[US-04.3][AC-2]` 沒有點數紀錄時顯示空狀態 | #23 | `tests/unit/memory-repo.test.ts` |
| `[US-04.3][AC-3]` 其他會員讀不到點數帳本 | #23 | `supabase/tests/database/points.test.sql` |
| `[US-04.3][AC-4]` 點數到期前 30 天提醒一次 | #23 | `tests/unit/refunds.test.ts`、`supabase/tests/database/refunds.test.sql` |
| `[US-04.4][AC-1]` `[US-04.4][AC-2]` 點數折抵上限、不為負、先到期先用、不可超用 | #24 | `tests/unit/money.test.ts`、`tests/unit/points.test.ts`、`supabase/tests/database/points.test.sql` |
| `[US-04.4][AC-3]` 取消（逾時或會員自行取消）只退回一次點數；會員在訂單頁取消 | #24 | `tests/unit/points.test.ts`、`tests/unit/memory-repo.test.ts`、`tests/unit/cancel-notice.test.ts`、`tests/e2e/member-cancel.spec.ts`、`supabase/tests/database/points.test.sql` |
| `[1.2][AC-2]` 訪客與一般會員不能進入門市與後台畫面 | #56 | `tests/e2e/access.spec.ts` |
| `[1.2][AC-2]` 後台與門市每一頁都自己檢查角色（layout 的轉址擋不住頁面內容）；訪客、會員與角色不符的員工收到的回應不含後台資料 | #56 | `tests/unit/back-office-access.test.ts`、`tests/e2e/access.spec.ts` |
| `[6.1][AC-1]` `[6.1][AC-2]` `[6.1][AC-3]` 品牌首頁導向菜單、內容頁 375px 不橫向捲動、FAQ 可展開收合 | #57 | `tests/e2e/site-pages.spec.ts` |
| `[補充][US-13.1][AC-1]` 依日期區間只計已確認入帳；依商品與分類彙總營收、份數、訂單數且與明細一致；活動、加購、優惠券、點數分開列且合計等於實收；每區塊 CSV（BOM、整數、防公式） | #94 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.1][AC-2]` 起訖日期顛倒或超過 366 天時提示且不查詢；區間無資料顯示空狀態 | US-13.1 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.1][AC-3]` 扣除退貨份數與金額（部分退貨後各項折抵仍對得上實收）、逾期常溫品退款、已退款訂單；非管理者不能看報表或下載 CSV | US-13.1 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.3][AC-1]`～`[AC-4]` 新客與回購、即期與滯銷、取貨／逾期／退貨率與點數、常一起買 | #98 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.4][AC-1]` `[AC-2]` 今日總覽警示依急迫排序、只列有數量的、無事項時空狀態；效期與低庫存件數與 30.3 警示頁一致；後台首頁導向總覽 | US-13.4 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.4][AC-3]` 已過期還沒處理的轉帳、取貨與退款仍列為急；已退款的不列 | #99 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.4][AC-4]` 訪客導向登入，門市人員不能看總覽 | #99 | `tests/e2e/analytics.spec.ts` |
| `[補充][US-13.5][AC-1]` 經營指標都有目標、樣本數、來源表；樣本不足不判斷 | US-13.5 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.5][AC-2]` `[AC-3]` 期間沒有訂單時顯示 0、不判斷；滿 5 筆才判斷，剛好等於目標算達標 | #100 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.5][AC-4]` 網址的期間亂填時改看近 30 天 | #100 | `tests/e2e/analytics.spec.ts` |
| `[補充][US-13.6][AC-1]` `[AC-2]` 營運模擬三情境與損益兩平；不合理輸入夾在範圍內 | US-13.6 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.6][AC-3]` 沒有訂單時虧損等於固定成本，每個數字仍正常顯示 | #101 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[補充][US-13.6][AC-4]` 套用情境倍率後仍夾在合理範圍內 | #101 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.7][AC-1]`～`[AC-3]` 沒有 Gemini 金鑰用規則；只送彙總數字；AI 失敗時退回規則 | US-13.7 | `tests/unit/analytics.test.ts` |
| `[補充][US-13.8][AC-1]`～`[AC-3]` 外部串接狀態只看變數是否設定；統計 API 需正確 Bearer token；展示模式讀得到每張表 | US-13.8 | `tests/unit/analytics.test.ts`、`tests/e2e/analytics.spec.ts` |
| `[US-11.1][AC-1]` 三個政策頁有完整條文、最後更新日期、互相連結；登入頁說明手機號碼用途 | #80 | `tests/unit/policies.test.ts`、`tests/e2e/legal-pages.spec.ts` |
| `[US-11.1][AC-2]` 結帳沒勾同意條款不建立訂單 | US-11.1 | `tests/e2e/legal-pages.spec.ts` |
| `[US-11.1][AC-3]` 訂單記錄同意的條款版本與時間，之後不能改寫 | US-11.1 | `tests/unit/policies.test.ts`、`supabase/tests/database/terms-consent.test.sql`、`tests/e2e/legal-pages.spec.ts` |
| `[US-11.2][AC-1]` 前台每頁頁尾與訂購說明頁顯示營業人資訊與 LINE 客服 | #81 | `tests/e2e/legal-pages.spec.ts` |
| `[US-11.2][AC-2]` 未提供的營業人資料顯示「待確認」 | US-11.2 | `tests/unit/operator.test.ts`、`tests/e2e/legal-pages.spec.ts` |
| `[US-11.2][AC-3]` 375px 頁尾不被分頁列遮住；有電話時可點擊撥號 | US-11.2 | `tests/unit/operator.test.ts`、`tests/e2e/legal-pages.spec.ts` |
| `[31.1][AC-2]` `[31.5][AC-1]` 低庫存標示、售完不能加入購物車 | #14、#26 | `tests/e2e/ac-shop.spec.ts` |
| `[31.1][AC-1]` 訪客只看得到上架中的商品 | #14 | `supabase/tests/database/rls.test.sql` |
| `[31.1][AC-3]` 舊頁面不能承諾已被別張訂單拿走的庫存 | #14 | `tests/unit/ac-gaps.test.ts` |
| `[31.5][AC-2]` 超過庫存的訂單被拒絕，什麼都不建立 | #26 | `tests/unit/ac-gaps.test.ts` |
| `[31.5][AC-3]` 最後一份不超賣（資料庫層） | #26 | `tests/unit/memory-repo.test.ts`、`supabase/tests/database/stock.test.sql` |
| `[31.8][AC-3]` 改價或下架不影響已成立訂單的快照 | #38 | `tests/unit/ac-gaps.test.ts` |
| `[US-02.2][AC-1]` 商品頁顯示完整食品標示與加熱方式 | #15 | `tests/e2e/ac-shop.spec.ts` |
| `[US-02.2][AC-2]` 標示不完整的商品不開放購買 | #15 | `tests/e2e/ac-shop.spec.ts` |
| `[US-02.2][AC-3]` 不存在或已下架的商品連結指回菜單 | #15 | `tests/e2e/ac-shop.spec.ts` |
| `[US-02.3][AC-1]`～`[US-02.3][AC-3]` 購物車數量、小計重新整理後保留；不能超過庫存、0 刪除；清空後顯示空購物車與回菜單連結 | #16 | `tests/e2e/ac-shop.spec.ts` |
| `[3.3][AC-2]` `[3.3][AC-3]` 沒有訂單的空狀態；訪客要登入、不能看別人的訂單 | #22 | `tests/e2e/ac-shop.spec.ts` |
| `[US-04.1][AC-2]` `[US-04.1][AC-3]` 手機或驗證碼格式錯誤不能登入；登出後會員頁要重新登入 | #21 | `tests/e2e/ac-shop.spec.ts` |
| `[US-04.1][AC-2]` 六碼錯誤或過期時顯示「驗證碼錯誤或已過期」，停在驗證碼步驟，不建立登入狀態（模擬驗證服務拒絕） | #21 | `tests/unit/otp-verify.test.ts` |
| `[1.2][AC-1]` 各角色進入自己的後台頁面 | #56 | `tests/e2e/ac-shop.spec.ts` |
| `[1.2][AC-3]` 只有店員能確認入帳 | #56 | `tests/unit/memory-repo.test.ts`、`supabase/tests/database/stock.test.sql` |
| `[32.2][AC-1]` `[32.2][AC-2]` 正確取貨碼在正確門市開啟取貨；無效碼、未付款、錯門市被拒絕且不改資料 | #39 | `tests/unit/ac-gaps.test.ts`、`tests/e2e/ac-shop.spec.ts` |
| `[32.3][AC-1]` 確認入帳發一組綁定訂單與門市的取貨碼並通知會員 | #40 | `tests/unit/ac-gaps.test.ts`、`supabase/tests/database/stock.test.sql` |
| `[32.3][AC-3]` 未確認或已取消的訂單沒有可用取貨碼；金額不符的確認被拒絕 | #40 | `tests/unit/ac-gaps.test.ts`、`tests/unit/memory-repo.test.ts`、`supabase/tests/database/stock.test.sql` |
| `[US-04.4][AC-1]` 每付 NT$100 得 1 點 | #24 | `tests/unit/money.test.ts` |
| `[31.2][AC-1]` `[31.2][AC-2]` `[31.3][AC-1]` `[31.3][AC-3]` `[32.2][AC-3]` `[32.3][AC-2]` `[US-04.4][AC-2]` 下單、逾期釋放、入帳、取貨扣庫存（資料庫層） | #17、#20、#39、#40、#24 | `supabase/tests/database/stock.test.sql` |
| `[31.2][AC-3]` 同一次結帳重複送達（同時或先後）只成立一筆訂單，庫存與點數各異動一次；失敗後可修正再送；重新結帳是新訂單；識別碼只在同一會員內有效 | #17、#171 | `supabase/tests/database/order-once.test.sql`、`supabase/tests/race-conditions.mjs`、`tests/unit/memory-repo.test.ts`、`tests/e2e/online-purchase.spec.ts` |
| `[1.2][AC-3]` 未登入不能呼叫結帳函式 | #56 | `supabase/tests/database/order-once.test.sql` |
| `[21.15][AC-3]` 兩筆訂單同時用同一張券，只有一筆成功 | #42 | `supabase/tests/race-conditions.mjs` |
| `[21.2][AC-1]` 兩位管理者同時用同一個新代碼發券，只建立一張；內容不同的那次被拒絕 | #41 | `supabase/tests/race-conditions.mjs` |
| `[31.7][AC-2]` 兩人同時搶時段的最後一個名額，只有一筆成功 | #18 | `supabase/tests/race-conditions.mjs` |
| `[補充][US-12.1][AC-3]` 兩人同時搶預購的最後一份，只有一筆成功 | #82 | `supabase/tests/race-conditions.mjs` |
| `[32.3][AC-2]` 兩位店員同時確認同一筆轉帳，只記一筆付款、發一組取貨碼 | #40 | `supabase/tests/race-conditions.mjs` |
| `[31.3][AC-3]` `[32.2][AC-3]` 兩台裝置同時核銷同一組取貨碼，庫存只扣一次 | #20、#39 | `supabase/tests/race-conditions.mjs` |
| `[32.1][AC-2]` 兩台裝置同時兌換同一張兌換券，只成功一次 | #19 | `supabase/tests/race-conditions.mjs` |
| `[US-04.4][AC-3]` 同一筆訂單同時取消兩次，點數只退一次 | #24 | `supabase/tests/race-conditions.mjs` |
| `[31.5][AC-3]` 兩筆訂單以相反順序買相同的菜（含套餐、加購、贈品）都能成立，不會死結 | #26 | `supabase/tests/race-conditions.mjs` |
| `[6.3][AC-3]` 兩筆訂單同時下單，最後一份贈品只給其中一筆 | #84 | `supabase/tests/race-conditions.mjs` |
| `[31.3][AC-3]` 預購核銷與新訂單同時要最後一份，只有一筆拿到 | #20、#82 | `supabase/tests/race-conditions.mjs` |
| `[31.3][AC-3]` 取貨核銷與新訂單同時動到相同的菜，兩邊都成功 | #20 | `supabase/tests/race-conditions.mjs` |
| `[31.2][AC-1]` `[6.3][AC-1]`～`[AC-3]` `[21.15][AC-1]` `[US-12.2][AC-1]` `[US-12.2][AC-3]` `[US-04.4][AC-2]` `[US-16.2][AC-3]` 同一組購物車，結帳頁試算與資料庫實收金額一致（13 組） | #17、#84、#42、#83、#24、#151 | `tests/fixtures/pricing-cases.json`、`tests/unit/pricing-parity.test.ts`、`supabase/tests/pricing-parity.mjs` |
| `[US-04.1][AC-1]` 從頁首登入後進入會員中心，重新整理仍保持登入 | #21 | `tests/e2e/member-center.spec.ts` |
| `[3.3][AC-1]` `[3.3][AC-2]` 會員中心的訂單分頁、待辦事項與票夾數字；新會員只看到空狀態 | #22 | `tests/e2e/member-center.spec.ts` |
| `[6.1][AC-1]` 首頁與內容頁的配圖都能載入 | #57 | `tests/e2e/page-images.spec.ts` |

## 尚未對應到 AC（需補 AC 或歸類為領域規則）

| 測試 | 建議 |
| :--- | :--- |
| `rejects non-integer prices…`、`formatTWD` | 專案憲法「金額為整數」的領域規則測試，維持現名 |
| `mobile-ux.spec.ts`（375px、44px 觸控、後台選單不換行） | 非功能需求（ARCHITECTURE §6），維持現名 |
| `checkout stepper position`（結帳步驟條位置） | 介面導覽提示，無對應 AC，維持現名 |
| `related products (你可能也喜歡)`（`tests/unit/related-products.test.ts`）、`the product page suggests other dishes…`（`tests/e2e/product-page.spec.ts`） | 商品推薦目前沒有 User Story，建議新增一則「顧客在商品頁看到搭配推薦」後補上 AC 編號 |
| `supabase/tests/database/*.sql`（pgTAP） | `stock.test.sql` 已標 AC；其他檔案的斷言描述之後改動時再補 |

## 尚無測試的 AC（P0 優先）

- 目前沒有。#14、#15、#16、#26、#39、#40 的 P0 驗收條件都已由 #75 補上測試。
