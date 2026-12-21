-- 12.19 法定食品資訊：商品頁要顯示的葷素、原料原產地、製造地、食品添加物、
-- 廠商名稱／電話／地址、產品責任險字號、食品業者登錄字號。
-- 欄位都允許空字串（代表還沒填），所以既有資料列不會被擋；上架檢查由
-- product_label_missing() 與 app 的 lib/products/label.ts 判斷，缺任何一項就不能上架。
-- 食品添加物用陣列，跟過敏原一樣：沒有使用就填 {無}，空陣列代表還沒填。

alter table public.products
  add column if not exists diet_type text not null default '',
  add column if not exists ingredient_origin text not null default '',
  add column if not exists made_in text not null default '',
  add column if not exists additives text[] not null default '{}',
  add column if not exists maker_name text not null default '',
  add column if not exists maker_phone text not null default '',
  add column if not exists maker_address text not null default '',
  add column if not exists liability_insurance_no text not null default '',
  add column if not exists food_business_reg_no text not null default '';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_diet_type_check') then
    alter table public.products
      add constraint products_diet_type_check
      check (diet_type in ('', 'meat', 'vegan', 'ovo', 'lacto', 'lacto_ovo', 'five_pungent'));
  end if;
end $$;

comment on column public.products.diet_type is '葷素（依素食標示規定）：meat 葷、vegan 全素、ovo 蛋素、lacto 奶素、lacto_ovo 奶蛋素、five_pungent 植物五辛素；空字串代表未填。';
comment on column public.products.ingredient_origin is '原料原產地（國家或地區），例如「臺灣」。';
comment on column public.products.made_in is '製造或加工地。';
comment on column public.products.additives is '食品添加物；沒有使用填 {無}，空陣列代表未填。';
comment on column public.products.maker_name is '食品業者（製造或負責廠商）名稱。';
comment on column public.products.maker_phone is '食品業者電話。';
comment on column public.products.maker_address is '食品業者地址。';
comment on column public.products.liability_insurance_no is '產品責任險保單字號。';
comment on column public.products.food_business_reg_no is '食品業者登錄字號（格式如 F-123456789-00000-0）。';

-- 缺少的法定欄位（中文名稱，依商品頁順序）。空陣列代表可以上架。
-- 跟 lib/products/label.ts 的 missingLabelFields() 規則相同，改一邊要改另一邊。
create or replace function public.product_label_missing(p public.products)
returns text[]
language sql
stable
set search_path = public
as $$
  select array_remove(array[
    case when cardinality(p.ingredients) = 0 then '內容物／成分' end,
    case when cardinality(p.allergens) = 0 then '過敏原' end,
    case when coalesce(p.net_weight_g, 0) <= 0 then '淨重' end,
    case when btrim(p.storage) = '' then '保存方式' end,
    case when coalesce(p.shelf_life_days, 0) <= 0 then '有效期限' end,
    case when p.diet_type = '' then '葷素' end,
    case when btrim(p.ingredient_origin) = '' then '原料原產地' end,
    case when btrim(p.made_in) = '' then '製造地' end,
    case when cardinality(p.additives) = 0 then '食品添加物' end,
    case when btrim(p.maker_name) = '' then '廠商名稱' end,
    case when btrim(p.maker_phone) = '' then '廠商電話' end,
    case when btrim(p.maker_address) = '' then '廠商地址' end,
    case when btrim(p.liability_insurance_no) = '' then '產品責任險字號' end,
    case when btrim(p.food_business_reg_no) = '' then '食品業者登錄字號' end
  ], null);
$$;

comment on function public.product_label_missing(public.products) is
  '12.19：列出商品還缺的法定食品標示欄位；PostgREST 可用 select=*,product_label_missing 讀取。';

grant execute on function public.product_label_missing(public.products) to anon, authenticated, service_role;
