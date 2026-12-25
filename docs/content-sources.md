# 網站內容來源

網站上的門市、品牌與交通資訊來自下列資料。改內容時請同步更新這份清單。

| 內容 | 放在哪 | 來源 |
| --- | --- | --- |
| 新莊創始店地址、捷運、公車、開車 | `lib/content/site.ts`、`lib/content/faq.ts` | 輔仁大學官方簡介 <https://www.fju.edu.tw/file/upload/Intro_CH.pdf>（地址 242062 新北市新莊區中正路 510 號；捷運輔大站 1 號出口；公車與五股交流道） |
| 台北忠孝館、台中西屯館地址與營業時間 | `lib/content/site.ts`（`OTHER_BRANCHES`） | verbum-wedding `db/seeds/data-seed/data-seed-schema-mapping.json` 的 `authoritative_facts` |
| 品牌介紹、創立故事 | `app/(shop)/about/page.tsx` | verbum-wedding `db/seeds/site_contents_brand.sql` |
| 常見問題 | `lib/content/faq.ts` | 聊天機器人 FAQ 草稿（AI 功能端） |
| 專欄文章 | `lib/content/columns.ts` | 專欄文章草稿 |
| 新莊創始店店面照片 | `public/stores/xinzhuang.jpg`、`components/common/store-photo.tsx` | 使用者以 Gemini 生成（2026-12-21），虛構店面；網站上標「示意圖」 |
| 品牌故事插圖（首頁品牌卡、/about 第 1–3 段） | `public/brand/{family-table,courtyard-wedding,banquet-hall,kitchen-packing}.jpg`、`components/common/brand-photo.tsx` | 使用者以 Gemini 生成（2026-12-21），虛構場景；網站上標「示意圖」 |
| 頁面插圖（首頁三步驟、年節預購、顧客評價、登入） | `public/brand/{step-browse,step-pay,step-pickup,preorder-table,family-meal,gift-box}.jpg`、`components/common/brand-photo.tsx` | 使用者以 Gemini 生成（2026-12-21），虛構場景；網站上標「示意圖」 |
| 八寶丸商品照 | `public/products/ec-mt-006.jpg` | 使用者以 Gemini 生成（2026-12-21），取代原本誤用的雞捲圖 |
| 8 張商品照（三道湯、兩款火鍋、三款禮盒） | `public/products/` 下同名 `.jpg` | Unsplash License（可免費使用），從 verbum-wedding `docs/demo-assets/img/` 複製，不再連到 verbum 的 Supabase：`ec-sp-001` <https://unsplash.com/photos/OPeL-54iYOU>、`ec-sp-002` <https://unsplash.com/photos/bzsXHiw6O6g>、`ec-sp-003` <https://unsplash.com/photos/tHd2eKds0pE>、`ec-hotpot-001` <https://unsplash.com/photos/R_eO1SjCm2Q>、`ec-hotpot-002` <https://unsplash.com/photos/muV_8wy4mzw>、`ec-bakery-001` <https://unsplash.com/photos/sweetheart-cakes-with-sesame-seeds-CHroprbCDb8>、`ec-bakery-002` <https://unsplash.com/photos/Yh1jarxw468>、`ec-bakery-003` <https://unsplash.com/photos/white-square-biscuits-on-white-surface-dIPyuerpI38> |

## 注意
- 聖言之約 VERBUM 與新莊創始店是課程專題虛構的店，營業時間沿用其他兩館，網站上標「示意」。
- 匯款帳號不放在程式碼，用環境變數 `TRANSFER_BANK`、`TRANSFER_ACCOUNT` 設定；沒設定時顯示佔位文字。
