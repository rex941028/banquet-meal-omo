-- 21.3 (#87): members who picked up an order rate its dishes; 21.8: staff hide
-- unsuitable reviews and reply. Rules mirror lib/reviews/rules.ts; change both together.
--   * Only the member who placed the order, once it was picked up (picked_up or
--     returned after pickup), and only for products on that order.
--   * One review per order and product. Sending again edits it (rating, text);
--     editing never un-hides a review staff hid.
--   * 1–5 stars, text up to 300 characters (may be empty).
--   * Everyone reads reviews that are not hidden; the author and staff also see
--     hidden ones. Hidden reviews never count in the average.
--   * The name shown is a masked snapshot (「陳**」), so other members' rows in
--     members stay private.

create table public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  member_id uuid not null references public.members (id) on delete cascade,
  author_label text not null default '顧客' check (length(author_label) between 1 and 20),
  rating smallint not null check (rating between 1 and 5),
  body text not null default '' check (length(body) <= 300),
  is_hidden boolean not null default false,
  hidden_reason text check (hidden_reason is null or length(hidden_reason) <= 100),
  reply text check (reply is null or length(reply) between 1 and 300),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, product_id)
);
create index product_reviews_product_idx on public.product_reviews (product_id, created_at desc) where not is_hidden;
create index product_reviews_member_idx on public.product_reviews (member_id);

alter table public.product_reviews enable row level security;
-- Writes go through submit_review and moderate_review only.
create policy product_reviews_read on public.product_reviews for select to anon, authenticated
  using (not is_hidden or member_id = auth.uid() or public.is_staff());

-- 「陳小美」→「陳**」; a blank name shows 「顧客」.
create or replace function public._review_author_label(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when coalesce(btrim(p_name), '') = '' then '顧客' else left(btrim(p_name), 1) || '**' end;
$$;

create or replace function public.submit_review(p_order uuid, p_product uuid, p_rating integer, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  v_created boolean;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '找不到這筆訂單');
  end if;
  select * into v_order from public.orders where id = p_order;
  -- Someone else's order looks exactly like a missing one.
  if not found or v_order.member_id is distinct from v_uid then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '找不到這筆訂單');
  end if;
  if v_order.status not in ('picked_up', 'returned') then
    return jsonb_build_object('ok', false, 'code', 'NOT_PICKED_UP', 'message', '取貨後才能評價，謝謝你的耐心');
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order and product_id = p_product) then
    return jsonb_build_object('ok', false, 'code', 'NOT_IN_ORDER', 'message', '只能評價這筆訂單買過的商品');
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    return jsonb_build_object('ok', false, 'code', 'INVALID', 'message', '請選 1 到 5 顆星');
  end if;
  if length(v_body) > 300 then
    return jsonb_build_object('ok', false, 'code', 'TOO_LONG', 'message', '評價最多 300 字');
  end if;

  insert into public.product_reviews (order_id, product_id, member_id, author_label, rating, body)
  values (p_order, p_product, v_uid,
    public._review_author_label((select display_name from public.members where id = v_uid)), p_rating, v_body)
  on conflict (order_id, product_id) do update
    set rating = excluded.rating, body = excluded.body, updated_at = now()
  returning id, (xmax = 0) into v_id, v_created;
  return jsonb_build_object('ok', true, 'id', v_id, 'created', v_created);
end;
$$;

-- 21.8: staff hide or show a review and set or clear the shop's reply.
create or replace function public.moderate_review(p_id uuid, p_hidden boolean, p_reason text default null, p_reply text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_staff() then
    raise exception 'only staff can moderate reviews' using errcode = '42501';
  end if;
  if length(v_reply) > 300 or length(v_reason) > 100 then
    return jsonb_build_object('ok', false, 'message', '回覆最多 300 字、隱藏原因最多 100 字');
  end if;
  update public.product_reviews
    set is_hidden = coalesce(p_hidden, false),
        hidden_reason = case when coalesce(p_hidden, false) then v_reason end,
        reply = v_reply,
        replied_at = case when v_reply is null then null when v_reply is distinct from reply then now() else replied_at end
    where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到這則評價');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.submit_review(uuid, uuid, integer, text) from public, anon;
grant execute on function public.submit_review(uuid, uuid, integer, text) to authenticated;
revoke all on function public.moderate_review(uuid, boolean, text, text) from public, anon;
grant execute on function public.moderate_review(uuid, boolean, text, text) to authenticated;
