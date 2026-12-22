-- 補充 US-14.3 (#137): back-office notifications. The list is built from what is waiting now
-- (transfers, stock alerts, chat hand-offs, new reviews); only each staff member's read marks
-- are stored, so one person reading never changes another's count.
create table public.admin_inbox_reads (
  staff_id uuid not null references public.members (id) on delete cascade,
  item_key text not null check (length(item_key) between 1 and 120),
  read_at timestamptz not null default now(),
  primary key (staff_id, item_key)
);
alter table public.admin_inbox_reads enable row level security;
create policy admin_inbox_reads_own_read on public.admin_inbox_reads for select
  using (staff_id = auth.uid() and public.is_staff());
create policy admin_inbox_reads_own_insert on public.admin_inbox_reads for insert
  with check (staff_id = auth.uid() and public.is_staff());
revoke all on public.admin_inbox_reads from anon, authenticated;
grant select, insert on public.admin_inbox_reads to authenticated;
