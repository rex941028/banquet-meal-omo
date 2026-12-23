-- 補充 US-14.1 (#135): back-office audit log. Mirrors lib/audit/rules.ts and memory.ts; change together.
--   * The database writes an entry itself whenever staff confirm a transfer, hand over an order,
--     pay a refund, change a price, add a lot, adjust stock or change a member's role. The actor is
--     the signed-in staff member; jobs and seeds with no signed-in user are not logged.
--   * Entries are insert-only: no role, admins and the service role included, may update or
--     delete them. A large refund's second sign-off is a separate insert-only row.
--   * Only admins read the log.

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid not null references public.members (id),
  action text not null check (action in
    ('payment_confirmed', 'pickup_redeemed', 'refund_paid', 'price_changed', 'lot_created', 'stock_adjusted', 'role_changed')),
  target_type text not null check (target_type in ('order', 'refund', 'product', 'lot', 'member')),
  target_id text not null,
  target_label text not null default '',
  amount integer,
  before_value text,
  after_value text,
  needs_review boolean not null default false
);
create index admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index admin_audit_log_review_idx on public.admin_audit_log (created_at) where needs_review;

create table public.admin_audit_reviews (
  audit_id uuid primary key references public.admin_audit_log (id),
  reviewer_id uuid not null references public.members (id),
  created_at timestamptz not null default now()
);

alter table public.admin_audit_log enable row level security;
alter table public.admin_audit_reviews enable row level security;
create policy admin_audit_log_read on public.admin_audit_log for select using (public.is_admin());
create policy admin_audit_reviews_read on public.admin_audit_reviews for select using (public.is_admin());

create or replace function public._audit_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception '操作紀錄只能新增，不能修改或刪除' using errcode = '42501';
end;
$$;
create trigger admin_audit_log_immutable before update or delete on public.admin_audit_log
  for each row execute function public._audit_immutable();
create trigger admin_audit_log_no_truncate before truncate on public.admin_audit_log
  for each statement execute function public._audit_immutable();
create trigger admin_audit_reviews_immutable before update or delete on public.admin_audit_reviews
  for each row execute function public._audit_immutable();
create trigger admin_audit_reviews_no_truncate before truncate on public.admin_audit_reviews
  for each statement execute function public._audit_immutable();

create or replace function public._audit(
  p_actor uuid, p_action text, p_target_type text, p_target_id text, p_label text,
  p_amount integer, p_before text, p_after text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_actor is null then return; end if;
  insert into public.admin_audit_log
    (actor_id, action, target_type, target_id, target_label, amount, before_value, after_value, needs_review)
  values
    (p_actor, p_action, p_target_type, p_target_id, coalesce(p_label, ''), p_amount, p_before, p_after,
     p_action = 'refund_paid' and coalesce(p_amount, 0) > 2000);
end;
$$;

create or replace function public._audit_payment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(coalesce(new.confirmed_by, auth.uid()), 'payment_confirmed', 'order', new.order_id::text,
    (select number from public.orders where id = new.order_id), new.amount, null, null);
  return null;
end;
$$;
create trigger payments_audit after insert on public.payments for each row execute function public._audit_payment();

create or replace function public._audit_pickup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(), 'pickup_redeemed', 'order', new.id::text, new.number, new.total, null, null);
  return null;
end;
$$;
create trigger orders_audit_pickup after update of status on public.orders
  for each row when (new.status = 'picked_up' and old.status is distinct from 'picked_up')
  execute function public._audit_pickup();

create or replace function public._audit_refund()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(coalesce(new.refunded_by, auth.uid()), 'refund_paid', 'refund', new.id::text,
    (select number from public.orders where id = new.order_id), new.amount, null, null);
  return null;
end;
$$;
create trigger order_refunds_audit after update of refunded_at on public.order_refunds
  for each row when (old.refunded_at is null and new.refunded_at is not null)
  execute function public._audit_refund();

create or replace function public._audit_price()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(), 'price_changed', 'product', new.id::text, new.slug, new.price, old.price::text, new.price::text);
  return null;
end;
$$;
create trigger products_audit_price after update of price on public.products
  for each row when (new.price is distinct from old.price)
  execute function public._audit_price();

create or replace function public._audit_lot()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(), 'lot_created', 'lot', new.id, new.lot_no, null, null, new.qty::text);
  return null;
end;
$$;
create trigger inventory_lots_audit after insert on public.inventory_lots for each row execute function public._audit_lot();

create or replace function public._audit_adjustment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lot public.inventory_lots%rowtype;
begin
  select * into v_lot from public.inventory_lots where id = new.lot_id;
  perform public._audit(coalesce(new.actor_id, auth.uid()), 'stock_adjusted', 'lot', new.lot_id, v_lot.lot_no, null,
    (v_lot.qty - new.delta)::text, v_lot.qty::text || '（' || new.reason || '）');
  return null;
end;
$$;
create trigger stock_adjustments_audit after insert on public.stock_adjustments for each row execute function public._audit_adjustment();

create or replace function public._audit_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(), 'role_changed', 'member', new.id::text, coalesce(new.phone, ''), null, old.role, new.role);
  return null;
end;
$$;
create trigger members_audit_role after update of role on public.members
  for each row when (new.role is distinct from old.role)
  execute function public._audit_role();

-- AC-5: another administrator signs off a refund over NT$2,000.
create or replace function public.review_audit_entry(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry public.admin_audit_log%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_entry from public.admin_audit_log where id = p_id;
  if not found or not v_entry.needs_review then
    return jsonb_build_object('ok', false, 'message', '這筆紀錄不需要覆核');
  end if;
  if exists (select 1 from public.admin_audit_reviews where audit_id = p_id) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_entry.actor_id = auth.uid() then
    return jsonb_build_object('ok', false, 'message', '要由另一位管理者覆核，不能覆核自己的操作');
  end if;
  insert into public.admin_audit_reviews (audit_id, reviewer_id) values (p_id, auth.uid()) on conflict do nothing;
  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke all on public.admin_audit_log, public.admin_audit_reviews from anon, authenticated;
grant select on public.admin_audit_log, public.admin_audit_reviews to authenticated;
revoke execute on function public._audit(uuid, text, text, text, text, integer, text, text) from public, anon, authenticated;
revoke execute on function public.review_audit_entry(uuid) from public, anon;
grant execute on function public.review_audit_entry(uuid) to authenticated;
