# 產品需求文件（PRD）：喜宴好味 OMO 電商

| 項目 | 內容 |
| :--- | :--- |
| 版本 | v0.2（2026-12-26，依網站現況更新，待小組確認） |
| 相關文件 | [ARCHITECTURE.md](ARCHITECTURE.md)（技術架構、資料模型、領域規則） |

> 標示「待確認」的數字與假設由 AI 草擬，需小組與合作會館確認後再定案。

---

## 1. 問題陳述

### 賓客端
喜宴上的招牌菜（佛跳牆、紅蟳米糕等）常讓賓客念念不忘，但宴席結束後就買不到；想在家重現，只能另找餐廳或自己費工料理。

### 會館端
- 婚宴會館的營收高度依賴檔期（農民曆好日子、週末），平日與淡季產能閒置。
- 宴席帶來大量潛在顧客，但會館沒有管道把「吃過一次的賓客」變成「回購的顧客」。
- 若線上、線下各自銷售，會員、點數、庫存分開管理，容易超賣、對帳困難。

### 機會
把暢銷菜色製成冷凍調理包，讓吃過喜宴的賓客到線上商店下單、回會館門市自取，並以統一的會員與庫存整合線上線下（OMO），把一次性的宴席體驗延伸成持續的零售營收。

---

## 2. 目標使用者（Persona）

| Persona | 描述 | 主要需求 | 痛點 |
| :--- | :--- | :--- | :--- |
| **賓客 小美**（32 歲，上班族） | 參加同事喜宴，覺得佛跳牆很好吃 | 當場就能快速下單，不想註冊一堆資料 | 宴席結束就找不到同款菜色；註冊流程麻煩 |
| **家庭採買 陳媽媽**（55 歲） | 年節要辦家宴，想省下備料時間 | 份量清楚、加熱簡單、可以選時段到門市取貨 | 擔心冷凍品退冰、標示不清 |
| **新人 阿傑與小雯** | 在會館辦婚宴 | 用調理包禮盒當伴手禮或謝禮 | 需要大量訂購、指定日期到門市取貨 |
| **門市人員 王姐** | 會館櫃檯人員 | 確認轉帳入帳、核銷自取訂單 | 線上、現場庫存不同步，常賣出沒貨的商品 |
| **管理者 林經理** | 會館營運主管 | 掌握調理包的業績與庫存 | 不知道哪道菜最能帶動銷售 |

---

## 3. User Stories 與驗收條件

> 2026-12-19 範圍調整：依 verbum spec（12/14 版）第 11.6 節「本階段不實作線上金流」與「電商全部門市自取」，刪除喜宴桌卡 QR（原 US-01）、冷凍宅配與綠界付款（原 US-02 的宅配與付款部分）、門市 POS（原 US-05）與宴席成效報表（原 US-06）。付款改為銀行轉帳、門市確認入帳。
>
> 本節只寫主要流程。每則故事完整的驗收條件以 GitHub issue 為準，各功能對應的 issue 見第 5 節，測試對照見 [test-traceability.md](test-traceability.md)。

### US-02 線上下單、轉帳付款（MVP）
**身為**家庭採買者，**我想要**在線上選購調理包並以銀行轉帳付款，**以便**省下準備宴客菜的時間。

- **情境 1：正常結帳**
  - **Given** 購物車內有門市庫存足夠的商品
  - **When** 確認訂單
  - **Then** 訂單狀態為 `pending_payment`，畫面顯示轉帳帳號、應付金額與保留期限，商品保留 24 小時
- **情境 2：庫存不足（例外）**
  - **Given** 結帳時某商品門市庫存少於購買數量
  - **When** 送出訂單
  - **Then** 訂單不成立，提示「門市庫存不足，目前剩 N 份」，購物車保留其他商品
- **情境 3：門市確認入帳**
  - **Given** 訂單為 `pending_payment`，門市人員核對銀行入帳金額與應付金額相同
  - **When** 在後台按「確認入帳」
  - **Then** 訂單轉為 `ready_for_pickup`，產生取貨 QR，會員累點並收到通知；金額不符時不確認
- **情境 4：逾時未轉帳（例外）**
  - **Given** 訂單為 `pending_payment`
  - **When** 超過 24 小時仍未確認入帳
  - **Then** 訂單轉為 `cancelled`，保留的庫存自動釋放，折抵的點數退回

### US-03 線上下單、門市自取（MVP）
**身為**住在會館附近的顧客，**我想要**線上下單後到會館自取，**以便**確保冷凍品質。

- **情境 1：正常自取**
  - **Given** 訂單選擇門市自取，且狀態為 `ready_for_pickup`
  - **When** 顧客出示取貨 QR code，門市人員掃描核銷
  - **Then** 狀態變為 `picked_up`，門市庫存扣除
- **情境 2：重複核銷（例外）**
  - **Given** 訂單已是 `picked_up`
  - **When** 再次掃描同一個取貨 QR code
  - **Then** 顯示「此訂單已於 YYYY/MM/DD HH:mm 取貨」，不重複扣庫存

### US-04 統一會員與點數（MVP）
**身為**會員，**我想要**線上和門市消費都累積到同一個點數帳戶，**以便**下次消費折抵。

- **情境 1：跨通路累點**
  - **Given** 會員以同一支手機號碼在線上與門市消費
  - **When** 訂單完成
  - **Then** 點數累積到同一帳戶，`point_ledger` 留有每筆異動紀錄
- **情境 2：點數不足（輸入邊界）**
  - **Given** 會員剩餘點數少於要折抵的點數
  - **When** 嘗試折抵
  - **Then** 最多只能折抵剩餘點數，且折抵後金額不得小於 0

### US-07 新人伴手禮禮盒（已完成）
**身為**新人，**我想要**大量訂購常溫禮盒並指定到門市取貨的日期，**以便**當作婚宴謝禮。

- **情境 1：送出需求**
  - **Given** 數量達到最低訂購量，日期在備貨期之後
  - **When** 填好聯絡資料並送出
  - **Then** 需求送到後台，由門市確認承接後再請顧客轉帳
- **情境 2：數量或日期不符（例外）**
  - **Given** 數量低於最低訂購量，或日期早於備貨期
  - **When** 送出需求
  - **Then** 不建立需求，並說明要修改的欄位

---

## 4. 成功指標（待確認）

| 指標 | 定義 | 上線 3 個月目標（草擬） |
| :--- | :--- | :--- |
| 90 天回購率 | 首購後 90 天內再次購買的會員比例 | ≥ 20% |
| 超賣件數 | 付款成功但無庫存可出貨的訂單數 | 0 |
| 結帳完成時間 | 從加入購物車到取得轉帳資訊的中位數（手機） | ≤ 3 分鐘 |

---

## 5. 範圍與優先順序

狀態依 2026-12-26 的網站與 issue 整理。

### 已完成
| 功能 | 對應 issue |
| :--- | :--- |
| 商品列表、搜尋與分類、商品頁與食品標示 | [#10](https://github.com/rex941028/banquet-meal-omo/issues/10)、[#14](https://github.com/rex941028/banquet-meal-omo/issues/14)、[#15](https://github.com/rex941028/banquet-meal-omo/issues/15)、[#34](https://github.com/rex941028/banquet-meal-omo/issues/34)、[#79](https://github.com/rex941028/banquet-meal-omo/issues/79)、[#147](https://github.com/rex941028/banquet-meal-omo/issues/147)、[#170](https://github.com/rex941028/banquet-meal-omo/issues/170) |
| 購物車、下單保留庫存、銀行轉帳、售完防呆 | [#16](https://github.com/rex941028/banquet-meal-omo/issues/16)、[#17](https://github.com/rex941028/banquet-meal-omo/issues/17)、[#26](https://github.com/rex941028/banquet-meal-omo/issues/26) |
| 取貨時段、取貨碼、掃碼核銷、逾期處理 | [#18](https://github.com/rex941028/banquet-meal-omo/issues/18)、[#20](https://github.com/rex941028/banquet-meal-omo/issues/20)、[#37](https://github.com/rex941028/banquet-meal-omo/issues/37)、[#39](https://github.com/rex941028/banquet-meal-omo/issues/39)、[#40](https://github.com/rex941028/banquet-meal-omo/issues/40) |
| 訂單查詢、再買一次、電子發票資料 | [#22](https://github.com/rex941028/banquet-meal-omo/issues/22)、[#43](https://github.com/rex941028/banquet-meal-omo/issues/43)、[#89](https://github.com/rex941028/banquet-meal-omo/issues/89) |
| 手機驗證與 LINE 登入、角色權限 | [#21](https://github.com/rex941028/banquet-meal-omo/issues/21)、[#56](https://github.com/rex941028/banquet-meal-omo/issues/56)、[#93](https://github.com/rex941028/banquet-meal-omo/issues/93) |
| 點數、會員等級、生日禮、推薦碼 | [#23](https://github.com/rex941028/banquet-meal-omo/issues/23)、[#24](https://github.com/rex941028/banquet-meal-omo/issues/24)、[#90](https://github.com/rex941028/banquet-meal-omo/issues/90)、[#91](https://github.com/rex941028/banquet-meal-omo/issues/91)、[#92](https://github.com/rex941028/banquet-meal-omo/issues/92) |
| 優惠券、票夾與兌換券、滿額活動、組合與加購 | [#19](https://github.com/rex941028/banquet-meal-omo/issues/19)、[#41](https://github.com/rex941028/banquet-meal-omo/issues/41)、[#42](https://github.com/rex941028/banquet-meal-omo/issues/42)、[#83](https://github.com/rex941028/banquet-meal-omo/issues/83)、[#84](https://github.com/rex941028/banquet-meal-omo/issues/84) |
| 年節預購、新人禮盒 | [#82](https://github.com/rex941028/banquet-meal-omo/issues/82)、[#31](https://github.com/rex941028/banquet-meal-omo/issues/31)、[#32](https://github.com/rex941028/banquet-meal-omo/issues/32)、[#33](https://github.com/rex941028/banquet-meal-omo/issues/33) |
| 收藏、貨到通知、商品評價、商品推薦 | [#85](https://github.com/rex941028/banquet-meal-omo/issues/85)、[#86](https://github.com/rex941028/banquet-meal-omo/issues/86)、[#87](https://github.com/rex941028/banquet-meal-omo/issues/87)、[#88](https://github.com/rex941028/banquet-meal-omo/issues/88) |
| 退貨與退款、產銷履歷、批號召回 | [#36](https://github.com/rex941028/banquet-meal-omo/issues/36)、[#45](https://github.com/rex941028/banquet-meal-omo/issues/45)、[#96](https://github.com/rex941028/banquet-meal-omo/issues/96) |
| 站內通知與取貨提醒 | [#44](https://github.com/rex941028/banquet-meal-omo/issues/44) |
| 小約客服與轉真人 | [#58](https://github.com/rex941028/banquet-meal-omo/issues/58)、[#59](https://github.com/rex941028/banquet-meal-omo/issues/59)、[#167](https://github.com/rex941028/banquet-meal-omo/issues/167) |
| 後台商品、訂單、庫存警示、操作紀錄、員工帳號、導覽、通知 | [#38](https://github.com/rex941028/banquet-meal-omo/issues/38)、[#55](https://github.com/rex941028/banquet-meal-omo/issues/55)、[#95](https://github.com/rex941028/banquet-meal-omo/issues/95)、[#135](https://github.com/rex941028/banquet-meal-omo/issues/135)、[#136](https://github.com/rex941028/banquet-meal-omo/issues/136)、[#137](https://github.com/rex941028/banquet-meal-omo/issues/137)、[#138](https://github.com/rex941028/banquet-meal-omo/issues/138) |
| 後台銷售報表、今日總覽、經營指標、營運模擬、AI 摘要、系統狀態、MCP | [#94](https://github.com/rex941028/banquet-meal-omo/issues/94)、[#98](https://github.com/rex941028/banquet-meal-omo/issues/98)、[#99](https://github.com/rex941028/banquet-meal-omo/issues/99)、[#100](https://github.com/rex941028/banquet-meal-omo/issues/100)、[#101](https://github.com/rex941028/banquet-meal-omo/issues/101)、[#102](https://github.com/rex941028/banquet-meal-omo/issues/102)、[#103](https://github.com/rex941028/banquet-meal-omo/issues/103)、[#149](https://github.com/rex941028/banquet-meal-omo/issues/149) |
| 品牌故事、專欄、政策頁與營業人資訊 | [#57](https://github.com/rex941028/banquet-meal-omo/issues/57)、[#80](https://github.com/rex941028/banquet-meal-omo/issues/80)、[#81](https://github.com/rex941028/banquet-meal-omo/issues/81) |
| 手機版面、金額整數 | [#150](https://github.com/rex941028/banquet-meal-omo/issues/150)、[#151](https://github.com/rex941028/banquet-meal-omo/issues/151) |

### 已完成的故事裡沒有做的部分
| 故事 | 沒有做的部分 |
| :--- | :--- |
| [#38](https://github.com/rex941028/banquet-meal-omo/issues/38) | 後台不能新增商品，新商品要由資料檔或 SQL 匯入（移到 [#143](https://github.com/rex941028/banquet-meal-omo/issues/143)） |
| [#20](https://github.com/rex941028/banquet-meal-omo/issues/20) | 核銷時沒有溫控檢核；批號由系統自動記錄，店員不用登錄 |
| [#36](https://github.com/rex941028/banquet-meal-omo/issues/36) | 兌換券不能作廢，也沒有發行額度 |

### 處理中
- 驗證碼次數限制的說明文字（[#172](https://github.com/rex941028/banquet-meal-omo/issues/172)）

### 期末前不做
- 後台新增商品與新批號、單筆訂單明細、登入狀態自動更新（[#143](https://github.com/rex941028/banquet-meal-omo/issues/143)、[#144](https://github.com/rex941028/banquet-meal-omo/issues/144)、[#145](https://github.com/rex941028/banquet-meal-omo/issues/145)、[#146](https://github.com/rex941028/banquet-meal-omo/issues/146)）
- 團購、供應商與採購、後台問題回報、小約知識庫管理（[#139](https://github.com/rex941028/banquet-meal-omo/issues/139)、[#140](https://github.com/rex941028/banquet-meal-omo/issues/140)、[#141](https://github.com/rex941028/banquet-meal-omo/issues/141)、[#142](https://github.com/rex941028/banquet-meal-omo/issues/142)）
- 正式的 LINE 官方帳號（目前是站內示意畫面）
- 多會館、多門市擴充

### 不在範圍內
- 生鮮食材販售
- 第三方電商平台（蝦皮、momo）串接
- 線上金流、冷凍宅配與實體物流
- 門市 POS 現場開單、喜宴桌卡 QR、宴席成效報表

---

## 6. 假設與待確認問題
1. 合作會館能提供的菜色品項、批量產能與食品檢驗報告（[#5](https://github.com/rex941028/banquet-meal-omo/issues/5)）。
2. 會館收款銀行帳號與轉帳核對方式。
3. 點數回饋比例、折抵上限與有效期限（[#8](https://github.com/rex941028/banquet-meal-omo/issues/8)）。目前暫定實付每 NT$100 得 1 點、折抵上限 20%、12 個月到期。
4. 會館現有 POS 的使用方式與自取核銷作業（[#9](https://github.com/rex941028/banquet-meal-omo/issues/9)）。
5. 核銷時的溫控標準。

已採用的暫定規則：庫存在下單時保留 24 小時，加入購物車不保留；取貨期限為確認入帳後第 5 天。領域規則見 [ARCHITECTURE.md](ARCHITECTURE.md) 第 4、5 節。
