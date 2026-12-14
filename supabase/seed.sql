-- Demo seed for local development (npx supabase db reset). Illustrative data
-- only; keep in sync with lib/data/seed.ts. Never run against production.

insert into public.locations (id, type, name) values
  ('wh-main', 'warehouse', '中央冷凍倉'),
  ('st-hall', 'store', '會館門市冷凍櫃');

insert into public.products (id, slug, name, category, description, price, servings, net_weight_g, ingredients, allergens, storage, shelf_life_days, heating, tone, image_url, status, is_active) values
  ('11111111-0000-4000-8000-000000000001', 'fo-tiao-qiang', '佛跳牆', '湯品', '干貝、鮑魚、豬腳與芋頭慢燉，宴席上最先被舀空的那一甕。', 1280, '4–6 人份', 1800,
   '{豬腳,芋頭,干貝,鮑魚,香菇,栗子,排骨,高湯}', '{甲殼類,軟體動物}', '冷凍 −18°C 以下保存', 365,
   '{"冷藏解凍 12 小時，或連袋放入冷水 1 小時","倒入鍋中，中火加熱至沸騰","轉小火續煮 10 分鐘即可上桌"}', '#8E3B2A', '/images/products/fo-tiao-qiang.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000002', 'hong-xun-mi-gao', '紅蟳米糕', '主食', '整隻紅蟳鋪在油飯上蒸透，米粒吸滿蟹膏香。', 880, '4 人份', 1200,
   '{糯米,紅蟳,香菇,蝦米,油蔥酥,醬油}', '{甲殼類,大豆}', '冷凍 −18°C 以下保存', 180,
   '{"不需解凍，連盤放入電鍋","外鍋加 2 杯水蒸至開關跳起","燜 5 分鐘後開蓋"}', '#A0522D', '/images/products/hong-xun-mi-gao.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000003', 'dong-po-rou', '東坡肉', '主菜', '五花肉滷到筷子一夾就開，醬汁可以拌兩碗飯。', 520, '4 人份', 800,
   '{豬五花,醬油,冰糖,紹興酒,蔥,薑}', '{大豆,小麥}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 8 小時","連汁倒入鍋中小火加熱 8 分鐘","翻面再加熱 3 分鐘"}', '#6E3A26', '/images/products/dong-po-rou.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000004', 'yu-chi-geng', '魚翅羹', '湯品', '高湯勾芡、蟹肉與蛋花，宴席開場的那一碗。', 680, '4 人份', 1500,
   '{高湯,蟹肉,筍絲,香菇,蛋,太白粉}', '{甲殼類,蛋}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 8 小時","倒入鍋中中火加熱並持續攪拌","沸騰後轉小火 3 分鐘"}', '#7A5230', '/images/products/yu-chi-geng.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000005', 'wu-liu-ju', '五柳枝', '主菜', '炸魚淋上五色蔬菜糖醋醬，宴席上的壓軸魚料理。', 760, '4 人份', null,
   '{鱸魚,紅蘿蔔,木耳,洋蔥,青椒,糖醋醬}', '{魚類}', '', null, '{}', '#9A4A2C', '/images/products/wu-liu-ju.jpg', 'draft', false),
  ('11111111-0000-4000-8000-000000000006', 'suan-rong-ming-xia', '蒜蓉蒸明蝦', '主菜', '開背大明蝦鋪在吸飽蒜香高湯的寬粉上，蝦肉彈牙鮮甜。', 780, '4 人份', 900,
   '{明蝦,寬粉,蒜頭,醬油,米酒,高湯,蔥}', '{甲殼類,大豆,小麥}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 6 小時","連盤放入電鍋，外鍋加 1.5 杯水蒸至跳起","淋上隨附蒜蓉醬即可上桌"}', '#B44B32', '/images/products/suan-rong-ming-xia.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000007', 'wu-gu-ji-tang', '人蔘烏骨雞湯', '湯品', '全隻烏骨雞搭配人蔘鬚、紅棗與枸杞文火慢燉，湯頭溫潤回甘。', 920, '4–6 人份', 2000,
   '{烏骨雞,人蔘鬚,紅棗,枸杞,當歸,香菇,高湯,鹽}', '{無}', '冷凍 −18°C 以下保存', 365,
   '{"冷藏解凍 12 小時","倒入鍋中中火煮滾後轉小火慢煨 10 分鐘","起鍋前可依喜好淋少許米酒提香"}', '#5F4332', '/images/products/wu-gu-ji-tang.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000008', 'hai-xian-xi-lu-rou', '蘭陽西魯肉', '湯品', '大白菜、肉絲與香菇慢滷成羹，灑上酥香金黃蛋酥，道地辦桌古早味。', 580, '4 人份', 1400,
   '{大白菜,豬肉絲,蛋酥,香菇,筍絲,紅蘿蔔,蝦米,扁魚,高湯}', '{蛋,甲殼類,魚類}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 8 小時","羹湯倒入鍋中加熱至微滾","盛碗後灑上獨立包裝蛋酥保持酥脆"}', '#8B5A2B', '/images/products/hai-xian-xi-lu-rou.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000009', 'ying-hua-xia-you-fan', '櫻花蝦干貝米糕', '主食', '東港酥炸櫻花蝦與甘甜珠貝鋪滿古法油飯，每一口都是海味香氣。', 660, '4 人份', 1000,
   '{長糯米,櫻花蝦,干貝,香菇,豬肉絲,油蔥酥,醬油,麻油}', '{甲殼類,軟體動物,大豆,芝麻}', '冷凍 −18°C 以下保存', 180,
   '{"不需解凍，油飯放入電鍋外鍋加 1.5 杯水蒸透","開關跳起後鋪上櫻花蝦干貝包燜 3 分鐘"}', '#A84E32', '/images/products/ying-hua-xia-you-fan.jpg', 'ready', true),
  ('11111111-0000-4000-8000-000000000010', 'gui-yuan-ba-bao-fan', '桂圓八寶甜米糕', '甜點', '煙燻龍眼乾、蓮子、紅棗與綿密紅豆餡蒸出喜氣甜香，喜宴壓軸點心。', 380, '6 人份', 750,
   '{圓糯米,桂圓,蓮子,紅棗,紅豆沙,芋頭,白果,二砂糖,米酒}', '{堅果類}', '冷凍 −18°C 以下保存', 180,
   '{"冷藏解凍 6 小時","連盒移至瓷盤放入電鍋，外鍋加 1 杯水蒸至跳起即可享用"}', '#7C3E2F', '/images/products/gui-yuan-ba-bao-fan.jpg', 'ready', true);

insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty, origin, supplier, inspected_on) values
  ('lot-1',  '11111111-0000-4000-8000-000000000001', 'wh-main', 'FTQ-A01', current_date + 300, 10, '台灣雲林・大甲溪流域', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-2',  '11111111-0000-4000-8000-000000000001', 'wh-main', 'FTQ-A02', current_date + 200, 4,  '台灣雲林・大甲溪流域', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-3',  '11111111-0000-4000-8000-000000000001', 'st-hall', 'FTQ-S01', current_date + 180, 4,  '台灣雲林・大甲溪流域', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-4',  '11111111-0000-4000-8000-000000000002', 'wh-main', 'HXM-A01', current_date + 150, 9,  '台灣彰化・濁水溪流域', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-5',  '11111111-0000-4000-8000-000000000002', 'st-hall', 'HXM-S01', current_date + 120, 3,  '台灣彰化・濁水溪流域', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-6',  '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-A01', current_date + 150, 1,  '台灣屏東・台糖安心豚', '福氣安心畜產食品有限公司', current_date - 7),
  ('lot-7',  '11111111-0000-4000-8000-000000000003', 'st-hall', 'DPR-S01', current_date + 140, 1,  '台灣屏東・台糖安心豚', '福氣安心畜產食品有限公司', current_date - 7),
  ('lot-8',  '11111111-0000-4000-8000-000000000004', 'wh-main', 'YCG-A01', current_date + 160, 12, '台灣基隆・北海岸', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-9',  '11111111-0000-4000-8000-000000000004', 'st-hall', 'YCG-S01', current_date + 150, 3,  '台灣基隆・北海岸', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-10', '11111111-0000-4000-8000-000000000006', 'wh-main', 'SRX-A01', current_date + 170, 10, '台灣嘉義・布袋養殖場', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-11', '11111111-0000-4000-8000-000000000006', 'st-hall', 'SRX-S01', current_date + 150, 4,  '台灣嘉義・布袋養殖場', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-12', '11111111-0000-4000-8000-000000000007', 'wh-main', 'WGJ-A01', current_date + 240, 8,  '台灣南投・放山禽場', '福氣安心畜產食品有限公司', current_date - 7),
  ('lot-13', '11111111-0000-4000-8000-000000000007', 'st-hall', 'WGJ-S01', current_date + 210, 3,  '台灣南投・放山禽場', '福氣安心畜產食品有限公司', current_date - 7),
  ('lot-14', '11111111-0000-4000-8000-000000000008', 'wh-main', 'XLR-A01', current_date + 160, 14, '台灣宜蘭・三星鄉', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-15', '11111111-0000-4000-8000-000000000008', 'st-hall', 'XLR-S01', current_date + 140, 5,  '台灣宜蘭・三星鄉', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-16', '11111111-0000-4000-8000-000000000009', 'wh-main', 'YHX-A01', current_date + 165, 11, '台灣屏東・東港漁港', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-17', '11111111-0000-4000-8000-000000000009', 'st-hall', 'YHX-S01', current_date + 145, 4,  '台灣屏東・東港漁港', '良心水產冷鏈股份有限公司', current_date - 7),
  ('lot-18', '11111111-0000-4000-8000-000000000010', 'wh-main', 'BBF-A01', current_date + 175, 15, '台灣台南・東山龍眼園', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-19', '11111111-0000-4000-8000-000000000010', 'st-hall', 'BBF-S01', current_date + 155, 6,  '台灣台南・東山龍眼園', '喜宴好味中央廚房嚴選供應鏈', current_date - 7),
  ('lot-20', '11111111-0000-4000-8000-000000000007', 'st-hall', 'WGJ-S02', current_date + 14,  2,  '台灣南投・放山禽場', '福氣安心畜產食品有限公司', current_date - 7);

insert into public.pickup_slots (id, location_id, slot_date, label, capacity, reserved, is_open) values
  ('slot-tomorrow-noon', 'st-hall', current_date + 1, '明日午間 11:30–13:30', 6, 2, true),
  ('slot-tomorrow-eve',  'st-hall', current_date + 1, '明日晚間 17:30–19:30', 6, 5, true),
  ('slot-today-eve',     'st-hall', current_date,     '今日晚間 17:30–19:30', 4, 4, true)
on conflict (id) do nothing;

insert into public.events (id, venue, couple_name, event_date, discount_amount, valid_until, featured_slugs) values
  ('ajie-xiaowen', '喜宴好味會館', '阿傑 & 小雯', current_date - 2, 100,
   ((current_date + 5)::timestamp + time '23:59:59') at time zone 'Asia/Taipei',
   '{fo-tiao-qiang,hong-xun-mi-gao,dong-po-rou,yu-chi-geng}'),
  ('zhihao-yijun', '喜宴好味會館', '志豪 & 怡君', current_date - 30, 100,
   ((current_date - 23)::timestamp + time '23:59:59') at time zone 'Asia/Taipei',
   '{fo-tiao-qiang,yu-chi-geng}');

-- Demo accounts. supabase/config.toml maps these phones to the test OTP 123456.
-- GoTrue queries by nil instance_id (00000000-0000-0000-0000-000000000000) and scans
-- token/change columns as non-null Go strings, so seed them with ''.
insert into auth.users (
  id, instance_id, aud, role, phone, phone_confirmed_at,
  encrypted_password, confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('22222222-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886912345678', now(),
   '', '', '', '', '',
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"陳小美"}', now(), now()),
  ('22222222-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886922000111', now(),
   '', '', '', '', '',
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"王姐"}', now(), now()),
  ('22222222-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886933000222', now(),
   '', '', '', '', '',
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"林經理"}', now(), now()),
  ('22222222-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886955111222', now(),
   '', '', '', '', '',
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"林雅婷"}', now(), now()),
  ('22222222-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '886966333444', now(),
   '', '', '', '', '',
   '{"provider":"phone","providers":["phone"]}', '{"display_name":"鄭志明"}', now(), now());

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
values
  (gen_random_uuid(), '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', 'phone',
   '{"sub":"22222222-0000-4000-8000-000000000001","phone":"886912345678","email_verified":false,"phone_verified":true}'::jsonb,
   now(), now(), now()),
  (gen_random_uuid(), '22222222-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000002', 'phone',
   '{"sub":"22222222-0000-4000-8000-000000000002","phone":"886922000111","email_verified":false,"phone_verified":true}'::jsonb,
   now(), now(), now()),
  (gen_random_uuid(), '22222222-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000003', 'phone',
   '{"sub":"22222222-0000-4000-8000-000000000003","phone":"886933000222","email_verified":false,"phone_verified":true}'::jsonb,
   now(), now(), now()),
  (gen_random_uuid(), '22222222-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000004', 'phone',
   '{"sub":"22222222-0000-4000-8000-000000000004","phone":"886955111222","email_verified":false,"phone_verified":true}'::jsonb,
   now(), now(), now()),
  (gen_random_uuid(), '22222222-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000005', 'phone',
   '{"sub":"22222222-0000-4000-8000-000000000005","phone":"886966333444","email_verified":false,"phone_verified":true}'::jsonb,
   now(), now(), now());

update public.members set role = 'staff' where phone = '0922000111';
update public.members set role = 'admin' where phone = '0933000222';
select public._add_points('22222222-0000-4000-8000-000000000001', 120, '門市消費累點', null);
select public._add_points('22222222-0000-4000-8000-000000000004', 45, '喜宴回購累點', null);
select public._add_points('22222222-0000-4000-8000-000000000005', 30, '門市消費累點', null);

-- Historical 14-day OMO orders across online, banquet QR, and store POS (already settled; do not alter lot-1..lot-19).
insert into public.orders (
  id, number, member_id, channel, event_id, fulfillment, status, payment_method,
  subtotal, shipping_fee, discount, points_used, total,
  pickup_location_id, pickup_token, picked_up_at, shipping_address, created_at
) values
  ('33333333-0000-4000-8000-000000000001', 'BM202612010001', '22222222-0000-4000-8000-000000000004', 'online', null, 'delivery', 'delivered', 'card',
   2160, 0, 0, 0, 2160, null, null, null,
   '{"recipient":"林雅婷","city":"台北市","district":"大安區","line":"忠孝東路四段 100 號 5 樓"}'::jsonb,
   now() - interval '12 days'),
  ('33333333-0000-4000-8000-000000000002', 'BM202612030002', '22222222-0000-4000-8000-000000000005', 'store', null, 'pickup', 'picked_up', null,
   1200, 0, 0, 0, 1200, 'st-hall', null, now() - interval '10 days', null,
   now() - interval '10 days'),
  ('33333333-0000-4000-8000-000000000003', 'BM202612050003', '22222222-0000-4000-8000-000000000001', 'store', null, 'pickup', 'picked_up', null,
   1460, 0, 0, 60, 1400, 'st-hall', null, now() - interval '8 days', null,
   now() - interval '8 days'),
  ('33333333-0000-4000-8000-000000000004', 'BM202612060004', '22222222-0000-4000-8000-000000000005', 'online', null, 'delivery', 'delivered', 'card',
   1960, 180, 0, 0, 2140, null, null, null,
   '{"recipient":"鄭志明","city":"新北市","district":"板橋區","line":"文化路一段 88 號 8 樓"}'::jsonb,
   now() - interval '6 days'),
  ('33333333-0000-4000-8000-000000000005', 'BM202612080005', '22222222-0000-4000-8000-000000000004', 'store', null, 'pickup', 'picked_up', null,
   960, 0, 0, 40, 920, 'st-hall', null, now() - interval '5 days', null,
   now() - interval '5 days'),
  ('33333333-0000-4000-8000-000000000006', 'BM202612090006', '22222222-0000-4000-8000-000000000001', 'online', null, 'delivery', 'delivered', 'card',
   2160, 0, 0, 80, 2080, null, null, null,
   '{"recipient":"陳小美","city":"台北市","district":"信義區","line":"松仁路 50 號 12 樓"}'::jsonb,
   now() - interval '4 days'),
  ('33333333-0000-4000-8000-000000000007', 'BM202612100007', '22222222-0000-4000-8000-000000000001', 'qr', 'ajie-xiaowen', 'pickup', 'picked_up', 'card',
   2160, 0, 100, 100, 1960, 'st-hall', 'SEEDQR07', now() - interval '2 days' + interval '3 hours', null,
   now() - interval '2 days'),
  ('33333333-0000-4000-8000-000000000008', 'BM202612110008', '22222222-0000-4000-8000-000000000004', 'qr', 'ajie-xiaowen', 'delivery', 'delivered', 'card',
   2580, 0, 100, 0, 2480, null, null, null,
   '{"recipient":"林雅婷","city":"台北市","district":"大安區","line":"忠孝東路四段 100 號 5 樓"}'::jsonb,
   now() - interval '1 day'),
  ('33333333-0000-4000-8000-000000000009', 'BM202612110009', '22222222-0000-4000-8000-000000000005', 'qr', 'ajie-xiaowen', 'pickup', 'picked_up', 'card',
   1560, 0, 100, 0, 1460, 'st-hall', 'SEEDQR09', now() - interval '1 day' + interval '2 hours', null,
   now() - interval '1 day'),
  ('33333333-0000-4000-8000-000000000010', 'BM202612120010', null, 'store', null, 'pickup', 'picked_up', null,
   1800, 0, 0, 0, 1800, 'st-hall', null, now() - interval '2 hours', null,
   now() - interval '2 hours');

-- Advance order_number_seq past the 10 seeded historical orders so same-day orders never collide.
select setval('public.order_number_seq', 10);

insert into public.order_items (order_id, product_id, name, qty, unit_price) values
  ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '佛跳牆', 1, 1280),
  ('33333333-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002', '紅蟳米糕', 1, 880),
  ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000003', '東坡肉', 1, 520),
  ('33333333-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000004', '魚翅羹', 1, 680),
  ('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000006', '蒜蓉蒸明蝦', 1, 780),
  ('33333333-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000004', '魚翅羹', 1, 680),
  ('33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000007', '人蔘烏骨雞湯', 1, 920),
  ('33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000009', '櫻花蝦干貝米糕', 1, 660),
  ('33333333-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000010', '桂圓八寶甜米糕', 1, 380),
  ('33333333-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000008', '蘭陽西魯肉', 1, 580),
  ('33333333-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000010', '桂圓八寶甜米糕', 1, 380),
  ('33333333-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000007', '人蔘烏骨雞湯', 1, 920),
  ('33333333-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000008', '蘭陽西魯肉', 1, 580),
  ('33333333-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000009', '櫻花蝦干貝米糕', 1, 660),
  ('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001', '佛跳牆', 1, 1280),
  ('33333333-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000002', '紅蟳米糕', 1, 880),
  ('33333333-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000001', '佛跳牆', 1, 1280),
  ('33333333-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000003', '東坡肉', 1, 520),
  ('33333333-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000006', '蒜蓉蒸明蝦', 1, 780),
  ('33333333-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000002', '紅蟳米糕', 1, 880),
  ('33333333-0000-4000-8000-000000000009', '11111111-0000-4000-8000-000000000004', '魚翅羹', 1, 680),
  ('33333333-0000-4000-8000-000000000010', '11111111-0000-4000-8000-000000000001', '佛跳牆', 1, 1280),
  ('33333333-0000-4000-8000-000000000010', '11111111-0000-4000-8000-000000000003', '東坡肉', 1, 520);

-- Verified guest reviews matching the historical orders above.
insert into public.product_reviews (id, product_id, order_id, member_id, event_id, author_name, rating, comment, created_at, updated_at) values
  ('44444444-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000007', '22222222-0000-4000-8000-000000000001', 'ajie-xiaowen', '陳○美', 5,
   '婚宴當天吃完就念念不忘，掃桌卡直接帶一甕回家！干貝跟芋頭超入味，全家四個人喝得精光。', now() - interval '44 hours', now() - interval '44 hours'),
  ('44444444-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000008', '22222222-0000-4000-8000-000000000004', 'ajie-xiaowen', '林○婷', 5,
   '冷凍復熱 15 分鐘就跟喜宴現場端出來的一樣香濃，鮑魚跟排骨份量很有誠意，過年一定再回購！', now() - interval '20 hours', now() - interval '20 hours'),
  ('44444444-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000009', '22222222-0000-4000-8000-000000000005', 'ajie-xiaowen', '鄭○明', 5,
   '不用解凍直接進電鍋超方便！蟹膏滲進米糕裡香氣撲鼻，長輩吃得超開心。', now() - interval '18 hours', now() - interval '18 hours'),
  ('44444444-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000003', '33333333-0000-4000-8000-000000000008', '22222222-0000-4000-8000-000000000004', 'ajie-xiaowen', '林○婷', 5,
   '肥而不膩、筷子輕輕一撥就化開，剩下的滷汁隔天拌麵也超好吃。', now() - interval '19 hours', now() - interval '19 hours'),
  ('44444444-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000004', '33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000001', null, '陳○美', 4,
   '門市買回來加一點烏醋超對味，蟹肉跟筍絲給得很大方，就是勾芡要邊煮邊攪才不會黏鍋。', now() - interval '7 days', now() - interval '7 days'),
  ('44444444-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000006', '33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000001', null, '陳○美', 5,
   '底下的寬粉吸滿蒜蓉高湯才是精華！明蝦開背去腸泥處理得很乾淨，電鍋蒸一下就能上桌。', now() - interval '7 days', now() - interval '7 days'),
  ('44444444-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000006', '22222222-0000-4000-8000-000000000001', null, '陳○美', 5,
   '冷冷的天氣喝這鍋超暖胃，人蔘味溫潤不苦口，全隻烏骨雞燉到骨肉分離。', now() - interval '3 days', now() - interval '3 days'),
  ('44444444-0000-4000-8000-000000000008', '11111111-0000-4000-8000-000000000010', '33333333-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000005', null, '鄭○明', 5,
   '桂圓香氣很足、甜度剛剛好不會膩口，當飯後點心全桌秒殺！', now() - interval '5 days', now() - interval '5 days');
