-- Stage 3: minimal-disclosure member points lookup for store POS and
-- point redemption support inside pos_sale using shared _compute_order_quote.

-- 1. Staff/admin lookup returning only display_name and points (domain rule 8).
create or replace function public.lookup_member_for_pos(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := trim(coalesce(p_phone, ''));
  v_member record;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_phone = '' then
    return jsonb_build_object('found', false);
  end if;

  select display_name, points into v_member
  from public.members
  where phone = v_phone;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'display_name', v_member.display_name,
    'points', v_member.points
  );
end;
$$;

revoke execute on function public.lookup_member_for_pos(text) from public, anon;
grant execute on function public.lookup_member_for_pos(text) to authenticated;

-- 2. Replace 3-arg pos_sale with 4-arg version (p_use_points default false) so
--    both existing 3-arg callers and new 4-arg callers work without ambiguity.
drop function if exists public.pos_sale(jsonb, text, text);

create or replace function public.pos_sale(
  p_lines jsonb,
  p_location text,
  p_member_phone text,
  p_use_points boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_has_member boolean := false;
  v_line record;
  v_product public.products%rowtype;
  v_available integer;
  v_subtotal integer := 0;
  v_quote record;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_member_phone is not null and trim(p_member_phone) <> '' then
    select * into v_member from public.members where phone = trim(p_member_phone) for update;
    if not found then
      return jsonb_build_object('ok', false, 'message', '查無此會員手機，可不填直接結帳');
    end if;
    v_has_member := true;
  end if;

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug and is_active;
    if not found then
      return jsonb_build_object('ok', false, 'message', '商品不存在');
    end if;
    perform 1 from public.inventory_lots where product_id = v_product.id and location_id = p_location for update;
    select coalesce(sum(l.free), 0) into v_available
      from public._inventory_lot_availability(v_product.id, p_location) l;
    if v_available < v_line.qty then
      return jsonb_build_object('ok', false, 'message', v_product.name || '門市庫存不足，目前剩 ' || v_available || ' 份');
    end if;
    v_subtotal := v_subtotal + v_product.price * v_line.qty;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'message', '請先選擇商品');
  end if;

  select * into v_quote
    from public._compute_order_quote(
      v_subtotal,
      'pickup',
      0,
      case when v_has_member then v_member.points else 0 end,
      coalesce(p_use_points, false) and v_has_member
    );

  v_number := public._next_order_number('S');
  insert into public.orders (
    id, number, member_id, channel, fulfillment, status,
    subtotal, shipping_fee, discount, points_used, total,
    pickup_location_id, picked_up_at
  )
  values (
    v_order_id, v_number,
    case when v_has_member then v_member.id else null end,
    'store', 'pickup', 'picked_up',
    v_subtotal, 0, 0, v_quote.points_used, v_quote.total,
    p_location, now()
  );

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug;
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, v_product.id, v_product.name, v_line.qty, v_product.price);
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_product.id, p_location, v_line.qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      update public.inventory_lots set qty = qty - v_lot.qty where id = v_lot.lot_id;
    end loop;
  end loop;

  if v_has_member then
    if v_quote.points_used > 0 then
      perform public._add_points(v_member.id, -v_quote.points_used, '門市消費 ' || v_number || ' 折抵', v_order_id);
    end if;
    perform public._add_points(v_member.id, public._points_earned_for(v_quote.total), '門市消費 ' || v_number || ' 累點', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

revoke execute on function public.pos_sale(jsonb, text, text, boolean) from public, anon;
grant execute on function public.pos_sale(jsonb, text, text, boolean) to authenticated;
