-- 6.3 AC-3: a gift comes only from what the order itself leaves in stock, counting
-- bundle components and add-ons; when it runs out the next best promotion applies.
begin;
select plan(11);

create temp table t (k text primary key, v jsonb) on commit drop;
grant all on t to authenticated;

-- A dish (3 portions) that is a gift, a part of a set and an add-on all at once, and a main dish.
insert into public.products (id, slug, name, price, status, is_active) values
  ('99999999-0000-4000-8000-000000000301', 'gift-dish', 'Gift dish', 500, 'ready', true),
  ('99999999-0000-4000-8000-000000000302', 'gift-set', 'Gift set', 1000, 'ready', true),
  ('99999999-0000-4000-8000-000000000303', 'gift-main', 'Gift main', 1000, 'ready', true);
insert into public.bundle_items (bundle_id, product_id, qty)
  values ('99999999-0000-4000-8000-000000000302', '99999999-0000-4000-8000-000000000301', 1);
insert into public.addon_offers (product_id, addon_price, max_qty) values ('99999999-0000-4000-8000-000000000301', 300, 3);
insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty) values
  ('gift-lot', '99999999-0000-4000-8000-000000000301', 'st-hall', 'GIFT-1', current_date + 30, 3),
  ('gift-main-lot', '99999999-0000-4000-8000-000000000303', 'st-hall', 'GIFT-2', current_date + 30, 50);

-- Spend 900: the dish for free (worth 500), or 50 off when it cannot be given.
update public.promotions set is_active = false;
insert into public.promotions (title, kind, threshold, value, gift_product_id, gift_qty, ends_at) values
  ('gift', 'spend_gift', 900, 0, '99999999-0000-4000-8000-000000000301', 1, now() + interval '1 day'),
  ('50 off', 'spend_off', 900, 50, null, 1, now() + interval '1 day');

create temp view o as
  select t.k, x.promotion_title, x.promotion_discount, x.total,
    (select coalesce(sum(g.qty), 0) from public.order_gifts g where g.order_id = x.id)::int as gifts,
    (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.order_id = x.id and r.lot_id = 'gift-lot')::int as held
  from t join public.orders x on x.id = (t.v ->> 'order_id')::uuid;

-- Two sets take two portions and leave one for the gift.
set local role authenticated;
set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
insert into t values ('spare', public.place_order('[{"slug":"gift-set","qty":2}]', false));
reset role;
select is((select array[promotion_title, total::text] from o where k = 'spare'), array['gift', '2000'],
  '[6.3][AC-2] the gift is given while the sets leave enough of it');
select is((select array[gifts, held] from o where k = 'spare'), array[1, 3], '[6.3][AC-1] and is held from stock with the sets');

-- Three sets take all three portions.
update public.inventory_lots set qty = qty + 3 where id = 'gift-lot';
set local role authenticated;
insert into t values ('sets', public.place_order('[{"slug":"gift-set","qty":3}]', false));
reset role;
select is((select v ->> 'ok' from t where k = 'sets'), 'true', '[6.3][AC-3] an order whose sets use up the gift goes through');
select is((select array[promotion_title, promotion_discount::text, total::text] from o where k = 'sets'), array['50 off', '50', '2950'],
  '[6.3][AC-3] and gets the next best promotion');
select is((select array[gifts, held] from o where k = 'sets'), array[0, 3], '[6.3][AC-3] with no gift promised or held');

-- Three add-ons take all three portions: 1000 + 3 x 500 - 50 - 3 x 200.
update public.inventory_lots set qty = qty + 3 where id = 'gift-lot';
set local role authenticated;
insert into t values ('addons', public.place_order('[{"slug":"gift-main","qty":1}]', false, '{"addons":[{"slug":"gift-dish","qty":3}]}'));
reset role;
select is((select array[promotion_title, promotion_discount::text, total::text] from o where k = 'addons'), array['50 off', '50', '1850'],
  '[6.3][AC-3] add-ons that use up the gift give the next best promotion');
select is((select array[gifts, held] from o where k = 'addons'), array[0, 3], '[6.3][AC-3] with no gift promised or held');

-- One set and two of the dish itself take all three together.
update public.inventory_lots set qty = qty + 3 where id = 'gift-lot';
set local role authenticated;
insert into t values ('mixed', public.place_order('[{"slug":"gift-set","qty":1},{"slug":"gift-dish","qty":2}]', false));
reset role;
select is((select array[promotion_title, promotion_discount::text, total::text] from o where k = 'mixed'), array['50 off', '50', '1950'],
  '[6.3][AC-3] a set and the dish bought by itself count together');

-- Nothing else to fall back to: full price.
update public.promotions set is_active = false where title = '50 off';
update public.inventory_lots set qty = qty + 3 where id = 'gift-lot';
set local role authenticated;
insert into t values ('alone', public.place_order('[{"slug":"gift-set","qty":3}]', false));
reset role;
select is((select v ->> 'ok' from t where k = 'alone'), 'true', '[6.3][AC-3] without another promotion the order still goes through');
select is((select array[promotion_title, promotion_discount::text, total::text] from o where k = 'alone'), array[null, '0', '3000'],
  '[6.3][AC-3] at full price');
select is((select gifts from o where k = 'alone'), 0, '[6.3][AC-3] and without a gift');

select * from finish();
rollback;
