# 喜宴好味唯讀 MCP 伺服器（22.13）

讓 AI 助理（Claude Desktop、Claude Code 等支援 MCP 的工具）直接查店裡的營運數字，用白話問「這個月賣最好的是什麼」「哪些批號快到期」「小約最常答不出來什麼」。

- 位置：`/api/mcp`（Streamable HTTP、無狀態、JSON 回應），程式在 `lib/mcp/`。
- 數字和後台「數據分析」（補充 US-13）、`/api/analytics/v1` 用同一套算法（`lib/analytics/`），不會兩邊對不上。
- **只讀**：六個工具都標記 `readOnlyHint`，沒有任何下單、改庫存、改訂單的功能。
- **個資**：只回彙總數字，沒有顧客姓名、電話、訂單編號；客服問題沿用小約的遮罩。
- **權限**：`Authorization: Bearer <MCP_TOKEN>`，沒設定 `MCP_TOKEN` 時一律 401。和統計 API 一樣用 service role 讀（MCP 客戶端沒有登入身分）。
- 展示模式：銷售數字含 `lib/analytics/demo-history.ts` 的 120 天示範訂單（回傳 `sample: true`），客服紀錄含 `lib/data/demo-chat.ts` 的兩週示範對話。
- 正式模式：`chat_summary` 只回待跟進筆數（完整客服紀錄受 RLS 保護，只在後台看）。

## 工具

| 工具 | 回答什麼 |
|------|---------|
| `sales_report` | 7／30／90 天或自訂區間的營收、訂單、客單價、前期比較、每日營收、熱銷、分類、新舊客、庫存天數、到期批號、滯銷、取貨／取消／退貨率、點數 |
| `kpi_cards` | 各 KPI 實際值、目標、是否達標 |
| `today_alerts` | 今天要處理的事：低庫存、快到期、待退款、待跟進客服 |
| `bought_together` | 常一起買的商品組合 |
| `list_products` | 商品分類、售價、份量、過敏原、是否上架、批號總數量 |
| `chat_summary` | 小約各意圖筆數、答不出來比例、是否超過 20% 升級門檻、最常答不出來的問題、待跟進 |

## 本機連線（Windows PowerShell）

```powershell
$env:DATA_MODE="demo"; $env:MCP_TOKEN="自己取一個長一點的字串"
npm run build
npx next start -p 3200
```

Claude Code（另開一個視窗）：

```powershell
claude mcp add --transport http banquet http://localhost:3200/api/mcp --header "Authorization: Bearer 同上的字串"
```

Claude Desktop：設定 → 開發者 → 編輯設定檔（`claude_desktop_config.json`），加入下面這段後重開。Windows 上參數不能有空白，所以通行碼放在 `env`：

```json
{
  "mcpServers": {
    "banquet": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:3200/api/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Bearer 同上的字串" }
    }
  }
}
```

可以試問：「最近 30 天營收多少？跟前一期比呢？」「哪些商品常被一起買，適合做成組合？」「今天有什麼要處理？」「小約最常答不出來的問題是什麼，需要升級到付費模型嗎？」
