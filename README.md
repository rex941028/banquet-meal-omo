# 喜宴好味 OMO 電商（banquet-meal-omo）

把婚宴會館宴席上的暢銷菜色製成冷凍調理包，透過**線上商店**與**會館現場**（喜宴桌卡 QR code、門市自取、現場 POS）三通路銷售，會員、點數、庫存批號、評價與訂單線上線下整合。

## 技術堆疊
Next.js 15（App Router）· React 19 · TypeScript（strict）· Tailwind CSS v4 · Supabase（Postgres / Auth / Storage / RLS）· 模擬付款（預留綠界 ECPay 介面）· Vitest · Playwright · pgTAP · Vercel

## 核心功能亮點
- **前台商城與喜宴 OMO 導購**：首頁 Hero 主視覺與 3 步驟品牌介紹、9 道上架喜宴招牌菜（含 1 道草稿供示範食品標示上架門檻）與實拍圖、商品搜尋／分類／價格排序、精選「一鍵組一桌」套餐、動態 NT$2,000 免運進度條與全域加入購物車 Toast 提示。
- **已購賓客菜色評價系統**：僅限已付款有效訂單的會員可於訂單明細評分（1–5 星）與留言（可修改），姓名自動脫敏（如 `陳○美`），商品頁顯示星等分布、「已購驗證」徽章與「某新人喜宴賓客」OMO 來源徽章。
- **會員中心與點數錢包**：手機簡訊 OTP 登入、線上與門市點數共用（滿 100 元累 1 點、單筆折抵上限 20%）、待付款自取消、會員顯示名稱編輯、站內通知已讀標記與歷史訂單明細。
- **會館門市作業（`/store`）**：自取訂單取貨碼核銷（防重複核銷與已退款警示）、門市現場 POS 快速結帳（支援輸入會員手機查詢點數並折抵／累點）。
- **後台營運與 BI 儀表板（`/admin`）**：OMO 營運總覽（有效總營收、客單價 AOV、喜宴 QR 占比、跨通路會員數、點數折抵占比、近 14 日三通路堆疊營收趨勢圖）、訂單篩選／詳情／推進／退款、商品新增與圖片上傳（Supabase Storage）、庫存批號新建與 30 天即期／已過期警示、以及訂單／庫存安全 CSV 報表匯出（UTF-8 BOM ＋防公式注入）。

## 快速開始

### 1. 記憶體展示模式（免 Docker，最快體驗）

```bash
npm install
npm run dev          # http://localhost:3000
```

沒有設定 Supabase 時，網站會以**展示模式**執行：資料存在伺服器記憶體（內建近 14 天三通路範例訂單、即期批號與賓客評價），重新啟動後還原；驗證碼輸入任意 6 位數即可，付款採模擬付款。

### 2. 連接本地 Supabase（完整 Postgres / RLS / Auth / Storage）

```bash
# 啟動本地 Supabase（需要 Docker Desktop）
npx supabase start

# 套用全部 migrations 與種子資料（含 10 道喜宴菜、14 天三通路訂單與 8 則賓客評價）
# macOS / Linux:
SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN=test npx supabase db reset
# Windows PowerShell:
$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset
```

參考 [.env.example](.env.example) 建立 `.env.local`，填入 `npx supabase start` 印出的本機 URL 與金鑰，並設定 `PAYMENT_MODE=mock`（即可在本地 Supabase 模式下直接走模擬付款，無需真實綠界金鑰），重新執行 `npm run dev` 即可切換為真實資料庫模式。本機 3 組測試帳號使用 `supabase/config.toml` 設定的固定簡訊驗證碼 `123456`。

## 展示帳號與建議展示路線

| 展示帳號 | 手機 | 測試驗證碼 | 可進入 |
| :--- | :--- | :--- | :--- |
| 會員 陳小美（120 點） | `0912 345 678` | `123456` | 前台、購物車、會員中心、菜色評價 |
| 門市人員 王姐 | `0922 000 111` | `123456` | `/store` 自取核銷、門市 POS（含點數折抵） |
| 管理者 林經理 | `0933 000 222` | `123456` | `/admin` BI 總覽、商品、庫存、訂單、宴席、CSV 匯出 |

**建議期末展示路線（約 3 分鐘完整走完 OMO 閉環）**：
1. **首頁體驗**：展示 Hero 主視覺、點「一鍵組一桌」體驗 Toast 與免運進度條，點進「佛跳牆」看已購賓客評價與「阿傑 & 小雯 喜宴賓客」徽章。
2. **喜宴 QR 下單＋模擬付款＋留評價**：開 `/e/ajie-xiaowen`（喜宴桌卡落地頁）→ 加菜結帳選「會館門市自取」→ 用 `0912 345 678`（驗證碼 `123456`）登入並折抵點數 → 模擬付款成功 → 於訂單明細查看取貨 QR 並現場寫一則 5 星評價（商品頁即時出現）。
3. **門市核銷與 POS 點數互通**：切換王姐（`0922 000 111`）登入 `/store` 輸入取貨碼完成核銷 → 到 `/store/pos` 輸入 `0912345678` 查詢點數並勾選折抵完成現場結帳。
4. **後台 BI 與營運控管**：切換林經理（`0933 000 222`）開啟 `/admin` 展示 14 日三通路營收趨勢圖、跨通路會員統計、即期批號預警，並點「匯出訂單 CSV」與查看 `/admin/events` 喜宴場次成效。

## 驗證指令

| 指令 | 內容 |
| :--- | :--- |
| `npm run lint`、`npm run typecheck` | ESLint、TypeScript strict 靜態檢查 |
| `npm run test:unit` | Vitest（14 檔 / 88 項）：定價、點數、防超賣、效期、OMO 趨勢分析、CSV 防注入、套餐、評價遮罩與 Memory Repo |
| `npm run test:e2e` | Playwright（375px 手機）：線上購買、喜宴 QR、門市自取、權限控管、手機版面 |
| `npx supabase test db` | pgTAP（3 檔 / 94 項）：RLS 權限、FEFO 扣庫存、取消／退款、POS 扣點、已購評價 RPC 與序號保護 |

## 專案文件
| 檔案 | 用途 |
| :--- | :--- |
| [.github/copilot-instructions.md](.github/copilot-instructions.md) | 專案開發守則（技術邊界、型別與安全規範） |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 系統架構、目錄結構、資料模型、領域鐵律、測試與用語規範 |
| [docs/PRD.md](docs/PRD.md) | 產品需求文件：問題、Persona、User Stories 與驗收條件 |
| [docs/TEAM.md](docs/TEAM.md) | 角色與目錄、資料表的對應（與 `.github/CODEOWNERS` 一致） |
| [.env.example](.env.example) | 環境變數範本（含 `PAYMENT_MODE=mock` 說明） |
