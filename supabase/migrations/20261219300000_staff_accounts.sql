-- 補充 US-14.4 (#138): staff accounts. Mirrors lib/staff/rules.ts and memory.ts; change together.
--   * Roles: admin (管理者), staff (門市店員), viewer (報表檢視, reads reports only) and customer.
--   * A disabled member counts as signed out: current_role_name() returns null for them, so every
--     staff or admin check fails on their next request. The server also bans the auth user.
--   * Only admins add staff, change roles or disable; they cannot disable themselves, and the last
--     active admin can be neither demoted nor disabled. Every change is in the audit log (#135).

alter table public.members drop constraint members_role_check;
alter table public.members add constraint members_role_check check (role in ('customer', 'staff', 'admin', 'viewer'));
alter table public.members add column disabled_at timestamptz;

create or replace function public.current_role_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.members where id = auth.uid() and disabled_at is null;
$$;

create or replace function public._audit_disabled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._audit(auth.uid(), 'role_changed', 'member', new.id::text, coalesce(new.phone, ''), null, new.role,
    case when new.disabled_at is null then '已啟用' else '已停用' end);
  return null;
end;
$$;
create trigger members_audit_disabled after update of disabled_at on public.members
  for each row when ((new.disabled_at is null) is distinct from (old.disabled_at is null))
  execute function public._audit_disabled();

create or replace function public._other_active_admins(p_member uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.members where role = 'admin' and disabled_at is null and id <> p_member;
$$;

-- AC-1 / AC-4: the member must already exist (the server creates the auth user for a new phone first).
create or replace function public.admin_add_staff(p_phone text, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('staff', 'admin', 'viewer') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_ROLE', 'message', '請選擇角色');
  end if;
  if p_phone is null or p_phone !~ '^09\d{8}$' then
    return jsonb_build_object('ok', false, 'code', 'INVALID_PHONE', 'message', '請輸入 09 開頭的 10 碼手機號碼');
  end if;
  select * into v_member from public.members where phone = p_phone for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', '找不到這個手機號碼的帳號');
  end if;
  if v_member.role <> 'customer' then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_STAFF', 'message', '這個手機號碼已經是員工');
  end if;
  update public.members set role = p_role, disabled_at = null where id = v_member.id;
  return jsonb_build_object('ok', true, 'member_id', v_member.id);
end;
$$;

create or replace function public.admin_set_staff_role(p_member uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('staff', 'admin', 'viewer') then
    return jsonb_build_object('ok', false, 'message', '請選擇角色');
  end if;
  -- Serialise admin changes so two admins cannot demote each other at once.
  perform pg_advisory_xact_lock(hashtext('staff-admins'));
  select * into v_member from public.members where id = p_member for update;
  if not found or v_member.role = 'customer' then
    return jsonb_build_object('ok', false, 'message', '找不到這位員工');
  end if;
  if v_member.role = 'admin' and p_role <> 'admin' and v_member.disabled_at is null and public._other_active_admins(p_member) = 0 then
    return jsonb_build_object('ok', false, 'message', '至少要保留一位管理者，不能把最後一位管理者降級');
  end if;
  update public.members set role = p_role where id = p_member and role <> p_role;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_set_staff_disabled(p_member uuid, p_disabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_member = auth.uid() and p_disabled then
    return jsonb_build_object('ok', false, 'message', '不能停用自己的帳號');
  end if;
  perform pg_advisory_xact_lock(hashtext('staff-admins'));
  select * into v_member from public.members where id = p_member for update;
  if not found or v_member.role = 'customer' then
    return jsonb_build_object('ok', false, 'message', '找不到這位員工');
  end if;
  if p_disabled and v_member.role = 'admin' and v_member.disabled_at is null and public._other_active_admins(p_member) = 0 then
    return jsonb_build_object('ok', false, 'message', '至少要保留一位管理者，不能停用最後一位管理者');
  end if;
  update public.members set disabled_at = case when p_disabled then now() else null end
    where id = p_member and (disabled_at is null) = p_disabled;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public._other_active_admins(uuid) from public, anon, authenticated;
revoke execute on function public.admin_add_staff(text, text) from public, anon;
revoke execute on function public.admin_set_staff_role(uuid, text) from public, anon;
revoke execute on function public.admin_set_staff_disabled(uuid, boolean) from public, anon;
grant execute on function public.admin_add_staff(text, text), public.admin_set_staff_role(uuid, text),
  public.admin_set_staff_disabled(uuid, boolean) to authenticated;
