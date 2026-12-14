## 修改內容與原因

<!-- 說明遇到的問題、這次修改，以及修改後的行為。 -->

## 關聯 Story / Issue

<!-- 若完整解決填 Fixes #<編號>；部分推進填 Refs #<編號>。沒有則填「無」。 -->

## Story／AC 驗收對照表

| Story／Issue | AC | 情境與預期結果 | 測試檔及案例名稱 | 環境與 commit | 結果與證據連結 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| <!-- 例：31.2／#17 --> | <!-- AC-1 --> | <!-- 正常／異常／邊界描述 --> | <!-- 測試檔與案例名 --> | <!-- demo / supabase @ sha --> | 待驗證 |

## 測試執行紀錄（區分展示模式與本機資料庫）

<!-- 填寫實際執行環境、指令與結果；尚未執行請誠實標註「待驗證」，勿直接勾選。 -->

- [ ] Lint：`npm run lint`
- [ ] 型別檢查：`npm run typecheck`
- [ ] 單元測試（Vitest）：`npm run test:unit`
- [ ] 建置：`DATA_MODE=demo npm run build`
- [ ] E2E（Playwright 375px，展示模式）：`npm run test:e2e`
- [ ] 本機 Supabase 資料庫測試（pgTAP）：`npx supabase test db`
- [ ] 庫存併發測試：`node supabase/tests/stock-concurrency.mjs`
- [ ] GitHub Actions CI 流水線連結：<!-- 貼上最新 commit 的 Actions URL -->

補充結果／未執行原因：

## 畫面與操作（UI 異動附 375px 手機版截圖）

<!-- 描述操作流程與驗收截圖；無 UI 異動請填「不適用」。 -->

## PR 四關審查（由審查者填寫）

- [ ] **第一關　需求**：逐條確認 Given-When-Then，涵蓋正常路徑與至少 2 個異常／邊界情境。
- [ ] **第二關　測試**：測試案例與 AC 逐條對齊、無虛無斷言（`assert is not None`）或循環論證、已驗證真實資料流。
- [ ] **第三關　執行**：確認上方 GitHub Actions CI 對最新 commit 全數綠燈（無手動 Skip）。
- [ ] **第四關　裁決**：
  - [ ] `[Request Changes]` 需求／測試不符或證據不足，退回修正（理由：＿＿＿＿＿＿）
  - [ ] `[Approve]` 通過 4 關驗收，准許整合至 `main`
  - 審查者姓名：＿＿＿＿＿＿　審查日期：＿＿＿＿＿＿

## 提交前檢查

- [ ] 已檢查差異，沒有除錯用程式碼、暫存檔或 `.env*`／金鑰外洩
- [ ] 若有資料表、RPC 或 Story 異動，已同步 `types/database.ts`、`docs/ARCHITECTURE.md` 與 `docs/STORY_ACCEPTANCE.md`
- [ ] 若新增套件，已取得小組同意（無新增亦可勾選）
