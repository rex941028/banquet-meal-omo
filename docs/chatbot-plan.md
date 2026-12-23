# 喜宴好味 AI 客服「小約」：階段 0 規劃（docs/chatbot-plan.md）

| 項目 | 內容 |
| :--- | :--- |
| 狀態 | 階段 0–6 第一版已實作（Tier 0，不呼叫模型），見第 9 節 |
| 依據 | chatbot-implementation-prompt.md（使用者提供）、verbum spec Epic 22「提供 AI 智慧服務」 |
| 基準版本 | main @ 89fc52b（PR #50：刪除金流、宅配、POS、桌卡 QR 之後） |
| 更新日期 | 2026-12-19 |

> 檔名用 `chatbot-plan.md` 而不是 prompt 寫的 `plan.md`，避免和其他規劃文件混淆。要改名請告訴我。

---

## 1. 從專案推斷出的事

| 問題 | 推斷結果 | 根據 | 把握 |
| :--- | :--- | :--- | :--- |
| 用途 | 調理包商店的客服：回答商品、取貨、轉帳付款、點數、訂單狀態問題 | `docs/PRD.md` §1、§3；verbum spec Epic 22 | 高 |
| 使用者 | 吃過喜宴的賓客、家庭採買者（PRD 的小美、陳媽媽），多半用手機 | `docs/PRD.md` §2 Persona | 高 |
| 人數 | 無法估計，可能多也可能少；設計要兩種都撐得住：Tier 0 不花錢，量大也不增加成本；每個 IP 限流；之後加模型時設每日用量上限 | 使用者回答 | 高 |
| 資料來源與量 | 商品 17 項（原有 seed 加上 verbum 搬來的 15 項，見 verbum-15-products.patch）、門市庫存、訂單、點數；FAQ 要新建，初稿 23 題改寫自 verbum-wedding 的常見問題、專欄文章與商城說明（見 chatbot-faq-draft.md）。資料量小，不需要 RAG | `lib/data/seed.ts`、`supabase/migrations/*` | 高 |
| 是否要執行動作 | 只要**查詢**（商品、庫存、我的訂單、點數）；不下單、不改單、不退款 | 使用者決定（AI功能討論串） | 高 |
| 介面 | 網站右下角浮動客服鈕＋對話框，手機是主要情境；角色沿用 verbum「小約」邱比特 | 使用者決定；`app/layout.tsx` 已是響應式網站 | 高 |
| 轉真人 | 12-23 改為示意：@609gshdb 是聖言之約 VERBUM 的帳號，喜宴好味不連過去；所有 LINE 連結開站內 `/line-demo` 示意畫面，有自己的帳號後改 `lib/content/site.ts` | 使用者決定 | 高 |
| 預算 | 第一版**只用免費做法**（Tier 0，不呼叫模型） | 使用者決定 | 高 |
| 技術堆疊 | Next.js 15.5、React 19、TypeScript、Supabase、zod、vitest、Playwright；部署 Vercel；沒設 Supabase 時有記憶體展示模式 | `package.json`、`docs/ARCHITECTURE.md`、`lib/data/index.ts` | 高 |

沿用原則：prompt 第 0 節要求現有專案沿用原本語言，所以**不用 Python**，router 與工具寫成 Next.js 伺服器端的 TypeScript 函式。資料直接讀自己的資料庫，**不需要爬蟲**。

---

## 2. 典型問題分類表

Tier 0 = 一般函式（關鍵字、regex、查表、查資料庫），Tier 1–3 = 模型。第一版全部走 Tier 0 或轉真人。

| # | 典型問題 | 處理 | 第一版做法 | 為什麼可以／不能只用函式 |
| :- | :--- | :--- | :--- | :--- |
| 1 | 你好／在嗎 | Tier 0 | 固定問候＋快捷按鈕 | 固定句型，關鍵字即可 |
| 2 | 門市在哪、幾點開 | Tier 0 | FAQ 表 | 答案固定 |
| 3 | 可以宅配嗎 | Tier 0 | FAQ：目前只提供門市自取 | 答案固定 |
| 4 | 怎麼付款、轉帳帳號 | Tier 0 | FAQ＋說明轉帳資訊在訂單付款頁 | 答案固定；帳號不由 AI 生成，避免出錯 |
| 5 | 轉帳後多久確認、保留多久 | Tier 0 | FAQ：保留 24 小時 | 規則固定（`lib/orders/pricing.ts`） |
| 6 | 佛跳牆多少錢／幾人份 | Tier 0 | 比對菜名 → 查 `products` → 套模板 | 菜名是有限清單，查表即可 |
| 7 | 有沒有含蝦／過敏原 | Tier 0 | 比對菜名＋「過敏」→ 查 `allergens` | 欄位固定；必須百分之百正確，不能讓模型猜 |
| 8 | 怎麼加熱、可以放多久 | Tier 0 | 查 `heating`、`storage`、`shelf_life_days` | 欄位固定 |
| 9 | 還有貨嗎 | Tier 0 | 查門市可售量 | 數字必須正確，查資料庫 |
| 10 | 我的訂單到哪了 | Tier 0 | 需登入；查本人最近訂單狀態 | 狀態是固定列舉，套模板；未登入就引導登入（22.6） |
| 11 | 訂單 B2026… 狀態 | Tier 0 | regex 抓訂單編號 → 查本人訂單 | 格式固定，regex 即可 |
| 12 | 我有多少點數、怎麼用 | Tier 0 | 查點數＋FAQ 規則 | 數字與規則固定 |
| 13 | 推薦一下、送禮選什麼 | Tier 0（第一版） | 列熱門商品與分類連結 | 第一版用固定排序；問法多樣時第二版才交給模型 |
| 14 | 10 個人預算 3,000 買什麼 | Tier 0（第一版）→ Tier 2 候選 | 抽出人數、預算數字，用函式算出組合 | 數字計算本來就該由函式做；口語抽參數失敗時第二版才用模型 |
| 15 | 佛跳牆跟魚翅羹差在哪 | Tier 0（第一版）→ Tier 2 候選 | 並列兩道菜的欄位 | 並列欄位可用模板；要寫成自然比較時才需要模型 |
| 16 | 東西壞了／要退款／客訴 | 轉真人 | 顯示 LINE 連結，對話標記待跟進 | 涉及金錢與責任，不交給 AI |
| 17 | 我要大量訂購／議價 | 轉真人 | 同上 | 需要人工報價 |
| 18 | 找真人／客服 | 轉真人 | 同上 | 使用者明確要求 |
| 19 | 看不懂的問題 | 轉真人 | 先給快捷按鈕；同一題追問 2 次就轉真人 | 第一版不猜；記錄下來作為第二版的依據 |
| 20 | 拍標籤問加熱方式（階段 5） | Tier 0 | OCR 讀出菜名後走 #8 | 只要讀文字，不需要視覺模型 |

---

## 3. 選定的起始層級

- **層級：L0（規則／FAQ 比對）＋直接查資料庫的函式，Tier 0。**
- 理由：
  1. 問題範圍窄（17 項商品、固定的取貨與付款規則），20 種典型問題全部能用函式回答。
  2. 金額、庫存、過敏原必須百分之百正確，函式比模型可靠，也能寫單元測試。
  3. 使用者要求第一版免費，L0 成本是 0。
  4. 不做 RAG：資料量很小；不做 MCP：只有單一 app。
  5. 升到 L1／L2 的條件：用第一版對話紀錄證明「轉真人或看不懂」的比例過高（例如超過 20%），並附例子，再用升級提議範本提出。

---

## 4. 架構（對應 prompt 第 6 節）

```
lib/chat/
  config.ts          # tier → 模型對應、上限（第一版只有 Tier 0）
  router.ts          # 規則分級：關鍵字、regex、訂單編號、追問次數
  intents/           # 每個意圖一個檔：faq、product、stock、order、points、handoff
  tools/             # 查商品、查 FAQ、查我的訂單、查點數（唯讀）
  security/          # 只查本人資料、遮罩個資、限流
  observability/     # 每輪寫入 chat_messages：tier、意圖、延遲、是否轉真人
app/api/chat/route.ts
components/features/chat/  # 浮動鈕、對話框、小約頭像
app/admin/chat/      # 22.10 客服紀錄、待跟進（FAQ 本身改在 lib/content/faq.ts）
```

- 紀錄：Vercel 無伺服器環境不能寫 JSON lines 檔，改寫 Supabase 的 `chat_messages` 表。
- 展示模式：沒設 Supabase 時，用 `lib/data/memory.ts` 一樣能聊天。
- 小約圖檔從 verbum-wedding `public/brand/cupid-avatar-*.png` 複製。

## 5. 資料庫變更（階段 1 需要 migration）

- ~~`faqs`~~：第一版不建表。FAQ 和網站 /faq 頁共用 `lib/content/faq.ts`，只維護一份；比對用的關鍵字在 `lib/chat/faq-match.ts`。
- `chat_sessions`、`chat_messages`：對話與每輪紀錄，含 `needs_followup`（待跟進）、`tier`、`intent`、`latency_ms`。
- RLS：會員只看得到自己的對話；FAQ 公開可讀、只有管理者可改。
- 依專案規則：先 dry-run，再正式執行，PR 寫明「migration 已執行」。

## 6. LLM 供應商與每月成本

| 階段 | 供應商 | 預估每月成本 |
| :--- | :--- | :--- |
| 階段 1（規則版） | 不用 | 0 |
| 階段 2 之後 | 到階段 2 再決定（prompt 建議先用免費額度） | 到時查官方定價頁再估 |

## 7. 交付方式

- 一次一個階段，做完用回報範本 B 回報，等使用者同意再往下。
- Claude 無法推送到 rex941028/banquet-meal-omo，改動做成 patch，由使用者從自己電腦推送。

---

## 9. 第一版實作結果（2026-12-19）

基底：#74（feat/rules-refunds），往下疊在 #73、#69、#68、#67 上。

| 階段 | 做了什麼 | 主要檔案 |
| :--- | :--- | :--- |
| 1 規則路由 | 依序比對：指令注入 → 客訴／要求真人 → 問候 → 訂單編號或訂單字詞 → 我的點數 → 推薦配菜 → 菜名 → FAQ → 答不出來。全部 Tier 0 | `lib/chat/router.ts`、`normalize.ts`、`faq-match.ts` |
| 2 查詢工具 | 菜名比對（最長共同子字串＋別名）後回答價格、份量、加熱、保存、過敏原、成分、營養、庫存；依人數與預算配湯品、主菜、主食；查本人訂單與點數。全部唯讀 | `products.ts`、`recommend.ts`、`router.ts` |
| 3 安全 | 只查登入者本人資料，別人的訂單編號一律回「找不到」；輸入上限 300 字；每位訪客每分鐘 20 則；擋下改寫指令的訊息；紀錄前遮罩電話、Email、身分證、帳號；`log_chat_turn` 只開放 service role，公開的 anon key 不能直接寫紀錄、繞過限流 | `security.ts`、`app/api/chat/route.ts` |
| 4 介面 | 每個前台頁右下角「問小約」，手機在底部導覽列上方、商品頁再往上避開加入購物車；購物車與結帳頁不顯示。對話保存在分頁的 sessionStorage | `components/features/chat/chat-widget.tsx`、`public/brand/cupid-avatar-*` |
| 5 圖片輸入 | 只做轉帳截圖：tesseract.js 在使用者瀏覽器辨識（繁中＋英文），只送出文字；伺服器讀出金額與末五碼，對本人待轉帳訂單，不改任何狀態 | `receipt.ts`、`chat-widget.tsx` |
| 6 紀錄與觀察 | `chat_turns` 表每輪一列（意圖、層級、待跟進、延遲）；後台「AI 客服紀錄」看統計、待跟進、最近對話，按「已處理」結案；答不出來＋轉真人超過 20%（且至少 50 則）時提示考慮加模型 | `supabase/migrations/20261219070000_chat_turns.sql`、`app/admin/chat/page.tsx`、`lib/chat/stats.ts` |

和第 4、5 節不同的地方：
- 不建 `faqs` 表，理由見第 5 節。22.4「維護知識庫」第一版是改 `lib/content/faq.ts` 開 PR。
- 不分 `chat_sessions`／`chat_messages`，改成一張 `chat_turns`，每列是一問一答，`session_id` 由瀏覽器產生。
- 後台選單的「AI 客服紀錄」只在桌機顯示：手機上第五個選項會讓選單換行，連帶讓既有的訂單頁 E2E 點不到「確認入帳」。手機要看紀錄請直接開 `/admin/chat`。

升級到 Tier 1–2 的條件不變：用 `/admin/chat` 的統計證明答不出來的比例偏高，並附實際問題，再提出升級提議。
