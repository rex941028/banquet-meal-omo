-- US-11.1 AC-3: an order records which version of the terms and return policy the customer
-- agreed to at checkout, and when. Old orders keep their version after the policy changes.
alter table public.orders
  add column if not exists terms_version text check (char_length(terms_version) <= 20),
  add column if not exists terms_accepted_at timestamptz;

comment on column public.orders.terms_version is '下單時同意的服務條款與退換貨政策版本（lib/content/policies.ts POLICY_VERSION）。';

-- Called by the app right after place_order, as the signed-in member. Only the order's own
-- member can record it, only once, so a later call cannot rewrite the version agreed to.
create or replace function public.record_terms_consent(p_order uuid, p_version text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(trim(p_version), '') = '' or char_length(p_version) > 20 then
    raise exception 'invalid terms version' using errcode = '22023';
  end if;
  update public.orders
     set terms_version = p_version, terms_accepted_at = now()
   where id = p_order and member_id = auth.uid() and terms_version is null;
  return found;
end;
$$;

revoke execute on function public.record_terms_consent(uuid, text) from public, anon;
grant execute on function public.record_terms_consent(uuid, text) to authenticated;
