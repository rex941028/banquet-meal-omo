-- Stage 1: product image storage bucket, seeded dish photos, and admin
-- inventory lot creation RPC with audit log.

-- 1. Public storage bucket for product photos (read: public, write: admin only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert
  on storage.objects for insert
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_admin_update on storage.objects;
create policy product_images_admin_update
  on storage.objects for update
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete
  on storage.objects for delete
  using (bucket_id = 'product-images' and public.is_admin());

-- 2. Backfill seeded dish photos if not already set.
update public.products
set image_url = '/images/products/' || slug || '.jpg'
where image_url is null
  and slug in ('fo-tiao-qiang', 'hong-xun-mi-gao', 'dong-po-rou', 'yu-chi-geng', 'wu-liu-ju');

-- 3. Admin RPC to add a new inventory lot and record an initial stock adjustment.
--    Intentionally allows any non-null expiry date so admins can backfill or
--    demonstrate expired/expiring lots; expired lots remain excluded from
--    product_availability() and FEFO allocation.
create or replace function public.create_inventory_lot(
  p_product uuid,
  p_location text,
  p_lot_no text,
  p_expires_on date,
  p_qty integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot_no text := trim(coalesce(p_lot_no, ''));
  v_lot_id text;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_product is null or not exists (select 1 from public.products where id = p_product) then
    return jsonb_build_object('ok', false, 'message', '找不到指定的商品');
  end if;
  if p_location is null or not exists (select 1 from public.locations where id = p_location) then
    return jsonb_build_object('ok', false, 'message', '找不到指定的庫存據點');
  end if;
  if v_lot_no = '' then
    return jsonb_build_object('ok', false, 'message', '請填寫批號');
  end if;
  if p_expires_on is null then
    return jsonb_build_object('ok', false, 'message', '請選擇有效期限');
  end if;
  if p_qty is null or p_qty <= 0 then
    return jsonb_build_object('ok', false, 'message', '進貨數量必須大於 0');
  end if;
  if exists (
    select 1 from public.inventory_lots
    where product_id = p_product and location_id = p_location and lot_no = v_lot_no
  ) then
    return jsonb_build_object('ok', false, 'message', '此商品在該據點已有相同批號');
  end if;

  insert into public.inventory_lots (product_id, location_id, lot_no, expires_on, qty)
  values (p_product, p_location, v_lot_no, p_expires_on, p_qty)
  returning id into v_lot_id;

  insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
  values (v_lot_id, p_qty, '新批次入庫', auth.uid());

  return jsonb_build_object('ok', true, 'lot_id', v_lot_id);
end;
$$;

revoke execute on function public.create_inventory_lot(uuid, text, text, date, integer) from public, anon;
grant execute on function public.create_inventory_lot(uuid, text, text, date, integer) to authenticated;
