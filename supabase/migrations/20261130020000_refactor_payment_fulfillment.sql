-- Refactor Item 1: split payment verification, reservation deduction, and order fulfillment
-- while preserving commit_payment's external RPC signature, transaction boundary, and behavior.

create or replace function public._deduct_order_reservations(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.inventory_lots l set qty = l.qty - r.qty
    from (
      select lot_id, sum(qty) as qty
      from public.stock_reservations
      where order_id = p_order_id
      group by lot_id
    ) r
    where l.id = r.lot_id;
  delete from public.stock_reservations where order_id = p_order_id;
end;
$$;

create or replace function public._fulfill_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return;
  end if;

  if v_order.fulfillment = 'pickup' then
    loop
      v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
      exit when not exists (
        select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
      );
    end loop;
    update public.orders
      set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null
      where id = v_order.id;
  else
    update public.orders
      set status = 'paid', expires_at = null
      where id = v_order.id;
  end if;

  if v_order.member_id is not null then
    perform public._add_points(
      v_order.member_id,
      floor(v_order.total / 100)::integer,
      '訂單 ' || v_order.number || ' 累點',
      v_order.id
    );
    insert into public.notifications (member_id, kind, order_id)
      values (
        v_order.member_id,
        case when v_order.fulfillment = 'pickup' then 'ready_for_pickup' else 'order_paid' end,
        v_order.id
      );
  end if;
end;
$$;

create or replace function public.commit_payment(p_trade_no text, p_amount integer, p_raw jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where number = p_trade_no for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  end if;
  if exists (select 1 from public.payments where merchant_trade_no = p_trade_no) then
    return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', true);
  end if;
  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'reason', 'NOT_PENDING');
  end if;
  if v_order.total <> p_amount then
    return jsonb_build_object('ok', false, 'reason', 'AMOUNT_MISMATCH');
  end if;

  insert into public.payments (merchant_trade_no, order_id, rtn_code, trade_amount, raw)
    values (p_trade_no, v_order.id, coalesce(p_raw ->> 'RtnCode', '1'), p_amount, coalesce(p_raw, '{}'));

  perform public._deduct_order_reservations(v_order.id);
  perform public._fulfill_paid_order(v_order.id);

  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'already', false);
end;
$$;
