-- 21.2 (#41): a coupon code names one coupon.
-- Rules mirror lib/coupons/rules.ts (couponTermsDiffer, couponCodeTaken); change both together.
--   * issue_coupon looked a coupon up by code and used it as it was, so an admin who typed an
--     old code with a new discount or end date handed out the old coupon without being told.
--   * The same code with the same terms still hands the coupon to members who do not have it.
--     With other terms the call is refused, and nothing is created or handed out.
--   * The end date is compared by Taipei day: the form takes a day and the list shows a day.
--   * Two admins creating one code at the same moment: the second waits, then gets the same check.

create or replace function public.issue_coupon(p_coupon jsonb, p_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_coupon ->> 'code'));
  v_title text := trim(p_coupon ->> 'title');
  v_kind text := p_coupon ->> 'kind';
  v_value integer := (p_coupon ->> 'value')::integer;
  v_max integer := nullif(p_coupon ->> 'max_discount', '')::integer;
  v_min integer := coalesce(nullif(p_coupon ->> 'min_subtotal', '')::integer, 0);
  v_category text := nullif(trim(p_coupon ->> 'category'), '');
  v_ends timestamptz := (p_coupon ->> 'ends_at')::timestamptz;
  v_coupon public.coupons%rowtype;
  v_count integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_coupon from public.coupons where code = v_code;
  if not found then
    insert into public.coupons (code, title, kind, value, max_discount, min_subtotal, category, starts_at, ends_at)
      values (v_code, v_title, v_kind, v_value, v_max, v_min, v_category,
        coalesce(nullif(p_coupon ->> 'starts_at', '')::timestamptz, now()), v_ends)
      on conflict (code) do nothing
      returning * into v_coupon;
    if not found then select * into v_coupon from public.coupons where code = v_code; end if;
  end if;
  if (v_coupon.title, v_coupon.kind, v_coupon.value, v_coupon.max_discount, v_coupon.min_subtotal, v_coupon.category,
      (v_coupon.ends_at at time zone 'Asia/Taipei')::date)
    is distinct from (v_title, v_kind, v_value, v_max, v_min, v_category, (v_ends at time zone 'Asia/Taipei')::date) then
    return jsonb_build_object('ok', false, 'code', 'CODE_TAKEN', 'message',
      '代碼 ' || v_code || ' 已經用在另一張券「' || v_coupon.title || '」，內容和這次填的不同。請換一個代碼；要補發原本的券，請填相同的內容。');
  end if;
  with added as (
    insert into public.member_coupons (member_id, coupon_id)
      select m.id, v_coupon.id from public.members m
      where m.role = 'customer' and (nullif(p_phone, '') is null or m.phone = p_phone)
    on conflict (member_id, coupon_id) do nothing
    returning 1
  )
  select count(*)::integer into v_count from added;
  return jsonb_build_object('ok', true, 'coupon_id', v_coupon.id, 'issued', v_count);
end;
$$;

revoke execute on function public.issue_coupon(jsonb, text) from public, anon;
grant execute on function public.issue_coupon(jsonb, text) to authenticated;
