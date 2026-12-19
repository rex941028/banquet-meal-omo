-- 選用：示範庫存批號（可以重複執行，已存在的批號不動）。
-- 這些是展示用的數量，不是真實庫存。正式營運請改在後台登記實際入庫，通常不要執行這份。
-- 注意：lot-1～lot-3 在 seed 裡屬於佛跳牆 ec-sp-004；如果正式庫已有同 id 的舊批號（屬於示範佛跳牆），這份不會改它。
begin;

insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('lot-4', '11111111-0000-4000-8000-000000000002', 'wh-main', 'HXM-A01', current_date + 150, 9),
  ('lot-5', '11111111-0000-4000-8000-000000000002', 'st-hall', 'HXM-S01', current_date + 120, 3),
  ('lot-6', '11111111-0000-4000-8000-000000000003', 'wh-main', 'DPR-A01', current_date + 150, 1),
  ('lot-7', '11111111-0000-4000-8000-000000000003', 'st-hall', 'DPR-S01', current_date + 140, 1)
on conflict (id) do nothing;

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
  ('lot-ec-bakery-003-s', '11111111-0000-4000-8000-000000000115', 'st-hall', 'EC-BAKERY-003-S01', current_date + 11, 6)
on conflict (id) do nothing;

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
  ('lot-ec-ds-002-s', '11111111-0000-4000-8000-000000000125', 'st-hall', 'EC-DS-002-S01', current_date + 100, 30)
on conflict (id) do nothing;

commit;
