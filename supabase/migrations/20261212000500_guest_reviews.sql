-- Guest Reviews: verified-purchase dish reviews with banquet event attribution.

create table public.product_reviews (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  order_id    uuid not null references public.orders(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  event_id    text references public.events(id) on delete set null,
  author_name text not null,
  rating      integer not null check (rating between 1 and 5),
  comment     text not null check (char_length(trim(comment)) between 2 and 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (order_id, product_id)
);

create index product_reviews_product_created_idx
  on public.product_reviews (product_id, created_at desc);

create index product_reviews_order_idx
  on public.product_reviews (order_id);

alter table public.product_reviews enable row level security;

-- Public storefront read; table contains masked author_name only (no phone/address).
create policy "product_reviews_public_read"
  on public.product_reviews
  for select
  using (true);

-- Internal helper to mask member display names consistently with lib/reviews/mask.ts.
create or replace function public._mask_author_name(p_name text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_trimmed text := trim(coalesce(p_name, ''));
  v_len     int  := char_length(v_trimmed);
begin
  if v_len = 0 then
    return '貴賓';
  elsif v_len <= 2 then
    return substr(v_trimmed, 1, 1) || '○';
  else
    return substr(v_trimmed, 1, 1) || repeat('○', v_len - 2) || substr(v_trimmed, v_len, 1);
  end if;
end;
$$;

revoke all on function public._mask_author_name(text) from public, anon, authenticated;

-- Verified-purchase review submission/update RPC.
create or replace function public.submit_product_review(
  p_order_id   uuid,
  p_product_id uuid,
  p_rating     int,
  p_comment    text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid          uuid := auth.uid();
  v_order        public.orders%rowtype;
  v_display_name text;
  v_author       text;
  v_trimmed      text := trim(coalesce(p_comment, ''));
  v_review_id    uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found or v_order.member_id is distinct from v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_order.status not in ('paid', 'preparing', 'shipped', 'delivered', 'ready_for_pickup', 'picked_up') then
    return jsonb_build_object('ok', false, 'message', '僅限已付款的有效訂單可以留下評價');
  end if;

  if not exists (
    select 1 from public.order_items
    where order_id = p_order_id and product_id = p_product_id
  ) then
    return jsonb_build_object('ok', false, 'message', '這筆訂單未包含此商品');
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    return jsonb_build_object('ok', false, 'message', '評分需為 1 到 5 顆星');
  end if;

  if char_length(v_trimmed) < 2 or char_length(v_trimmed) > 300 then
    return jsonb_build_object('ok', false, 'message', '評價內容請輸入 2 至 300 字');
  end if;

  select display_name into v_display_name from public.members where id = v_uid;
  v_author := public._mask_author_name(v_display_name);

  insert into public.product_reviews (
    product_id, order_id, member_id, event_id, author_name, rating, comment
  )
  values (
    p_product_id, p_order_id, v_uid, v_order.event_id, v_author, p_rating, v_trimmed
  )
  on conflict (order_id, product_id) do update
    set rating      = excluded.rating,
        comment     = excluded.comment,
        author_name = excluded.author_name,
        updated_at  = now()
  returning id into v_review_id;

  return jsonb_build_object('ok', true, 'review_id', v_review_id);
end;
$$;

revoke all on function public.submit_product_review(uuid, uuid, int, text) from public, anon;
grant execute on function public.submit_product_review(uuid, uuid, int, text) to authenticated;
