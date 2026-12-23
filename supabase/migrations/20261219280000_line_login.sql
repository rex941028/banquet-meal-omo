-- 1.5 (#93): LINE Login. A LINE user is bound to one member, once, after the phone check, so the
-- same person never gets two accounts. Mirrors memoryRepo.bindLine; change both together.
--   * members.line_user_id is already unique, and members may only update display_name, so a
--     member cannot set or change it themselves.
--   * bind_member_line runs only as the service role, called by the server after the phone check.
--     A LINE user already bound to another member, or a member already bound to another LINE
--     user, is refused; binding the same pair again is harmless.

create or replace function public.bind_member_line(p_member uuid, p_line_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current text;
begin
  if p_line_user_id is null or length(trim(p_line_user_id)) = 0 or length(p_line_user_id) > 64 then
    raise exception 'invalid LINE user id' using errcode = '22023';
  end if;
  select line_user_id into v_current from public.members where id = p_member for update;
  if not found then raise exception 'member not found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.members where line_user_id = p_line_user_id and id <> p_member) then
    return jsonb_build_object('ok', false, 'code', 'LINE_TAKEN');
  end if;
  if v_current is not null and v_current <> p_line_user_id then
    return jsonb_build_object('ok', false, 'code', 'HAS_OTHER_LINE');
  end if;
  update public.members set line_user_id = p_line_user_id where id = p_member and line_user_id is null;
  return jsonb_build_object('ok', true);
exception when unique_violation then
  -- Another request bound this LINE user to someone else first.
  return jsonb_build_object('ok', false, 'code', 'LINE_TAKEN');
end;
$$;

revoke execute on function public.bind_member_line(uuid, text) from public, anon, authenticated;
grant execute on function public.bind_member_line(uuid, text) to service_role;
