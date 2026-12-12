-- Stage 2: manual cancellation for pending orders (owner or admin) and
-- admin refund flow (restock before handoff; never restock after frozen
-- delivery/pickup handoff; safe non-negative points settlement).

create or replace function public.cancel_order(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.member_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'message', '只有待付款訂單才能取消');
  end if;

  delete from public.stock_reservations where order_id = v_order.id;

  if v_order.member_id is not null and v_order.points_used > 0 then
    perform 1 from public.members where id = v_order.member_id for update;
    perform public._add_points(
      v_order.member_id,
      v_order.points_used,
      '訂單 ' || v_order.number || ' 取消，退回折抵點數',
      v_order.id
    );
  end if;

  update public.orders
    set status = 'cancelled', expires_at = null
    where id = v_order.id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

create or replace function public.refund_order(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_location text;
  v_item record;
  v_lot_id text;
  v_restocked boolean := false;
  v_earned integer;
  v_balance integer;
  v_clawback integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.status not in ('paid', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'picked_up') then
    return jsonb_build_object('ok', false, 'message', '目前訂單狀態無法退款');
  end if;

  -- Restock only when frozen meals have not left our cold chain (warehouse/store freezer).
  if v_order.status in ('paid', 'preparing', 'ready_for_pickup') then
    v_location := case
      when v_order.fulfillment = 'pickup' then coalesce(v_order.pickup_location_id, public._location_for('pickup'))
      else public._location_for('delivery')
    end;

    for v_item in
      select product_id, qty
      from public.order_items
      where order_id = v_order.id
      order by product_id
    loop
      select l.id into v_lot_id
      from public.inventory_lots l
      where l.product_id = v_item.product_id
        and l.location_id = v_location
        and l.expires_on >= (now() at time zone 'Asia/Taipei')::date
      order by l.expires_on, l.id
      limit 1
      for update;

      if found then
        update public.inventory_lots set qty = qty + v_item.qty where id = v_lot_id;
        insert into public.stock_adjustments (lot_id, delta, reason, actor_id)
        values (v_lot_id, v_item.qty, '訂單 ' || v_order.number || ' 退款回補', auth.uid());
        v_restocked := true;
      end if;
    end loop;
  end if;

  -- Settle member points safely without violating members.points >= 0.
  if v_order.member_id is not null then
    perform 1 from public.members where id = v_order.member_id for update;

    if v_order.points_used > 0 then
      perform public._add_points(
        v_order.member_id,
        v_order.points_used,
        '訂單 ' || v_order.number || ' 退款，退回折抵點數',
        v_order.id
      );
    end if;

    v_earned := public._points_earned_for(v_order.total);
    if v_earned > 0 then
      select points into v_balance from public.members where id = v_order.member_id;
      v_clawback := least(coalesce(v_balance, 0), v_earned);
      if v_clawback > 0 then
        perform public._add_points(
          v_order.member_id,
          -v_clawback,
          '訂單 ' || v_order.number || ' 退款，收回累點',
          v_order.id
        );
      end if;
    end if;
  end if;

  -- Preserve pickup_token for audit; status = 'refunded' prevents redemption at /store.
  update public.orders
    set status = 'refunded', expires_at = null
    where id = v_order.id;

  return jsonb_build_object('ok', true, 'restocked', v_restocked);
end;
$$;

revoke execute on function public.refund_order(uuid) from public, anon;
grant execute on function public.refund_order(uuid) to authenticated;
