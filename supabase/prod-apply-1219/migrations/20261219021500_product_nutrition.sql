-- Nutrition facts on products (US-02.2): the full label text, per 100 g, as
-- printed on the package. Optional: an empty string means not provided, so
-- existing rows and the on-sale label check (domain rule 6) are unchanged.
alter table public.products
  add column if not exists nutrition text not null default '';

comment on column public.products.nutrition is
  '營養標示全文（每 100 公克）。空字串代表未提供；不影響上架的食品標示檢查。';
