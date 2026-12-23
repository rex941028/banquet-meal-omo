-- 3.2 (#86): members save dishes to 我的收藏. Rules mirror lib/favorites/rules.ts.
--   * A member sees, adds and removes only their own rows.
--   * Only a product on sale can be saved; a saved product that later goes off sale
--     stays in the list (shown as 已下架) until the member removes it.
--   * Products RLS hides inactive products from members, so the list is read through
--     list_my_favorites (security definer, own rows only).

create table public.favorites (
  member_id uuid not null references public.members (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, product_id)
);
create index favorites_member_idx on public.favorites (member_id, created_at desc);

alter table public.favorites enable row level security;
create policy favorites_read_own on public.favorites for select to authenticated
  using (member_id = auth.uid());
create policy favorites_insert_own on public.favorites for insert to authenticated
  with check (
    member_id = auth.uid()
    and exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy favorites_delete_own on public.favorites for delete to authenticated
  using (member_id = auth.uid());

create or replace function public.list_my_favorites()
returns table (product jsonb, favorited_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select to_jsonb(p), f.created_at
  from public.favorites f
  join public.products p on p.id = f.product_id
  where f.member_id = auth.uid()
  order by f.created_at desc;
$$;

revoke all on function public.list_my_favorites() from public, anon;
grant execute on function public.list_my_favorites() to authenticated;
