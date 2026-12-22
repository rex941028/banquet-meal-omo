-- US-12.3 (#85): members ask to hear when a sold-out dish is back. Rules mirror
-- notifyRestocked in lib/data/memory.ts; change both together.
--   * A member sees, adds and removes only their own requests; one per product.
--   * Only a product on sale can be requested.
--   * When the product can be bought at the pickup store again, notify_restocked
--     sends one back_in_stock notice per request and deletes the request in the same
--     statement, so a re-run or a quick sell-out never sends it twice.
--   * It runs right after stock is added to a lot (trigger) and from the 5-minute
--     cron, which also catches stock freed by cancelled or expired orders.

create table public.restock_requests (
  member_id uuid not null references public.members (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, product_id)
);
create index restock_requests_product_idx on public.restock_requests (product_id);

alter table public.restock_requests enable row level security;
create policy restock_requests_read_own on public.restock_requests for select to authenticated
  using (member_id = auth.uid());
create policy restock_requests_insert_own on public.restock_requests for insert to authenticated
  with check (
    member_id = auth.uid()
    and exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy restock_requests_delete_own on public.restock_requests for delete to authenticated
  using (member_id = auth.uid());

-- The notice links to the product.
alter table public.notifications add column product_id uuid references public.products (id) on delete set null;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'ready_for_pickup', 'pickup_reminder', 'pickup_overdue', 'points_expiring', 'back_in_stock')) not valid;

create or replace function public.notify_restocked()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sent integer;
begin
  with ready as (
    select r.member_id, r.product_id
    from public.restock_requests r
    join public.products p on p.id = r.product_id and p.is_active
    join public.product_availability() a on a.product_id = r.product_id and a.location_id = public._pickup_location()
    where a.available > 0
  ),
  cleared as (
    delete from public.restock_requests r
    using ready
    where r.member_id = ready.member_id and r.product_id = ready.product_id
    returning r.member_id, r.product_id
  )
  insert into public.notifications (member_id, kind, product_id)
  select member_id, 'back_in_stock', product_id from cleared;
  get diagnostics v_sent = row_count;
  return v_sent;
end;
$$;
revoke all on function public.notify_restocked() from public, anon, authenticated;
grant execute on function public.notify_restocked() to service_role;

create or replace function public._notify_restocked_on_lot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.notify_restocked();
  return null;
end;
$$;
revoke all on function public._notify_restocked_on_lot() from public, anon, authenticated;

-- Only when stock goes up: picking up and selling never run it.
create trigger inventory_lots_notify_restocked_insert
  after insert on public.inventory_lots
  for each row
  when (new.qty > 0)
  execute function public._notify_restocked_on_lot();
create trigger inventory_lots_notify_restocked_update
  after update of qty on public.inventory_lots
  for each row
  when (new.qty > old.qty)
  execute function public._notify_restocked_on_lot();

-- The LINE sender also needs the product for the link.
drop function public.claim_notification_deliveries(integer, timestamptz);
create function public.claim_notification_deliveries(p_limit integer default 50, p_now timestamptz default now())
returns table (id uuid, kind text, line_user_id text, order_id uuid, order_number text, attempts integer, product_slug text)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select d.id from public.notification_deliveries d
    where d.status = 'pending' and d.next_attempt_at <= p_now
    order by d.next_attempt_at
    limit greatest(p_limit, 0)
    for update skip locked
  )
  update public.notification_deliveries d
    set attempts = d.attempts + 1, next_attempt_at = p_now + interval '10 minutes'
  from due, public.notifications n
  join public.members m on m.id = n.member_id
  left join public.orders o on o.id = n.order_id
  left join public.products p on p.id = n.product_id and p.is_active
  where d.id = due.id and n.id = d.notification_id
  returning d.id, n.kind, m.line_user_id, n.order_id, o.number, d.attempts, p.slug;
end;
$$;
revoke execute on function public.claim_notification_deliveries(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(integer, timestamptz) to service_role;
