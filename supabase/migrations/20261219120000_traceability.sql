-- 12.10 (#45): admins upload a traceability record per product lot (origin,
-- supplier, receiving date, allergens) with its certificate; customers scanning
-- the package QR see only published records of that exact lot (31.3).
-- Rules mirror lib/trace/rules.ts; change both together.
--   * A record belongs to one product and one of its lot numbers; the lot must
--     exist in inventory_lots. One record per product lot (saving again updates it).
--   * The certificate is a PDF, JPEG or PNG up to 5 MB (provisional until the
--     venue confirms), kept in the private trace-docs bucket. The server uploads
--     it first and removes it again when the record is refused, so no half-made
--     link is left behind.
--   * Only published records are visible to customers; drafts stay with staff.
-- The bucket and its policies are created idempotently so the production apply
-- package can run this file as pasted SQL.

create table public.trace_records (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  lot_no text not null check (length(trim(lot_no)) > 0),
  origin text not null check (length(trim(origin)) between 1 and 80),
  supplier text not null check (length(trim(supplier)) between 1 and 80),
  received_on date not null,
  allergens text[] not null default '{}',
  document_path text not null,
  document_name text not null,
  document_type text not null check (document_type in ('application/pdf', 'image/jpeg', 'image/png')),
  published boolean not null default false,
  published_at timestamptz,
  updated_by uuid references public.members (id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (product_id, lot_no)
);
alter table public.trace_records enable row level security;
create policy trace_records_public_read on public.trace_records for select using (published or public.is_staff());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('trace-docs', 'trace-docs', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
  on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'trace_docs_admin_insert') then
    create policy trace_docs_admin_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'trace-docs' and public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'trace_docs_admin_delete') then
    create policy trace_docs_admin_delete on storage.objects for delete to authenticated
      using (bucket_id = 'trace-docs' and public.is_admin());
  end if;
  -- Staff see every certificate; anyone may open the certificate of a published record.
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'trace_docs_read') then
    create policy trace_docs_read on storage.objects for select
      using (bucket_id = 'trace-docs' and (public.is_staff()
        or exists (select 1 from public.trace_records r where r.document_path = storage.objects.name and r.published)));
  end if;
end;
$$;

-- save_trace_record: create or update the record of one product lot. Returns
-- the certificate it replaced so the server can delete the old file.
create or replace function public.save_trace_record(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_lot text := upper(trim(coalesce(p ->> 'lot_no', '')));
  v_received date;
  v_old public.trace_records%rowtype;
  v_id uuid;
  v_publish boolean := coalesce((p ->> 'published')::boolean, false);
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_product from public.products where slug = p ->> 'product_slug';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_NOT_FOUND', 'message', '找不到這個商品');
  end if;
  if not exists (select 1 from public.inventory_lots where product_id = v_product.id and upper(lot_no) = v_lot) then
    return jsonb_build_object('ok', false, 'code', 'LOT_NOT_FOUND', 'message', v_product.name || '沒有批號 ' || v_lot || '，請先在庫存建立這個批號');
  end if;
  if length(trim(coalesce(p ->> 'origin', ''))) = 0 or length(trim(coalesce(p ->> 'supplier', ''))) = 0 then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請填寫產地與供應商');
  end if;
  begin
    v_received := (p ->> 'received_on')::date;
  exception when others then
    v_received := null;
  end;
  if v_received is null or v_received > (now() at time zone 'Asia/Taipei')::date then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '驗收日期要是今天或以前的日期');
  end if;

  select * into v_old from public.trace_records where product_id = v_product.id and lot_no = v_lot for update;
  if not found and nullif(p ->> 'document_path', '') is null then
    return jsonb_build_object('ok', false, 'code', 'DOCUMENT_REQUIRED', 'message', '請上傳檢驗證明或產銷履歷檔案');
  end if;

  insert into public.trace_records as r (product_id, lot_no, origin, supplier, received_on, allergens,
      document_path, document_name, document_type, published, published_at, updated_by)
    values (v_product.id, v_lot, trim(p ->> 'origin'), trim(p ->> 'supplier'), v_received,
      coalesce(array(select trim(x) from jsonb_array_elements_text(coalesce(p -> 'allergens', '[]'::jsonb)) x where trim(x) <> ''), '{}'),
      coalesce(nullif(p ->> 'document_path', ''), v_old.document_path),
      case when nullif(p ->> 'document_path', '') is null then v_old.document_name else p ->> 'document_name' end,
      case when nullif(p ->> 'document_path', '') is null then v_old.document_type else p ->> 'document_type' end,
      v_publish,
      case when v_publish then now() end, auth.uid())
  on conflict (product_id, lot_no) do update set
    origin = excluded.origin,
    supplier = excluded.supplier,
    received_on = excluded.received_on,
    allergens = excluded.allergens,
    document_path = excluded.document_path,
    document_name = excluded.document_name,
    document_type = excluded.document_type,
    published = excluded.published,
    published_at = case when excluded.published then coalesce(r.published_at, now()) end,
    updated_by = excluded.updated_by,
    updated_at = now()
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id,
    'replaced_path', case when v_old.id is not null and nullif(p ->> 'document_path', '') is not null
      and v_old.document_path <> p ->> 'document_path' then v_old.document_path end);
end;
$$;

revoke execute on function public.save_trace_record(jsonb) from public, anon;
grant execute on function public.save_trace_record(jsonb) to authenticated;
