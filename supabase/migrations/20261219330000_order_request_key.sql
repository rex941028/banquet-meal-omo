-- 31.2 AC-3 (#171): one checkout places one order, however many times its request arrives.
-- The checkout page sends a request_key made when the page opens. place_order_once wraps
-- place_order (unchanged) and answers a repeated key with the order it already placed.
--   * A request that placed nothing (out of stock, ...) leaves no key, so the customer
--     can correct the cart and send again from the same page.
--   * The key counts within one member only: nobody is handed someone else's order.
-- Apply this before deploying the app that calls it; the current app keeps working with it.

alter table public.orders add column request_key text check (length(request_key) between 8 and 64);
create unique index orders_member_request_key_idx on public.orders (member_id, request_key) where request_key is not null;

create or replace function public.place_order_once(p_request_key text, p_lines jsonb, p_use_points boolean, p_options jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_result jsonb;
begin
  if coalesce(length(p_request_key), 0) not between 8 and 64 then
    raise exception 'invalid request key' using errcode = '22023';
  end if;
  -- A repeat waits here until the first request has committed or failed, then looks for its order.
  perform pg_advisory_xact_lock(hashtext('order_request:' || auth.uid() || ':' || p_request_key));
  select id into v_order from public.orders where member_id = auth.uid() and request_key = p_request_key;
  if found then
    return jsonb_build_object('ok', true, 'order_id', v_order, 'already', true);
  end if;

  v_result := public.place_order(p_lines, p_use_points, p_options);
  if (v_result ->> 'ok')::boolean then
    update public.orders set request_key = p_request_key where id = (v_result ->> 'order_id')::uuid;
  end if;
  return v_result;
end;
$$;

revoke execute on function public.place_order_once(text, jsonb, boolean, jsonb) from public, anon;
grant execute on function public.place_order_once(text, jsonb, boolean, jsonb) to authenticated;
