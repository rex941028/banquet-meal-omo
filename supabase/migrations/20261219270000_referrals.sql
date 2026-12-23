-- 21.14 (#92): referral codes. Rules mirror lib/members/referral.ts and memory.ts; change them together.
--   * Each member has one code (R + 6 characters), made the first time they look at it.
--   * A new member may enter one friend's code, only before their first order (any status).
--     Unknown codes, their own code, a second code, or entering after ordering are refused.
--   * The new member's first pickup rewards both sides 50 points once, with a notice each.
--     A cancelled order picks nothing up, so it gives nothing; the referral waits for a pickup.
--   * A return on the rewarding order voids the referral and takes both rewards back (up to
--     each balance). A referral is rewarded at most once and never comes back after a void.
--   * Rows are written only through these functions; members read the referrals they are part of.

alter table public.point_ledger drop constraint point_ledger_kind_check;
alter table public.point_ledger add constraint point_ledger_kind_check
  check (kind in ('earn', 'redeem', 'refund', 'expire', 'clawback', 'adjust', 'birthday', 'referral'));

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'ready_for_pickup', 'pickup_reminder', 'pickup_overdue', 'points_expiring', 'back_in_stock', 'lot_recall',
    'birthday_gift', 'referral_reward')) not valid;

create table public.referral_codes (
  member_id uuid primary key references public.members (id) on delete cascade,
  code text not null unique check (code ~ '^R[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
create policy referral_codes_read on public.referral_codes for select using (member_id = auth.uid() or public.is_admin());

create table public.referrals (
  referee_id uuid primary key references public.members (id) on delete cascade,
  referrer_id uuid not null references public.members (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'rewarded', 'void')),
  order_id uuid references public.orders (id),
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  voided_at timestamptz,
  check (referee_id <> referrer_id),
  check ((status = 'pending') = (order_id is null))
);
create index referrals_referrer_idx on public.referrals (referrer_id);
create index referrals_order_idx on public.referrals (order_id);
alter table public.referrals enable row level security;
create policy referrals_read on public.referrals for select
  using (referee_id = auth.uid() or referrer_id = auth.uid() or public.is_admin());

create or replace function public._referral_code_for(p_member uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  select code into v_code from public.referral_codes where member_id = p_member;
  if found then return v_code; end if;
  loop
    v_code := 'R';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    begin
      insert into public.referral_codes (member_id, code) values (p_member, v_code);
      return v_code;
    exception when unique_violation then
      -- Another request made this member's code first, or the code is taken: read or retry.
      select code into v_code from public.referral_codes where member_id = p_member;
      if found then return v_code; end if;
    end;
  end loop;
end;
$$;

create or replace function public.my_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  return public._referral_code_for(auth.uid());
end;
$$;

create or replace function public.apply_referral_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  v_referrer uuid;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  -- One decision per member at a time.
  perform 1 from public.members where id = v_uid for update;
  select member_id into v_referrer from public.referral_codes where code = v_code;
  if v_code = '' or v_referrer is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '查無這組推薦碼，請確認後再輸入');
  end if;
  if v_referrer = v_uid then
    return jsonb_build_object('ok', false, 'code', 'SELF', 'message', '不能輸入自己的推薦碼');
  end if;
  if exists (select 1 from public.referrals where referee_id = v_uid) then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_USED', 'message', '你已經輸入過推薦碼，每位會員只能使用一次');
  end if;
  if exists (select 1 from public.orders where member_id = v_uid) then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_ORDERED', 'message', '推薦碼要在第一次下單前輸入，你已經下過單了');
  end if;
  insert into public.referrals (referee_id, referrer_id) values (v_uid, v_referrer);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public._reward_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref public.referrals%rowtype;
  v_member uuid;
begin
  update public.referrals set status = 'rewarded', order_id = new.id, rewarded_at = now()
    where referee_id = new.member_id and status = 'pending'
    returning * into v_ref;
  if not found then return null; end if;
  foreach v_member in array array[v_ref.referee_id, v_ref.referrer_id] loop
    perform public._add_points(v_member, 50, '推薦好禮（訂單 ' || new.number || ' 取貨）', null, 'referral');
    insert into public.notifications (member_id, kind) values (v_member, 'referral_reward');
  end loop;
  return null;
end;
$$;
create trigger orders_reward_referral after update of status on public.orders
  for each row when (new.status = 'picked_up' and old.status is distinct from 'picked_up' and new.member_id is not null)
  execute function public._reward_referral();

create or replace function public._void_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref public.referrals%rowtype;
  v_number text;
  v_member uuid;
  v_take integer;
begin
  update public.referrals set status = 'void', voided_at = now()
    where order_id = new.order_id and status = 'rewarded'
    returning * into v_ref;
  if not found then return null; end if;
  select number into v_number from public.orders where id = new.order_id;
  foreach v_member in array array[v_ref.referee_id, v_ref.referrer_id] loop
    perform public._expire_member_points(v_member);
    select least(50, points) into v_take from public.members where id = v_member for update;
    if v_take > 0 then
      perform public._add_points(v_member, -v_take, '推薦訂單 ' || v_number || ' 退貨，收回推薦點數', null, 'clawback');
    end if;
  end loop;
  return null;
end;
$$;
create trigger order_returns_void_referral after insert on public.order_returns
  for each row execute function public._void_referral();

revoke execute on function public._referral_code_for(uuid) from public, anon, authenticated;
revoke execute on function public._reward_referral() from public, anon, authenticated;
revoke execute on function public._void_referral() from public, anon, authenticated;
revoke execute on function public.my_referral_code() from public, anon;
grant execute on function public.my_referral_code() to authenticated;
revoke execute on function public.apply_referral_code(text) from public, anon;
grant execute on function public.apply_referral_code(text) to authenticated;
