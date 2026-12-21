-- Demo seed for local development (npx supabase db reset). Illustrative data
-- only; keep in sync with lib/data/seed.ts. Never run against production.

insert into public.locations (id, type, name) values
  ('wh-main', 'warehouse', '中央冷凍倉'),
  ('st-hall', 'store', '會館門市冷凍櫃');

insert into public.products (id, slug, name, category, description, price, servings, net_weight_g, ingredients, allergens, storage, shelf_life_days, heating, tone, status, is_active) values
  ('11111111-0000-4000-8000-000000000002', 'hong-xun-mi-gao', '紅蟳米糕', '主食', '整隻紅蟳鋪在油飯上蒸透，米粒吸滿蟹膏香。', 880, '4 人份', 1200,
   '{糯米,紅蟳,香菇,蝦米,油蔥酥,醬油}', '{甲殼類,大豆}', '冷凍 −18°C 以下保存', 180,
   '{"不需解凍，連盤放入電鍋","外鍋加 2 杯水蒸至開關跳起","燜 5 分鐘後開蓋"}', '#A0522D', 'ready', true),
  ('11111111-0000-4000-8000-000000000003', 'dong-po-rou', '東坡肉', '主菜', '五花肉滷到筷子一夾就開，醬汁可以拌兩碗飯。', 520, '4 人份', 800,
   '{豬五花,醬油,冰糖,紹興酒,蔥,薑}', '{大豆,小麥}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 8 小時","連汁倒入鍋中小火加熱 8 分鐘","翻面再加熱 3 分鐘"}', '#6E3A26', 'ready', true),
  ('11111111-0000-4000-8000-000000000005', 'wu-liu-ju', '五柳枝', '主菜', '炸魚淋上五色蔬菜糖醋醬，宴席上的壓軸魚料理。', 760, '4 人份', null,
   '{鱸魚,紅蘿蔔,木耳,洋蔥,青椒,糖醋醬}', '{魚類}', '', null, '{}', '#9A4A2C', 'draft', false);

insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('lot-4', '11111111-0000-4000-8000-000000000002', 'wh-main', 'HXM-A01', current_date + 150, 9),
  ('lot-5', '11111111-0000-4000-8000-000000000002', 'st-hall', 'HXM-S01', current_date + 120, 3),
  ('lot-6', '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-A01', current_date + 150, 1),
  ('lot-7', '11111111-0000-4000-8000-000000000003', 'st-hall', 'DPR-S01', current_date + 140, 1);

-- 聖言之約 Verbum 的 15 個食品商品，從 verbum-wedding 搬來；內容與 lib/data/catalog-seed.ts 相同。
-- 營養標示是同類商品的參考值（來源見 docs/nutrition-sources.md），不是檢驗數據；照片沿用 verbum-wedding 商城的示意照片，沒有照片的維持色塊。
insert into public.products (id, slug, name, category, description, price, servings, net_weight_g, ingredients, allergens, storage, shelf_life_days, heating, nutrition, tone, image_url, status, is_active, created_at) values
  ('11111111-0000-4000-8000-000000000101', 'ec-sp-001', '雪中送炭・溫補花膠雞湯', '湯品',
   '適合冬天進補、年節圍爐，或當作伴手禮送給親友。

湯頭以土雞熬成，加入老薑與紅棗，口味溫潤不燥，花膠燉得軟糯、帶膠質。

主要用料：花膠（魚膠）、土雞、老薑、紅棗。

一包約 1,200 公克，約 4 人份，內含花膠、雞湯、薑、紅棗，冷凍保存 180 天。

不用退冰，隔水加熱 15 分鐘或微波 5 分鐘即可上桌；喜歡濃一點可以小火多煮幾分鐘。',
   880, '約 4 人份', 1200,
   array['雞湯（水、土雞）','花膠（魚膠）','老薑','紅棗','米酒','鹽']::text[], array['魚類']::text[], '冷凍 −18°C 以下保存', 180,
   array['隔水加熱 15 分鐘','微波 5 分鐘']::text[],
   '每 100 公克：熱量 120.9 大卡、蛋白質 11.2 公克、脂肪 8.1 公克、飽和脂肪 2 公克、反式脂肪 未標示、碳水化合物 0.8 公克、糖 0 公克、鈉 162 毫克（參考值，來源：同類市售商品 鯉魚 富貴蔘煲雞湯；非本商品檢驗數據）',
   '#8E3B2A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/soup-chicken.jpg', 'ready', true, now() + interval '1 second'),
  ('11111111-0000-4000-8000-000000000102', 'ec-sp-002', '黑蒜暖身・黑蒜頭燉跑山雞湯', '湯品',
   '適合天冷時暖身，也適合家常晚餐加一道湯。

黑蒜帶著溫和的甘甜，與土雞一起燉煮，湯色深、味道醇厚；枸杞與黨參讓湯頭更有層次。

主要用料：黑蒜、土雞、枸杞、黨參。

一包約 1,200 公克，約 4 人份，內含黑蒜、雞湯、枸杞、黨參，冷凍保存 180 天。

不用退冰，隔水加熱 15 分鐘或微波 5 分鐘即可。',
   680, '約 4 人份', 1200,
   array['雞湯（水、土雞）','黑蒜','枸杞','黨參','米酒','鹽']::text[], array['無']::text[], '冷凍 −18°C 以下保存', 180,
   array['隔水加熱 15 分鐘','微波 5 分鐘']::text[],
   '每 100 公克：熱量 120.9 大卡、蛋白質 11.2 公克、脂肪 8.1 公克、飽和脂肪 2 公克、反式脂肪 未標示、碳水化合物 0.8 公克、糖 0 公克、鈉 162 毫克（參考值，來源：同類市售商品 鯉魚 富貴蔘煲雞湯；非本商品檢驗數據）',
   '#8E3B2A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/soup-garlic.jpg', 'ready', true, now() + interval '2 second'),
  ('11111111-0000-4000-8000-000000000103', 'ec-sp-003', '瑤池玉露・招牌魚翅羹', '湯品',
   '宴席上的經典羹湯，適合年菜、壽宴或家中請客時端上桌。

羹湯濃稠滑順，魚翅與蟹肉口感分明，香菇與竹筍帶出鮮味。

主要用料：魚翅、蟹肉、香菇、竹筍。

一包約 1,500 公克，約 6 人份，內含魚翅、蟹肉、香菇、竹筍，冷凍保存 150 天。

不用退冰，隔水加熱 15 分鐘，攪拌均勻後即可上桌。',
   1280, '約 6 人份', 1500,
   array['高湯（水、雞骨）','魚翅','蟹肉','香菇','竹筍','樹薯澱粉','鹽','白胡椒']::text[], array['甲殼類','魚類']::text[], '冷凍 −18°C 以下保存', 150,
   array['隔水加熱 15 分鐘']::text[],
   '每 100 公克：熱量 41.6 大卡、蛋白質 2.2 公克、脂肪 1.6 公克、飽和脂肪 0.5 公克、反式脂肪 0 公克、碳水化合物 4.6 公克、糖 0.9 公克、鈉 379.1 毫克（參考值，來源：同類市售商品 豪氣食堂 芙蓉富貴海鮮羹；非本商品檢驗數據）',
   '#8E3B2A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/soup-thick.jpg', 'ready', true, now() + interval '3 second'),
  ('11111111-0000-4000-8000-000000000104', 'ec-sp-004', '佛光普照・頂級佛跳牆', '湯品',
   '年菜桌上的主角，適合除夕圍爐、尾牙春酒或宴客。

多種食材一起燉煮，湯頭濃郁，鮑魚、干貝、花膠各有口感，栗子帶出自然的甜味。

主要用料：鮑魚、干貝、花膠（魚膠）、栗子。

一甕約 2,500 公克，約 8 人份，冷凍保存 180 天。

不用退冰，隔水加熱 20 分鐘，讓湯料熱透再上桌。',
   2680, '約 8 人份', 2500,
   array['高湯（水、雞骨、豬骨）','鮑魚','干貝','花膠（魚膠）','栗子','芋頭','香菇','炸豆皮（大豆）','米酒','冰糖','鹽']::text[], array['堅果類','大豆','魚類']::text[], '冷凍 −18°C 以下保存', 180,
   array['隔水加熱 20 分鐘']::text[],
   '每 100 公克：熱量 75.7 大卡、蛋白質 4.8 公克、脂肪 3.7 公克、飽和脂肪 1.3 公克、反式脂肪 0 公克、碳水化合物 5.8 公克、糖 0.6 公克、鈉 173.2 毫克（參考值，來源：同類市售商品 老協珍 經典海參佛跳牆；非本商品檢驗數據）',
   '#8E3B2A', '/products/ec-sp-004.jpg', 'ready', true, now() + interval '4 second'),
  ('11111111-0000-4000-8000-000000000105', 'ec-mt-001', '步步高升・筍乾中封肉', '主菜',
   '台灣辦桌常見的吉祥菜，名字取「步步高升」的好彩頭，適合年菜與家宴。

五花肉滷得軟嫩入味，筍乾吸飽滷汁，鹹甜適中，很下飯。

主要用料：五花肉、筍乾、醬油、冰糖。

一盒約 800 公克，約 4 人份，冷凍保存 120 天。

微波 6 分鐘或電鍋蒸 10 分鐘即可；配白飯最對味。',
   580, '約 4 人份', 800,
   array['豬五花肉','筍乾','醬油（黑豆、水、鹽）','冰糖','米酒','蒜頭']::text[], array['大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['微波 6 分鐘','電鍋蒸 10 分鐘']::text[],
   '每 100 公克：熱量 243.4 大卡、蛋白質 13.4 公克、脂肪 19 公克、飽和脂肪 7.1 公克、反式脂肪 0 公克、碳水化合物 4.7 公克、糖 0.3 公克、鈉 701 毫克（參考值，來源：同類市售商品 好客媽媽 客家爌肉；非本商品檢驗數據）',
   '#6E3A26', '/products/ec-mt-001.jpg', 'ready', true, now() + interval '5 second'),
  ('11111111-0000-4000-8000-000000000106', 'ec-mt-002', '團圓滿堂・紅燒獅子頭', '主菜',
   '取「團圓滿堂」的意思，適合年夜飯與家族聚餐。

肉丸加入荸薺，口感鬆軟中帶一點脆，與白菜一起紅燒，湯汁鮮甜。

主要用料：豬絞肉、荸薺、大白菜、醬油。

一盒約 900 公克，4 顆獅子頭與白菜湯汁，約 4 人份，冷凍保存 120 天。

微波 6 分鐘或電鍋蒸 10 分鐘即可上桌。',
   480, '約 4 人份', 900,
   array['豬絞肉','大白菜','荸薺','醬油（黑豆、水、鹽）','雞蛋','麵包粉（小麥）','蔥','薑','米酒','鹽','白胡椒']::text[], array['蛋','含麩質之穀物','大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['微波 6 分鐘','電鍋蒸 10 分鐘']::text[],
   '每 100 公克：熱量 75.3 大卡、蛋白質 5.4 公克、脂肪 4.9 公克、飽和脂肪 1.6 公克、反式脂肪 0 公克、碳水化合物 2.4 公克、糖 2.1 公克、鈉 362 毫克（參考值，來源：同類市售商品 永豐餘生技 紅燒獅子頭；非本商品檢驗數據）',
   '#6E3A26', '/products/ec-mt-002.jpg', 'ready', true, now() + interval '6 second'),
  ('11111111-0000-4000-8000-000000000107', 'ec-mt-003', '富貴呈祥・紅燒蹄膀', '主菜',
   '宴席上的大菜，取「富貴呈祥」的好意頭，適合年菜、壽宴與請客。

蹄膀以冰糖、桂皮、八角紅燒，外皮軟彈、肉質酥爛，醬汁濃郁。

主要用料：豬蹄膀、冰糖、桂皮、八角。

一盒約 1,400 公克，整塊蹄膀與醬汁，約 6 人份，冷凍保存 120 天。

電鍋蒸 15 分鐘，熱透後即可上桌；醬汁可以拌飯。',
   780, '約 6 人份', 1400,
   array['豬蹄膀','醬油（黑豆、水、鹽）','冰糖','米酒','桂皮','八角','蔥','薑']::text[], array['大豆','使用亞硫酸鹽者']::text[], '冷凍 −18°C 以下保存', 120,
   array['電鍋蒸 15 分鐘']::text[],
   '每 100 公克：熱量 223 大卡、蛋白質 24.8 公克、脂肪 13 公克、飽和脂肪 4.2 公克、反式脂肪 0 公克、碳水化合物 1.7 公克、糖 1.2 公克、鈉 575.2 毫克（參考值，來源：同類市售商品 老協珍 冰糖蹄膀；非本商品檢驗數據）',
   '#6E3A26', '/products/ec-mt-003.jpg', 'ready', true, now() + interval '7 second'),
  ('11111111-0000-4000-8000-000000000108', 'ec-rc-001', '早生貴子・干貝櫻花蝦迷你粽', '主食',
   '取「早生貴子」的祝福，適合婚禮回禮、新居或送給新婚親友。

小巧的迷你粽，干貝與櫻花蝦帶來海味，栗子增添香甜。

主要用料：長糯米、干貝、櫻花蝦、栗子。

一盒 10 顆，每顆約 60 公克，約 5 人份，冷凍保存 90 天。

微波 3 分鐘或電鍋蒸 8 分鐘即可。',
   420, '約 5 人份', 600,
   array['長糯米','豬肉','干貝','櫻花蝦','栗子','香菇','醬油（黑豆、水、鹽）','油蔥酥（紅蔥頭、豬油）','鹽','白胡椒']::text[], array['甲殼類','堅果類','大豆']::text[], '冷凍 −18°C 以下保存', 90,
   array['微波 3 分鐘','電鍋蒸 8 分鐘']::text[],
   '每 100 公克：熱量 235 大卡、蛋白質 8.2 公克、脂肪 8.8 公克、飽和脂肪 3.3 公克、反式脂肪 未標示、碳水化合物 30.7 公克、糖 未標示、鈉 343 毫克（參考值，來源：衛福部食品營養成分資料庫；非本商品檢驗數據）',
   '#A0522D', '/products/ec-rc-001.jpg', 'ready', true, now() + interval '8 second'),
  ('11111111-0000-4000-8000-000000000109', 'ec-rc-002', '珠圓玉潤・招牌油飯', '主食',
   '滿月、彌月與喜慶常見的傳統油飯，也適合平日當一餐。

糯米粒粒分明，香菇、蝦米與豬肉拌炒得香氣十足。

主要用料：長糯米、香菇、蝦米、豬後腿肉。

一盒約 800 公克，約 4 人份，冷凍保存 90 天。

微波 3 分鐘即可；想要口感更Q，可以用電鍋蒸到熱透。',
   320, '約 4 人份', 800,
   array['長糯米','豬後腿肉','香菇','蝦米','醬油（黑豆、水、鹽）','油蔥酥（紅蔥頭、豬油）','米酒','白胡椒']::text[], array['甲殼類','大豆']::text[], '冷凍 −18°C 以下保存', 90,
   array['微波 3 分鐘']::text[],
   '每 100 公克：熱量 214.2 大卡、蛋白質 8.7 公克、脂肪 5.4 公克、飽和脂肪 2.2 公克、反式脂肪 0 公克、碳水化合物 32.7 公克、糖 1.1 公克、鈉 396.2 毫克（參考值，來源：同類市售商品 老協珍 櫻花蝦干貝王子油飯；非本商品檢驗數據）',
   '#A0522D', '/products/ec-rc-002.jpg', 'ready', true, now() + interval '9 second'),
  ('11111111-0000-4000-8000-000000000110', 'ec-rc-003', '荷香入米・荷香糯米飯', '主食',
   '適合家常餐桌，也適合節慶時多準備一道主食。

糯米用荷葉包裹蒸製，帶著淡淡的荷葉清香，臘肉鹹香、栗子鬆甜。

主要用料：長糯米、臘肉、栗子、荷葉。

一盒 4 包，每包約 200 公克，約 4 人份，冷凍保存 90 天。

電鍋蒸 10 分鐘，打開荷葉即可享用（荷葉不可食用）。',
   360, '約 4 人份', 800,
   array['長糯米','臘肉','栗子','香菇','醬油（黑豆、水、鹽）','油蔥酥（紅蔥頭、豬油）','白胡椒；外包荷葉（不可食用）']::text[], array['堅果類','大豆']::text[], '冷凍 −18°C 以下保存', 90,
   array['電鍋蒸 10 分鐘']::text[],
   '每 100 公克：熱量 268.3 大卡、蛋白質 9.3 公克、脂肪 9.3 公克、飽和脂肪 1.4 公克、反式脂肪 0 公克、碳水化合物 36.9 公克、糖 1.5 公克、鈉 307 毫克（參考值，來源：同類市售商品 鯉魚 瑤柱櫻花蝦烏魚子米糕；非本商品檢驗數據）',
   '#A0522D', '/products/ec-rc-003.jpg', 'ready', true, now() + interval '10 second'),
  ('11111111-0000-4000-8000-000000000111', 'ec-hotpot-001', '圍爐守歲・御膳漢方薑母鴨', '火鍋',
   '冬天圍爐的首選，適合除夕夜、家人朋友聚會。

黑麻油與老薑爆香，加入米酒與漢方藥材燉煮鴨肉，湯頭溫熱香醇，另附魚餃。

主要用料：鴨肉、老薑、黑麻油、米酒、漢方藥材包、魚餃。

一組約 2,000 公克，約 4 人份，冷凍保存 180 天。

倒入鍋中直接加熱至沸騰即可；可以另外加入高麗菜、豆腐或麵線一起煮。',
   1180, '約 4 人份', 2000,
   array['鴨肉','水','老薑','黑麻油','米酒','魚餃（魚漿、豬肉、大豆蛋白）','漢方藥材（當歸、川芎、枸杞、紅棗、黃耆）','鹽']::text[], array['芝麻','大豆','魚類']::text[], '冷凍 −18°C 以下保存', 180,
   array['直接加熱至沸騰']::text[],
   '每 100 公克：熱量 60.1 大卡、蛋白質 6.5 公克、脂肪 3.7 公克、飽和脂肪 1.2 公克、反式脂肪 0 公克、碳水化合物 0.2 公克、糖 0 公克、鈉 222 毫克（參考值，來源：同類市售商品 台亞 薑母鴨；非本商品檢驗數據）',
   '#7A2E22', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/duck-pot.jpg', 'ready', true, now() + interval '11 second'),
  ('11111111-0000-4000-8000-000000000112', 'ec-hotpot-002', '團圓暖鍋・經典火鍋湯底＋湯圓', '火鍋',
   '取「團圓」之意，適合年夜飯圍爐、家庭聚餐。

一組包含火鍋湯底、紅白小湯圓與沾醬，在家就能準備一鍋熱騰騰的火鍋。

主要用料：火鍋湯底、紅白小湯圓、沾醬包。

一組約 2,000 公克，約 4 人份，冷凍保存 150 天。

湯底倒入鍋中直接加熱至沸騰，再放入喜歡的肉片與蔬菜；湯圓煮到浮起即可。',
   680, '約 4 人份', 2000,
   array['火鍋湯底（水、豬骨、雞骨、鮮奶、高麗菜、洋蔥、鹽）','紅白小湯圓（糯米粉、水、甜菜根粉）','沾醬包（蔥、蒜、辣椒、白醋、糖、鹽）']::text[], array['牛奶及乳製品']::text[], '冷凍 −18°C 以下保存', 150,
   array['直接加熱至沸騰']::text[],
   '每 100 公克：熱量 28.3 大卡、蛋白質 2.5 公克、脂肪 0.7 公克、飽和脂肪 0.1 公克、反式脂肪 0 公克、碳水化合物 3 公克、糖 0 公克、鈉 63 毫克（參考值，來源：同類市售商品 永豐餘生技 豬大骨高湯；非本商品檢驗數據）',
   '#7A2E22', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/hotpot.jpg', 'ready', true, now() + interval '12 second'),
  ('11111111-0000-4000-8000-000000000113', 'ec-bakery-001', '花好月圓・柚香流心酥禮盒（8入）', '禮盒',
   '中秋送禮、拜訪親友的伴手禮。

金黃酥皮包著柚子餡與奶黃流心，切開時內餡緩緩流出，帶著清爽的柚香。

主要用料：柚子餡、奶黃流心餡、酥皮。

一盒 8 入，每入約 55 公克，常溫保存 21 天。

開盒即可食用；用烤箱回溫 3 分鐘，酥皮會更酥、流心更柔軟。',
   580, '8 入', 440,
   array['麵粉（小麥）','柚子餡（白鳳豆、糖、柚子皮）','奶黃流心餡（鹹蛋黃、奶油、鮮奶、糖）','奶油','雞蛋','糖','鹽']::text[], array['牛奶及乳製品','蛋','含麩質之穀物']::text[], '常溫保存，避免高溫潮濕與陽光直射', 21,
   array['免加熱','烤箱回溫 3 分鐘']::text[],
   '每 100 公克：熱量 484 大卡、蛋白質 4.2 公克、脂肪 24.4 公克、飽和脂肪 14.4 公克、反式脂肪 0.21 公克、碳水化合物 62 公克、糖 20.2 公克、鈉 59 毫克（參考值，來源：衛福部食品營養成分資料庫；非本商品檢驗數據）',
   '#B07A3A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/pastry-sesame.jpg', 'ready', true, now() + interval '13 second'),
  ('11111111-0000-4000-8000-000000000114', 'ec-bakery-002', '月滿人團圓・特製精緻月餅禮盒（6入）', '禮盒',
   '中秋節送禮、公司行號致贈客戶的月餅禮盒。

以豆沙、蓮蓉與鹹蛋黃為餡，豆沙綿密、蓮蓉香滑，鹹蛋黃帶來鹹甜平衡。

主要用料：紅豆沙、鹹蛋黃、蓮蓉、酥皮。

一盒 6 入，每入約 120 公克，常溫保存 30 天。

開盒即可食用，搭配熱茶更對味。',
   880, '6 入', 720,
   array['麵粉（小麥）','紅豆沙（紅豆、糖、植物油）','蓮蓉（蓮子、糖、植物油）','鹹蛋黃','奶油','轉化糖漿','雞蛋','鹽']::text[], array['牛奶及乳製品','蛋','含麩質之穀物']::text[], '常溫保存，避免高溫潮濕與陽光直射', 30,
   array['免加熱']::text[],
   '每 100 公克：熱量 461 大卡、蛋白質 11.4 公克、脂肪 26.4 公克、飽和脂肪 12 公克、反式脂肪 0.26 公克、碳水化合物 44.5 公克、糖 12.6 公克、鈉 196 毫克（參考值，來源：衛福部食品營養成分資料庫；非本商品檢驗數據）',
   '#B07A3A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/mooncake-tea.jpg', 'ready', true, now() + interval '14 second'),
  ('11111111-0000-4000-8000-000000000115', 'ec-bakery-003', '豆沙團圓・綠豆椪禮盒（8入）', '禮盒',
   '中秋節與年節常見的傳統糕餅，適合送禮或自己品嚐。

綠豆沙細緻綿密，包入紅蔥與滷肉燥，鹹甜交織，酥皮層層分明。

主要用料：綠豆沙、紅蔥頭、滷肉燥、酥皮。

一盒 8 入，每入約 65 公克，常溫保存 21 天。

開盒即可食用，搭配熱茶更對味。',
   520, '8 入', 520,
   array['麵粉（小麥）','綠豆沙（綠豆、糖、植物油）','滷肉燥（豬肉、醬油、紅蔥頭）','紅蔥頭','豬油','奶油','雞蛋','糖','鹽']::text[], array['牛奶及乳製品','蛋','含麩質之穀物','大豆']::text[], '常溫保存，避免高溫潮濕與陽光直射', 21,
   array['免加熱']::text[],
   '每 100 公克：熱量 394 大卡、蛋白質 6.9 公克、脂肪 15.9 公克、飽和脂肪 6.8 公克、反式脂肪 0.1 公克、碳水化合物 55.8 公克、糖 21.1 公克、鈉 14 毫克（參考值，來源：衛福部食品營養成分資料庫；非本商品檢驗數據）',
   '#B07A3A', 'https://alayjdkvhdjemadzbmkl.supabase.co/storage/v1/object/public/product-images/demo/pastry-mungbean.jpg', 'ready', true, now() + interval '15 second');

insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('lot-ec-sp-001-w', '11111111-0000-4000-8000-000000000101', 'wh-main', 'EC-SP-001-W01', current_date + 160, 500),
  ('lot-ec-sp-001-s', '11111111-0000-4000-8000-000000000101', 'st-hall', 'EC-SP-001-S01', current_date + 150, 50),
  ('lot-ec-sp-002-w', '11111111-0000-4000-8000-000000000102', 'wh-main', 'EC-SP-002-W01', current_date + 160, 400),
  ('lot-ec-sp-002-s', '11111111-0000-4000-8000-000000000102', 'st-hall', 'EC-SP-002-S01', current_date + 150, 40),
  ('lot-ec-sp-003-w', '11111111-0000-4000-8000-000000000103', 'wh-main', 'EC-SP-003-W01', current_date + 130, 300),
  ('lot-ec-sp-003-s', '11111111-0000-4000-8000-000000000103', 'st-hall', 'EC-SP-003-S01', current_date + 120, 30),
  ('lot-ec-sp-004-w', '11111111-0000-4000-8000-000000000104', 'wh-main', 'EC-SP-004-W01', current_date + 160, 200),
  ('lot-ec-sp-004-s', '11111111-0000-4000-8000-000000000104', 'st-hall', 'EC-SP-004-S01', current_date + 150, 20),
  ('lot-ec-mt-001-w', '11111111-0000-4000-8000-000000000105', 'wh-main', 'EC-MT-001-W01', current_date + 100, 350),
  ('lot-ec-mt-001-s', '11111111-0000-4000-8000-000000000105', 'st-hall', 'EC-MT-001-S01', current_date + 90, 35),
  ('lot-ec-mt-002-w', '11111111-0000-4000-8000-000000000106', 'wh-main', 'EC-MT-002-W01', current_date + 100, 300),
  ('lot-ec-mt-002-s', '11111111-0000-4000-8000-000000000106', 'st-hall', 'EC-MT-002-S01', current_date + 90, 30),
  ('lot-ec-mt-003-w', '11111111-0000-4000-8000-000000000107', 'wh-main', 'EC-MT-003-W01', current_date + 100, 250),
  ('lot-ec-mt-003-s', '11111111-0000-4000-8000-000000000107', 'st-hall', 'EC-MT-003-S01', current_date + 90, 25),
  ('lot-ec-rc-001-w', '11111111-0000-4000-8000-000000000108', 'wh-main', 'EC-RC-001-W01', current_date + 70, 600),
  ('lot-ec-rc-001-s', '11111111-0000-4000-8000-000000000108', 'st-hall', 'EC-RC-001-S01', current_date + 60, 60),
  ('lot-ec-rc-002-w', '11111111-0000-4000-8000-000000000109', 'wh-main', 'EC-RC-002-W01', current_date + 70, 600),
  ('lot-ec-rc-002-s', '11111111-0000-4000-8000-000000000109', 'st-hall', 'EC-RC-002-S01', current_date + 60, 60),
  ('lot-ec-rc-003-w', '11111111-0000-4000-8000-000000000110', 'wh-main', 'EC-RC-003-W01', current_date + 70, 600),
  ('lot-ec-rc-003-s', '11111111-0000-4000-8000-000000000110', 'st-hall', 'EC-RC-003-S01', current_date + 60, 60),
  ('lot-ec-hotpot-001-w', '11111111-0000-4000-8000-000000000111', 'wh-main', 'EC-HOTPOT-001-W01', current_date + 160, 50),
  ('lot-ec-hotpot-001-s', '11111111-0000-4000-8000-000000000111', 'st-hall', 'EC-HOTPOT-001-S01', current_date + 150, 5),
  ('lot-ec-hotpot-002-w', '11111111-0000-4000-8000-000000000112', 'wh-main', 'EC-HOTPOT-002-W01', current_date + 130, 40),
  ('lot-ec-hotpot-002-s', '11111111-0000-4000-8000-000000000112', 'st-hall', 'EC-HOTPOT-002-S01', current_date + 120, 5),
  ('lot-ec-bakery-001-w', '11111111-0000-4000-8000-000000000113', 'wh-main', 'EC-BAKERY-001-W01', current_date + 14, 60),
  ('lot-ec-bakery-001-s', '11111111-0000-4000-8000-000000000113', 'st-hall', 'EC-BAKERY-001-S01', current_date + 11, 6),
  ('lot-ec-bakery-002-w', '11111111-0000-4000-8000-000000000114', 'wh-main', 'EC-BAKERY-002-W01', current_date + 23, 80),
  ('lot-ec-bakery-002-s', '11111111-0000-4000-8000-000000000114', 'st-hall', 'EC-BAKERY-002-S01', current_date + 20, 8),
  ('lot-ec-bakery-003-w', '11111111-0000-4000-8000-000000000115', 'wh-main', 'EC-BAKERY-003-W01', current_date + 14, 60),
  ('lot-ec-bakery-003-s', '11111111-0000-4000-8000-000000000115', 'st-hall', 'EC-BAKERY-003-S01', current_date + 11, 6);

-- Demo accounts. supabase/config.toml maps these phones to the test OTP 123456.
insert into auth.users (id, instance_id, aud, role, phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('22222222-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886912345678', now(),
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"陳小美"}', now(), now()),
  ('22222222-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886922000111', now(),
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"王姐"}', now(), now()),
  ('22222222-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886933000222', now(),
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"林經理"}', now(), now());

update public.members set role = 'staff' where phone = '0922000111';
update public.members set role = 'admin' where phone = '0933000222';
select public._add_points('22222222-0000-4000-8000-000000000001', 120, '門市消費累點', null);

-- Room-temperature gift boxes (31.4 return rules); keep in sync with lib/data/catalog-seed.ts.
update public.products set storage_type = 'ambient' where storage like '常溫%';

-- 2026-12-19 新增的 10 道宴席菜；內容與 lib/data/catalog-seed.ts 相同。照片是 Gemini 生成的示意圖，放在 public/products/。
insert into public.products (id, slug, name, category, description, price, servings, net_weight_g, ingredients, allergens, storage, shelf_life_days, heating, nutrition, tone, image_url, status, is_active, created_at) values
  ('11111111-0000-4000-8000-000000000116', 'ec-sp-005', '酒家風華・魷魚螺肉蒜', '湯品',
   '早年酒家菜與辦桌上的招牌湯，適合年菜、尾牙或家裡請客。

乾魷魚熬出甘甜湯頭，加上螺肉、豬肉片與香菇，起鍋前放蒜苗，香氣十足。

主要用料：乾魷魚、螺肉、豬肉、蒜苗。

一包約 1,500 公克，約 6 人份，冷凍保存 180 天。

不用退冰，整包倒入鍋中煮滾，再小火煮 5 分鐘即可上桌。',
   780, '約 6 人份', 1500,
   array['高湯（水、豬骨）','乾魷魚','螺肉','豬肉','香菇','蒜苗','芹菜','醬油（黑豆、水、鹽）','米酒','冰糖']::text[], array['軟體動物類','大豆']::text[], '冷凍 −18°C 以下保存', 180,
   array['倒入鍋中煮滾後小火 5 分鐘']::text[],
   '每 100 公克：熱量 50 大卡、蛋白質 11.3 公克、脂肪 0.2 公克、飽和脂肪 0.0 公克、反式脂肪 未標示、碳水化合物 3.0 公克、糖 未標示、鈉 239 毫克（參考值，來源：衛福部食品營養成分資料庫「泡魷魚」（J3500401）；非本商品檢驗數據）',
   '#8E3B2A', '/products/ec-sp-005.jpg', 'ready', true, now() + interval '16 second'),
  ('11111111-0000-4000-8000-000000000117', 'ec-mt-004', '年年有餘・清蒸鮮魚', '主菜',
   '年菜桌上一定要有魚，取「年年有餘」的好意頭，適合除夕圍爐與壽宴。

整尾鮮魚以薑絲、蔥絲清蒸，淋上蒸魚醬油，肉質細嫩、不腥。

主要用料：鱸魚、薑、蔥、蒸魚醬油。

一盒約 700 公克，整尾魚與醬汁，約 4 人份，冷凍保存 120 天。

冷藏解凍 12 小時，連盤放入電鍋蒸 15 分鐘，淋上醬汁即可。',
   680, '約 4 人份', 700,
   array['鱸魚','薑','蔥','蒸魚醬油（水、黑豆、鹽、糖）','米酒','香菜']::text[], array['魚類','大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['冷藏解凍 12 小時','電鍋蒸 15 分鐘']::text[],
   '每 100 公克：熱量 112 大卡、蛋白質 19.3 公克、脂肪 3.3 公克、飽和脂肪 1.0 公克、反式脂肪 未標示、碳水化合物 2.2 公克、糖 未標示、鈉 59 毫克（參考值，來源：衛福部食品營養成分資料庫「台灣鯛魚片（清蒸）」（J0412107）；非本商品檢驗數據）',
   '#9A4A2C', '/products/ec-mt-004.jpg', 'ready', true, now() + interval '17 second'),
  ('11111111-0000-4000-8000-000000000118', 'ec-mt-005', '香氣滿堂・蔥燒豬肋排', '主菜',
   '江浙風味的家常大菜，大人小孩都愛，適合聚餐與年節加菜。

豬肋排先煎香，再和大量青蔥、醬油、冰糖一起燒到入味，醬汁濃稠帶甜。

主要用料：豬肋排、青蔥、醬油、冰糖。

一盒約 800 公克，約 4 人份，冷凍保存 120 天。

不拆袋隔水加熱 20 分鐘，或倒入鍋中小火加熱 8 分鐘。',
   560, '約 4 人份', 800,
   array['豬肋排','青蔥','醬油（黑豆、小麥、水、鹽）','冰糖','紹興酒','薑','白芝麻']::text[], array['大豆','小麥','芝麻']::text[], '冷凍 −18°C 以下保存', 120,
   array['隔水加熱 20 分鐘','倒入鍋中小火 8 分鐘']::text[],
   '每 100 公克：熱量 287 大卡、蛋白質 18.0 公克、脂肪 23.3 公克、飽和脂肪 9.6 公克、反式脂肪 未標示、碳水化合物 0.0 公克、糖 0.0 公克、鈉 74 毫克（參考值，來源：衛福部食品營養成分資料庫「豬小排」（I0304301）；非本商品檢驗數據）',
   '#6E3A26', '/products/ec-mt-005.jpg', 'ready', true, now() + interval '18 second'),
  ('11111111-0000-4000-8000-000000000119', 'ec-mt-006', '八方來財・八寶丸', '主菜',
   '台南辦桌的經典前菜，取「八方來財」的祝福，適合年菜與喜宴。

豬絞肉、蝦仁、荸薺、蝦米拌勻，用豬網油捲起來炸到金黃，外酥內鮮。

主要用料：豬絞肉、蝦仁、荸薺、豬網油。

一盒約 600 公克，切片約 12 片，約 4 人份，冷凍保存 120 天。

不用退冰，氣炸鍋 180°C 10 分鐘或烤箱 200°C 12 分鐘，切片後沾甜辣醬。',
   480, '約 4 人份', 600,
   array['豬絞肉','蝦仁','荸薺','蝦米','豬網油','紅蘿蔔','地瓜粉','醬油（黑豆、水、鹽）','白胡椒']::text[], array['甲殼類','大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['氣炸鍋 180°C 10 分鐘','烤箱 200°C 12 分鐘']::text[],
   '每 100 公克：熱量 156 大卡、蛋白質 10.3 公克、脂肪 5.7 公克、飽和脂肪 2.0 公克、反式脂肪 未標示、碳水化合物 16.0 公克、糖 2.7 公克、鈉 667 毫克（參考值，來源：衛福部食品營養成分資料庫「冷凍蝦捲」（R6400301）；非本商品檢驗數據）',
   '#A0522D', '/products/ec-mt-006.jpg', 'ready', true, now() + interval '19 second'),
  ('11111111-0000-4000-8000-000000000120', 'ec-mt-007', '家和萬事興・扁魚白菜滷', '主菜',
   '台灣家常也上得了辦桌的一道菜，適合年菜、家宴，也適合平日配飯。

扁魚、蝦米、香菇先爆香，和大白菜、三層肉、蛋酥一起慢滷，白菜軟甜、湯汁鮮美。

主要用料：大白菜、扁魚、蝦米、蛋酥。

一盒約 1,000 公克，約 6 人份，冷凍保存 120 天。

微波 6 分鐘或倒入鍋中煮滾即可。',
   380, '約 6 人份', 1000,
   array['大白菜','三層肉','扁魚','蝦米','香菇','蛋酥（雞蛋、大豆油）','紅蘿蔔','高湯（水、豬骨）','鹽']::text[], array['甲殼類','魚類','蛋','大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['微波 6 分鐘','倒入鍋中煮滾']::text[],
   '每 100 公克：熱量 14 大卡、蛋白質 1.2 公克、脂肪 0.1 公克、飽和脂肪 0.1 公克、反式脂肪 0 公克、碳水化合物 2.6 公克、糖 1.5 公克、鈉 14 毫克（參考值，來源：衛福部食品營養成分資料庫「包心白菜」（E3300104）；非本商品檢驗數據）',
   '#B07A3A', '/products/ec-mt-007.jpg', 'ready', true, now() + interval '20 second'),
  ('11111111-0000-4000-8000-000000000121', 'ec-sf-001', '金玉滿盤・蒜蒸蝦', '海鮮',
   '喜宴上很受歡迎的海鮮菜，蝦子排成一圈很喜氣，適合請客與年菜。

大白蝦剖背，鋪上滿滿蒜末，底下墊冬粉一起蒸，冬粉吸滿蝦汁與蒜香。

主要用料：白蝦、蒜頭、冬粉。

一盒 12 尾，約 600 公克，約 4 人份，冷凍保存 120 天。

不用退冰，連盤放入電鍋蒸 12 分鐘，撒上蔥花即可。',
   720, '約 4 人份', 600,
   array['白蝦','冬粉（綠豆澱粉）','蒜頭','米酒','醬油（黑豆、水、鹽）','蔥','大豆油']::text[], array['甲殼類','大豆']::text[], '冷凍 −18°C 以下保存', 120,
   array['電鍋蒸 12 分鐘']::text[],
   '每 100 公克：熱量 109 大卡、蛋白質 22.3 公克、脂肪 1.5 公克、飽和脂肪 0.5 公克、反式脂肪 未標示、碳水化合物 0.0 公克、糖 0.0 公克、鈉 306 毫克（參考值，來源：衛福部食品營養成分資料庫「白對蝦（大）」（J2100901）；非本商品檢驗數據）',
   '#C26A3A', '/products/ec-sf-001.jpg', 'ready', true, now() + interval '21 second'),
  ('11111111-0000-4000-8000-000000000122', 'ec-sf-002', '海納百川・海鮮粉絲煲', '海鮮',
   '一鍋就有蝦、蛤蜊和花枝，適合圍爐與家庭聚餐。

冬粉先吸飽醬汁，再鋪上海鮮燜熟，湯汁鹹鮮，連冬粉都很下飯。

主要用料：蝦、蛤蜊、花枝、冬粉。

一組約 1,200 公克（海鮮包、冬粉、醬汁包），約 4 人份，冷凍保存 120 天。

冬粉和醬汁倒入鍋中，鋪上海鮮，大火煮滾後加蓋 2 分鐘，熄火燜 5 分鐘。',
   820, '約 4 人份', 1200,
   array['冬粉（綠豆澱粉）','白蝦','蛤蜊','花枝','醬汁（水、醬油、蠔油、糖）','蒜頭','蔥']::text[], array['甲殼類','軟體動物類','大豆','小麥']::text[], '冷凍 −18°C 以下保存', 120,
   array['大火煮滾後加蓋 2 分鐘','熄火燜 5 分鐘']::text[],
   '每 100 公克：熱量 126 大卡、蛋白質 11.4 公克、脂肪 4.7 公克、飽和脂肪 1.8 公克、反式脂肪 未標示、碳水化合物 9.4 公克、糖 未標示、鈉 448 毫克（參考值，來源：衛福部食品營養成分資料庫「冷凍花枝羹」（R6700601）；非本商品檢驗數據）',
   '#5E4A3A', '/products/ec-sf-002.jpg', 'ready', true, now() + interval '22 second'),
  ('11111111-0000-4000-8000-000000000123', 'ec-cd-001', '五福臨門・五福冷盤', '冷盤',
   '辦桌開場的第一道菜，五種冷盤拼在一起，取「五福臨門」的意思。

烏魚子配白蘿蔔、燻雞、鮑魚片、沙拉蝦和蒜味香腸，一盤就有五種口味。

主要用料：烏魚子、燻雞、鮑魚、白蝦、香腸。

一盤約 800 公克，約 8 人份，冷凍保存 90 天。

冷藏解凍 8 小時即可食用；香腸可再用平底鍋煎 3 分鐘。',
   1380, '約 8 人份', 800,
   array['烏魚子','燻雞','鮑魚','白蝦','香腸（豬肉、豬腸衣、糖、鹽）','白蘿蔔','美乃滋（大豆油、雞蛋、醋）','蒜頭']::text[], array['甲殼類','軟體動物類','魚類','蛋','大豆']::text[], '冷凍 −18°C 以下保存', 90,
   array['冷藏解凍 8 小時','香腸平底鍋煎 3 分鐘']::text[],
   '每 100 公克：熱量 354 大卡、蛋白質 17.0 公克、脂肪 26.3 公克、飽和脂肪 10.0 公克、反式脂肪 0.1 公克、碳水化合物 12.3 公克、糖 10.2 公克、鈉 1026 毫克（參考值，來源：衛福部食品營養成分資料庫「香腸」（R5300201）；非本商品檢驗數據）',
   '#8E3B2A', '/products/ec-cd-001.jpg', 'ready', true, now() + interval '23 second'),
  ('11111111-0000-4000-8000-000000000124', 'ec-ds-001', '甜甜蜜蜜・古早甜湯', '甜點',
   '辦桌最後一道甜湯，吃完甜甜蜜蜜，適合喜宴、年菜與家族聚餐收尾。

杏仁豆腐、蜜芋頭、蜜紅豆、龍眼乾和冬瓜糖煮成清甜的湯，冰的熱的都好喝。

主要用料：杏仁豆腐、芋頭、紅豆、龍眼乾。

一盒約 1,000 公克，約 6 人份，冷凍保存 120 天。

冷藏解凍後直接吃，或倒入鍋中加熱 5 分鐘。',
   320, '約 6 人份', 1000,
   array['水','杏仁豆腐（杏仁、洋菜、糖、牛奶）','芋頭','紅豆','龍眼乾','冬瓜糖','二砂糖']::text[], array['乳製品','堅果類']::text[], '冷凍 −18°C 以下保存', 120,
   array['冷藏解凍後直接吃','倒入鍋中加熱 5 分鐘']::text[],
   '每 100 公克：熱量 108 大卡、蛋白質 2.8 公克、脂肪 5.1 公克、飽和脂肪 1.0 公克、反式脂肪 0.0 公克、碳水化合物 12.7 公克、糖 8.9 公克、鈉 51 毫克（參考值，來源：衛福部食品營養成分資料庫「花生仁湯」（Q2300101）；非本商品檢驗數據）',
   '#B07A3A', '/products/ec-ds-001.jpg', 'ready', true, now() + interval '24 second'),
  ('11111111-0000-4000-8000-000000000125', 'ec-ds-002', '好事圓圓・桂圓紅豆湯', '甜點',
   '冬天暖胃的甜湯，加了地瓜圓，取「好事圓圓」的意思，適合年節與冬至。

紅豆煮到綿密，加入桂圓的香甜，地瓜圓 Q 彈有嚼勁。

主要用料：紅豆、桂圓、地瓜圓。

一盒約 900 公克（紅豆湯與地瓜圓），約 4 人份，冷凍保存 120 天。

不拆袋隔水加熱 15 分鐘，或倒入鍋中煮滾即可。',
   280, '約 4 人份', 900,
   array['水','紅豆','桂圓肉','地瓜圓（地瓜、樹薯澱粉）','二砂糖']::text[], array['無']::text[], '冷凍 −18°C 以下保存', 120,
   array['隔水加熱 15 分鐘','倒入鍋中煮滾']::text[],
   '每 100 公克：熱量 233 大卡、蛋白質 8.0 公克、脂肪 0.3 公克、飽和脂肪 0.0 公克、反式脂肪 未標示、碳水化合物 49.5 公克、糖 未標示、鈉 8 毫克（參考值，來源：衛福部食品營養成分資料庫「紅豆罐頭（糖漬）」（R4900401）；非本商品檢驗數據）',
   '#6E3A26', '/products/ec-ds-002.jpg', 'ready', true, now() + interval '25 second');

insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('lot-ec-sp-005-w', '11111111-0000-4000-8000-000000000116', 'wh-main', 'EC-SP-005-W01', current_date + 160, 300),
  ('lot-ec-sp-005-s', '11111111-0000-4000-8000-000000000116', 'st-hall', 'EC-SP-005-S01', current_date + 150, 30),
  ('lot-ec-mt-004-w', '11111111-0000-4000-8000-000000000117', 'wh-main', 'EC-MT-004-W01', current_date + 110, 200),
  ('lot-ec-mt-004-s', '11111111-0000-4000-8000-000000000117', 'st-hall', 'EC-MT-004-S01', current_date + 100, 20),
  ('lot-ec-mt-005-w', '11111111-0000-4000-8000-000000000118', 'wh-main', 'EC-MT-005-W01', current_date + 110, 300),
  ('lot-ec-mt-005-s', '11111111-0000-4000-8000-000000000118', 'st-hall', 'EC-MT-005-S01', current_date + 100, 30),
  ('lot-ec-mt-006-w', '11111111-0000-4000-8000-000000000119', 'wh-main', 'EC-MT-006-W01', current_date + 110, 300),
  ('lot-ec-mt-006-s', '11111111-0000-4000-8000-000000000119', 'st-hall', 'EC-MT-006-S01', current_date + 100, 30),
  ('lot-ec-mt-007-w', '11111111-0000-4000-8000-000000000120', 'wh-main', 'EC-MT-007-W01', current_date + 110, 300),
  ('lot-ec-mt-007-s', '11111111-0000-4000-8000-000000000120', 'st-hall', 'EC-MT-007-S01', current_date + 100, 30),
  ('lot-ec-sf-001-w', '11111111-0000-4000-8000-000000000121', 'wh-main', 'EC-SF-001-W01', current_date + 110, 200),
  ('lot-ec-sf-001-s', '11111111-0000-4000-8000-000000000121', 'st-hall', 'EC-SF-001-S01', current_date + 100, 20),
  ('lot-ec-sf-002-w', '11111111-0000-4000-8000-000000000122', 'wh-main', 'EC-SF-002-W01', current_date + 110, 200),
  ('lot-ec-sf-002-s', '11111111-0000-4000-8000-000000000122', 'st-hall', 'EC-SF-002-S01', current_date + 100, 20),
  ('lot-ec-cd-001-w', '11111111-0000-4000-8000-000000000123', 'wh-main', 'EC-CD-001-W01', current_date + 80, 100),
  ('lot-ec-cd-001-s', '11111111-0000-4000-8000-000000000123', 'st-hall', 'EC-CD-001-S01', current_date + 70, 10),
  ('lot-ec-ds-001-w', '11111111-0000-4000-8000-000000000124', 'wh-main', 'EC-DS-001-W01', current_date + 110, 300),
  ('lot-ec-ds-001-s', '11111111-0000-4000-8000-000000000124', 'st-hall', 'EC-DS-001-S01', current_date + 100, 30),
  ('lot-ec-ds-002-w', '11111111-0000-4000-8000-000000000125', 'wh-main', 'EC-DS-002-W01', current_date + 110, 300),
  ('lot-ec-ds-002-s', '11111111-0000-4000-8000-000000000125', 'st-hall', 'EC-DS-002-S01', current_date + 100, 30);

-- 示範菜的示意照片（Gemini 生成）。
update public.products set image_url = '/products/' || slug || '.jpg' where slug in ('hong-xun-mi-gao', 'dong-po-rou', 'wu-liu-ju');
-- 31.7 (#18): open 14 days of pickup slots for the seeded stores.
select public.ensure_pickup_slots();

-- 21.2 / 21.15 (#41, #42): demo coupons in 小美's wallet; keep in sync with lib/data/seed.ts.
insert into public.coupons (id, code, title, kind, value, max_discount, min_subtotal, category, starts_at, ends_at) values
  ('33333333-0000-4000-8000-000000000001', 'WELCOME100', '新會員見面禮 NT$100', 'amount', 100, null, 1000, null, now() - interval '1 day', now() + interval '90 days'),
  ('33333333-0000-4000-8000-000000000002', 'MAIN90', '主菜 9 折（最多折 NT$300）', 'percent', 10, 300, 0, '主菜', now() - interval '1 day', now() + interval '30 days'),
  ('33333333-0000-4000-8000-000000000003', 'AUTUMN50', '秋季回饋 NT$50（已過期）', 'amount', 50, null, 0, null, now() - interval '60 days', now() - interval '1 day');
insert into public.member_coupons (member_id, coupon_id)
  select '22222222-0000-4000-8000-000000000001', id from public.coupons where code in ('WELCOME100', 'MAIN90', 'AUTUMN50');

-- 6.3: demo promotions; keep in sync with lib/data/seed.ts seedPromotions.
insert into public.promotions (id, title, kind, threshold, value, gift_product_id, gift_qty, category, starts_at, ends_at) values
  ('44444444-0000-4000-8000-000000000001', '滿 NT$6,000 折 NT$300', 'spend_off', 6000, 300, null, 1, null, now() - interval '1 day', now() + interval '60 days'),
  ('44444444-0000-4000-8000-000000000002', '火鍋任選 2 件折 NT$150', 'qty_off', 2, 150, null, 1, '火鍋', now() - interval '1 day', now() + interval '60 days'),
  ('44444444-0000-4000-8000-000000000003', '滿 NT$8,000 送綠豆椪禮盒', 'spend_gift', 8000, 0, (select id from public.products where slug = 'ec-bakery-003'), 1, null, now() - interval '1 day', now() + interval '60 days'),
  ('44444444-0000-4000-8000-000000000004', '中秋滿 NT$1,000 折 NT$100（已結束）', 'spend_off', 1000, 100, null, 1, null, now() - interval '90 days', now() - interval '30 days');

-- US-07 (#31–#33): the three room-temperature gift boxes can be ordered in bulk; keep in sync with lib/data/seed.ts.
insert into public.gift_box_settings (product_id, min_order_qty, lead_days)
  select id, 20, 7 from public.products where slug in ('ec-bakery-001', 'ec-bakery-002', 'ec-bakery-003');

-- US-12.2: demo bundles and add-on offers; keep in sync with lib/data/seed.ts SEED_BUNDLES / SEED_ADDONS.
-- A bundle copies its first dish's row, then lists every component in its label.
insert into public.products
select (jsonb_populate_record(null::public.products, to_jsonb(p) || jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'category', '組合', 'description', b.description, 'price', b.price,
    'servings', b.n || ' 道，約 4 人份', 'nutrition', '各組成商品的營養標示見單品頁。', 'created_at', now() + interval '2 seconds'))).*
from (values
  ('11111111-0000-4000-8000-000000000201'::uuid, 'ec-set-001', '團圓三喜組合（花膠雞湯＋中封肉＋油飯）', 1580, 3, 'ec-sp-001',
   E'一湯一菜一主食，年節圍爐或家裡請客直接上桌。\n\n內含花膠雞湯、筍乾中封肉與招牌油飯各一份，分開單買合計 NT$1,780。'),
  ('11111111-0000-4000-8000-000000000202'::uuid, 'ec-set-002', '雙湯暖心組（黑蒜雞湯＋魚翅羹）', 1780, 2, 'ec-sp-003',
   E'兩道招牌湯品一次帶回家，天冷時輪流上桌。\n\n內含黑蒜頭燉跑山雞湯與招牌魚翅羹各一份，分開單買合計 NT$1,960。')
) as b(id, slug, name, price, n, base, description)
join public.products p on p.slug = b.base;
insert into public.bundle_items (bundle_id, product_id, qty)
  select '11111111-0000-4000-8000-000000000201'::uuid, id, 1 from public.products where slug in ('ec-sp-001', 'ec-mt-001', 'ec-rc-002')
  union all
  select '11111111-0000-4000-8000-000000000202'::uuid, id, 1 from public.products where slug in ('ec-sp-002', 'ec-sp-003');
update public.products b set
  net_weight_g = (select sum(p.net_weight_g) from public.bundle_items i join public.products p on p.id = i.product_id where i.bundle_id = b.id),
  ingredients = (select array_agg(p.name || '（' || array_to_string(p.ingredients, '、') || '）' order by p.slug)
    from public.bundle_items i join public.products p on p.id = i.product_id where i.bundle_id = b.id),
  allergens = (select coalesce(array_agg(distinct a) filter (where a <> '無'), array['無'])
    from public.bundle_items i join public.products p on p.id = i.product_id, unnest(p.allergens) a where i.bundle_id = b.id),
  shelf_life_days = (select min(p.shelf_life_days) from public.bundle_items i join public.products p on p.id = i.product_id where i.bundle_id = b.id)
where b.id in ('11111111-0000-4000-8000-000000000201', '11111111-0000-4000-8000-000000000202');
insert into public.addon_offers (product_id, addon_price, max_qty)
  select id, case slug when 'ec-rc-001' then 299 else 249 end, case slug when 'ec-rc-001' then 2 else 1 end
  from public.products where slug in ('ec-rc-001', 'ec-rc-003');

-- US-12.1: demo preorder campaigns; keep in sync with lib/data/seed.ts seedPreorders.
insert into public.preorder_campaigns (id, title, opens_at, closes_at, early_until, pickup_from, pickup_to) values
  ('55555555-0000-4000-8000-000000000001', '2027 春節年菜預購', now() - interval '1 day', now() + interval '30 days', now() + interval '10 days',
   (now() at time zone 'Asia/Taipei')::date + 35, (now() at time zone 'Asia/Taipei')::date + 40),
  ('55555555-0000-4000-8000-000000000002', '2026 中秋禮盒預購（已截止）', now() - interval '90 days', now() - interval '60 days', null,
   (now() at time zone 'Asia/Taipei')::date - 55, (now() at time zone 'Asia/Taipei')::date - 50);
insert into public.preorder_items (campaign_id, product_id, early_price, quota)
  select '55555555-0000-4000-8000-000000000001'::uuid, id, case slug when 'ec-hotpot-001' then 1080 when 'ec-hotpot-002' then 620 else 799 end,
    case slug when 'ec-hotpot-001' then 50 when 'ec-hotpot-002' then 30 else 2 end
  from public.products where slug in ('ec-hotpot-001', 'ec-hotpot-002', 'ec-bakery-002')
  union all
  select '55555555-0000-4000-8000-000000000002'::uuid, id, null, 100 from public.products where slug = 'ec-bakery-001';

-- 12.19 法定食品資訊（示意資料，跟 lib/data/legal-label-seed.ts 一致）。
-- 虛構店家：廠商資料、產品責任險字號、食品業者登錄字號都不是真的，正式販售前要換成會館提供的資料。
-- 只補還沒填的商品，所以之後新增的商品也會拿到同一組示意值。
update public.products set
  diet_type = case when slug in ('ec-bakery-001', 'ec-bakery-002') then 'lacto_ovo'
                   when slug = 'ec-ds-001' then 'lacto'
                   when slug = 'ec-ds-002' then 'vegan'
                   else 'meat' end,
  ingredient_origin = '臺灣（示意）',
  made_in = '臺灣新北市新莊區（示意）',
  additives = case when slug = 'ec-mt-003' then array['亞硫酸鹽'] else array['無'] end,
  maker_name = '喜宴好味 新莊創始店（示意）',
  maker_phone = '02-0000-0000（示意，非真實電話）',
  maker_address = '242062 新北市新莊區中正路 510 號（輔仁大學校區內，示意）',
  liability_insurance_no = '示意 0000-000000（非真實字號）',
  food_business_reg_no = '示意 F-000000000-00000-0（非真實字號）'
where diet_type = '';

-- 32.1 (#19): demo redemption tickets in 小美's wallet; keep in sync with lib/data/seed.ts.
insert into public.redemption_tickets (member_id, code, title, description, starts_at, ends_at) values
  ('22222222-0000-4000-8000-000000000001', 'RD260001', '喜宴小菜兌換券', '到門市櫃檯兌換當日小菜一份（冷盤或滷味，依門市當天供應）。', now() - interval '1 day', now() + interval '60 days'),
  ('22222222-0000-4000-8000-000000000001', 'RD260002', '新人伴手禮兌換券', '到門市兌換綠豆椪一個，數量有限，換完為止。', now() - interval '1 day', now() + interval '30 days'),
  ('22222222-0000-4000-8000-000000000001', 'RD260003', '中秋月餅兌換券', '中秋檔期的兌換券，示範已過期的樣子。', now() - interval '90 days', now() - interval '1 day');
