-- Phase 2A: Bank transfer (24h countdown, no auto-cancel), staff confirm/cancel mutual
-- exclusion, idempotent voucher issuance & unified wallet, and atomic pickup physical
-- stock deduction with temperature check & lot binding.

-- 1. Extend orders and notifications schemas.
alter table public.orders
  drop constraint if exists orders_payment_method_check;

alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method in ('bank_transfer', 'card', 'atm', 'cvs'));

alter table public.orders
  add column if not exists transfer_confirmed_by uuid references public.members (id),
  add column if not exists transfer_confirmed_at timestamptz,
  add column if not exists transfer_note text,
  add column if not exists pickup_slot_label text,
  add column if not exists temperature_checked boolean not null default false,
  add column if not exists bound_lot_no text;

alter table public.notifications
  drop constraint if exists notifications_kind_check;

alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('order_paid', 'ready_for_pickup', 'shipped', 'voucher_issued', 'order_cancelled'));

alter table public.notifications
  add column if not exists message text not null default '',
  add column if not exists link_path text,
  add column if not exists channel_status text not null default 'sent';

-- 2. Unified wallet vouchers table (33.1 / 33.3).
create table public.vouchers (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  kind                text not null check (kind in ('pickup', 'redemption', 'coupon')),
  status              text not null check (status in ('active', 'used', 'expired', 'void', 'issue_failed')),
  member_id           uuid not null references public.members (id) on delete cascade,
  order_id            uuid references public.orders (id) on delete cascade,
  location_id         text references public.locations (id),
  slot_label          text not null default '門市營業時間內',
  title               text not null,
  rules               text not null default '',
  valid_until         timestamptz not null,
  issued_at           timestamptz not null default now(),
  used_at             timestamptz,
  used_by             uuid references public.members (id),
  bound_lot_no        text,
  temperature_checked boolean not null default false,
  failure_reason      text
);

create unique index vouchers_unique_active_order_pickup
  on public.vouchers (order_id)
  where order_id is not null and kind = 'pickup' and status in ('active', 'used');

create index vouchers_member_idx on public.vouchers (member_id, issued_at desc);

alter table public.vouchers enable row level security;

create policy "vouchers_owner_or_staff_read"
  on public.vouchers
  for select
  using (member_id = auth.uid() or public.is_staff());

-- 3. Update place_order to support 'bank_transfer' with 24-hour countdown while
-- preserving all 20261212000100 inventory hardening.
create or replace function public.place_order(
  p_lines jsonb,
  p_fulfillment text,
  p_event_id text,
  p_use_points boolean,
  p_payment_method text,
  p_address jsonb,
  p_channel text default 'online'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members%rowtype;
  v_location text := public._location_for(p_fulfillment);
  v_line record;
  v_product public.products%rowtype;
  v_available integer;
  v_subtotal integer := 0;
  v_event_discount integer := 0;
  v_quote record;
  v_event_id text := null;
  v_order_id uuid := gen_random_uuid();
  v_number text;
  v_lot record;
  v_hold interval;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE', 'message', '請先登入');
  end if;
  if p_fulfillment not in ('delivery', 'pickup')
     or p_payment_method not in ('bank_transfer', 'card', 'atm', 'cvs') then
    raise exception 'invalid fulfillment or payment method';
  end if;
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;
  if p_fulfillment = 'delivery' and p_address is null then
    return jsonb_build_object('ok', false, 'code', 'ADDRESS_REQUIRED', 'message', '請填寫收件地址');
  end if;

  select * into v_member from public.members where id = auth.uid() for update;

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug;
    if not found or not v_product.is_active or v_product.status <> 'ready' then
      return jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE',
        'message', '有商品已下架，請回購物車確認', 'slug', v_line.slug);
    end if;
    perform 1 from public.inventory_lots
      where product_id = v_product.id and location_id = v_location for update;
    select coalesce(sum(l.free), 0) into v_available
      from public._inventory_lot_availability(v_product.id, v_location) l;
    if v_available < v_line.qty then
      return jsonb_build_object('ok', false, 'code', 'OUT_OF_STOCK',
        'message', v_product.name || case when p_fulfillment = 'pickup' then '門市自取' else '冷凍宅配' end
                   || '庫存不足，目前剩 ' || v_available || ' 份',
        'slug', v_product.slug, 'remaining', v_available);
    end if;
    v_subtotal := v_subtotal + v_product.price * v_line.qty;
  end loop;

  if v_subtotal = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART', 'message', '購物車是空的');
  end if;

  if p_event_id is not null then
    select id, case when now() <= valid_until then discount_amount else 0 end
      into v_event_id, v_event_discount
      from public.events where id = p_event_id;
    v_event_discount := coalesce(v_event_discount, 0);
  end if;

  select * into v_quote
    from public._compute_order_quote(v_subtotal, p_fulfillment, v_event_discount, v_member.points, p_use_points);
  v_hold := case
    when p_payment_method = 'bank_transfer' then interval '24 hours'
    when p_payment_method = 'card' then interval '30 minutes'
    else interval '3 days'
  end;
  v_number := public._next_order_number();

  insert into public.orders (id, number, member_id, channel, event_id, fulfillment, status, payment_method,
    subtotal, shipping_fee, discount, points_used, total, pickup_location_id, shipping_address, expires_at)
  values (v_order_id, v_number, v_member.id,
    case when v_event_id is not null then 'qr' else coalesce(nullif(p_channel, 'qr'), 'online') end,
    v_event_id, p_fulfillment, 'pending_payment', p_payment_method,
    v_subtotal, v_quote.shipping_fee, v_quote.discount, v_quote.points_used, v_quote.total,
    case when p_fulfillment = 'pickup' then v_location end, p_address, now() + v_hold);

  for v_line in select * from public._normalize_order_lines(p_lines) loop
    select * into v_product from public.products where slug = v_line.slug;
    insert into public.order_items (order_id, product_id, name, qty, unit_price)
      values (v_order_id, v_product.id, v_product.name, v_line.qty, v_product.price);
    for v_lot in
      select a.lot_id, a.qty
      from public._allocate_inventory(v_product.id, v_location, v_line.qty)
        with ordinality as a(lot_id, qty, position)
      order by a.position
    loop
      insert into public.stock_reservations (order_id, lot_id, qty) values (v_order_id, v_lot.lot_id, v_lot.qty);
    end loop;
  end loop;

  if v_quote.points_used > 0 then
    perform public._add_points(v_member.id, -v_quote.points_used, '訂單 ' || v_number || ' 折抵', v_order_id);
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

-- 4. Update release_expired so bank_transfer orders are NEVER auto-cancelled or auto-restocked.
create or replace function public.release_expired()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_count integer := 0;
begin
  for v_order in
    select * from public.orders
    where status = 'pending_payment'
      and expires_at < now()
      and coalesce(payment_method, '') <> 'bank_transfer'
    for update skip locked
  loop
    delete from public.stock_reservations where order_id = v_order.id;
    if v_order.member_id is not null and v_order.points_used > 0 then
      perform public._add_points(v_order.member_id, v_order.points_used,
        '訂單 ' || v_order.number || ' 未付款，退回折抵點數', v_order.id);
    end if;
    update public.orders set status = 'cancelled' where id = v_order.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 5. Staff confirms bank transfer (31.2 + 33.3):
--    - Pickup orders keep stock_reservations intact (physical stock is deducted at pickup!)
--      and idempotently issue a unique pickup voucher to public.vouchers.
--    - Overdue (> 24h) orders cannot be auto-confirmed (unsettled policy #17).
create or replace function public.confirm_bank_transfer(p_order uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid := auth.uid();
  v_order public.orders%rowtype;
  v_existing_code text;
  v_token text;
  v_voucher_code text;
begin
  if v_staff is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.payment_method <> 'bank_transfer' then
    return jsonb_build_object('ok', false, 'message', '此訂單非銀行轉帳付款，無法執行門市轉帳作業');
  end if;

  if v_order.transfer_confirmed_at is not null
     and v_order.status in ('ready_for_pickup', 'paid', 'preparing', 'shipped', 'delivered', 'picked_up') then
    select code into v_existing_code from public.vouchers
      where order_id = v_order.id and kind = 'pickup' and status in ('active', 'used')
      limit 1;
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'order_id', v_order.id,
      'voucher_code', v_existing_code
    );
  end if;

  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'reason', 'NOT_PENDING', 'message', '訂單狀態無法確認入帳（可能已取消）');
  end if;

  if v_order.expires_at is not null and now() > v_order.expires_at then
    return jsonb_build_object(
      'ok', false,
      'reason', 'OVERDUE',
      'message', '已超過 24 小時付款期限，未決前不可直接視為已收款'
    );
  end if;

  update public.orders
    set transfer_confirmed_by = v_staff,
        transfer_confirmed_at = now(),
        transfer_note = nullif(trim(coalesce(p_note, '')), ''),
        expires_at = null
    where id = v_order.id;

  if v_order.fulfillment = 'pickup' then
    loop
      v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
      v_voucher_code := 'PK-' || v_token;
      exit when not exists (
        select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
      ) and not exists (
        select 1 from public.vouchers where code = v_voucher_code
      );
    end loop;

    update public.orders
      set status = 'ready_for_pickup', pickup_token = v_token
      where id = v_order.id;

    insert into public.vouchers (
      code, kind, status, member_id, order_id, location_id, slot_label, title, rules, valid_until
    )
    values (
      v_voucher_code,
      'pickup',
      'active',
      v_order.member_id,
      v_order.id,
      v_order.pickup_location_id,
      coalesce(v_order.pickup_slot_label, '門市營業時間內'),
      '自取取貨憑證・' || v_order.number,
      '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
      now() + interval '7 days'
    );

    if v_order.member_id is not null then
      perform public._add_points(
        v_order.member_id,
        public._points_earned_for(v_order.total),
        '訂單 ' || v_order.number || ' 累點',
        v_order.id
      );
      insert into public.notifications (member_id, kind, order_id, message, link_path)
        values (
          v_order.member_id,
          'voucher_issued',
          v_order.id,
          '轉帳已確認，取貨憑證已發放至我的票夾',
          '/account/wallet'
        );
    end if;
  else
    perform public._deduct_order_reservations(v_order.id);
    update public.orders set status = 'paid' where id = v_order.id;

    if v_order.member_id is not null then
      perform public._add_points(
        v_order.member_id,
        public._points_earned_for(v_order.total),
        '訂單 ' || v_order.number || ' 累點',
        v_order.id
      );
      insert into public.notifications (member_id, kind, order_id, message, link_path)
        values (
          v_order.member_id,
          'order_paid',
          v_order.id,
          '轉帳已確認，訂單準備出貨中',
          '/account/orders/' || v_order.id
        );
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'order_id', v_order.id,
    'voucher_code', v_voucher_code
  );
end;
$$;

revoke all on function public.confirm_bank_transfer(uuid, text) from public, anon;
grant execute on function public.confirm_bank_transfer(uuid, text) to authenticated;

-- 6. Staff manually cancels an unpaid/overdue transfer order (idempotent, mutually exclusive with confirm).
create or replace function public.staff_cancel_transfer_order(p_order uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', '找不到訂單');
  end if;

  if v_order.payment_method <> 'bank_transfer' then
    return jsonb_build_object('ok', false, 'message', '此訂單非銀行轉帳付款，無法執行門市轉帳作業');
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  if v_order.status <> 'pending_payment' then
    return jsonb_build_object('ok', false, 'message', '訂單已確認入帳或非待付款狀態，無法取消');
  end if;

  delete from public.stock_reservations where order_id = v_order.id;

  if v_order.member_id is not null and v_order.points_used > 0 then
    perform 1 from public.members where id = v_order.member_id for update;
    perform public._add_points(
      v_order.member_id,
      v_order.points_used,
      '訂單 ' || v_order.number || ' 門市取消，退回折抵點數',
      v_order.id
    );
  end if;

  update public.orders
    set status = 'cancelled',
        expires_at = null,
        transfer_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), '門市確認取消')
    where id = v_order.id;

  if v_order.member_id is not null then
    insert into public.notifications (member_id, kind, order_id, message, link_path)
      values (
        v_order.member_id,
        'order_cancelled',
        v_order.id,
        '轉帳訂單已由門市取消，保留庫存已釋放',
        '/account/orders/' || v_order.id
      );
  end if;

  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

revoke all on function public.staff_cancel_transfer_order(uuid, text) from public, anon;
grant execute on function public.staff_cancel_transfer_order(uuid, text) to authenticated;

-- 7. Reissue voucher for confirmed pickup orders missing an active voucher or after failure.
create or replace function public.reissue_order_voucher(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_existing text;
  v_token text;
  v_code text;
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order for update;
  if not found or v_order.fulfillment <> 'pickup' or v_order.status <> 'ready_for_pickup' then
    return jsonb_build_object('ok', false, 'message', '此訂單目前不可補發取貨憑證');
  end if;

  select code into v_existing from public.vouchers
    where order_id = v_order.id and kind = 'pickup' and status = 'active'
    limit 1;
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'already', true, 'voucher_code', v_existing);
  end if;

  update public.vouchers set status = 'void'
    where order_id = v_order.id and kind = 'pickup' and status = 'issue_failed';

  loop
    v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
    v_code := 'PK-' || v_token;
    exit when not exists (
      select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
    ) and not exists (
      select 1 from public.vouchers where code = v_code
    );
  end loop;

  update public.orders set pickup_token = v_token where id = v_order.id;
  insert into public.vouchers (
    code, kind, status, member_id, order_id, location_id, slot_label, title, rules, valid_until
  )
  values (
    v_code,
    'pickup',
    'active',
    v_order.member_id,
    v_order.id,
    v_order.pickup_location_id,
    coalesce(v_order.pickup_slot_label, '門市營業時間內'),
    '自取取貨憑證・' || v_order.number,
    '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
    now() + interval '7 days'
  );

  return jsonb_build_object('ok', true, 'already', false, 'voucher_code', v_code);
end;
$$;

revoke all on function public.reissue_order_voucher(uuid) from public, anon;
grant execute on function public.reissue_order_voucher(uuid) to authenticated;

-- 8. Upgrade redeem_pickup (33.2 / 31.3): auto-detect voucher, verify store, expiry,
--    temperature check, and valid lot; atomically deduct physical stock & clear reservations.
drop function if exists public.redeem_pickup(text, text, boolean);

create or replace function public.redeem_pickup(
  p_token text,
  p_location text,
  p_commit boolean default true,
  p_lot_no text default null,
  p_temp_ok boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw text := upper(trim(coalesce(p_token, '')));
  v_digits text := regexp_replace(v_raw, '^(PK|RD|CP)-?', '');
  v_is_pickup_code boolean := v_raw ~ '^(PK-?)?\d{6}$';
  v_voucher public.vouchers%rowtype;
  v_has_voucher boolean := false;
  v_order public.orders%rowtype;
  v_lot_trimmed text := nullif(trim(coalesce(p_lot_no, '')), '');
  v_lot_valid boolean := false;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_raw = '' then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_is_pickup_code then
    select * into v_voucher from public.vouchers
      where code = v_raw or code = 'PK-' || v_digits
      order by issued_at desc
      limit 1 for update;
  else
    select * into v_voucher from public.vouchers
      where code = v_raw
      order by issued_at desc
      limit 1 for update;
  end if;
  v_has_voucher := found;

  if v_has_voucher and v_voucher.order_id is not null then
    select * into v_order from public.orders where id = v_voucher.order_id for update;
  elsif not v_has_voucher and v_is_pickup_code then
    select * into v_order from public.orders
      where pickup_token = v_digits
      order by (status = 'ready_for_pickup') desc, created_at desc
      limit 1 for update;
  end if;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_order.pickup_location_id is distinct from p_location then
    return jsonb_build_object(
      'status', 'wrong_store',
      'order_id', v_order.id,
      'voucher_id', case when v_has_voucher then v_voucher.id else null end
    );
  end if;

  if v_order.status = 'picked_up' or (v_has_voucher and v_voucher.status = 'used') then
    return jsonb_build_object(
      'status', 'already',
      'order_id', v_order.id,
      'voucher_id', case when v_has_voucher then v_voucher.id else null end
    );
  end if;

  if v_order.status <> 'ready_for_pickup' then
    return jsonb_build_object('status', 'not_ready', 'order_id', v_order.id);
  end if;

  if v_has_voucher and (v_voucher.status in ('expired', 'void') or v_voucher.valid_until < now()) then
    return jsonb_build_object('status', 'expired', 'order_id', v_order.id, 'voucher_id', v_voucher.id);
  end if;

  if p_commit then
    -- Require temperature check & valid non-expired store lot for bank_transfer or explicit lot binding.
    if v_order.payment_method = 'bank_transfer' or v_lot_trimmed is not null then
      if not coalesce(p_temp_ok, false) then
        return jsonb_build_object(
          'status', 'invalid_temp',
          'order_id', v_order.id,
          'message', '請先確認 −18°C 溫控檢核通過再完成核銷'
        );
      end if;

      if v_lot_trimmed is not null then
        select exists (
          select 1 from public.inventory_lots l
          where l.location_id = p_location
            and l.lot_no = v_lot_trimmed
            and l.expires_on >= (now() at time zone 'Asia/Taipei')::date
            and l.qty > 0
            and exists (select 1 from public.order_items oi where oi.order_id = v_order.id and oi.product_id = l.product_id)
        ) into v_lot_valid;
      end if;

      if v_lot_trimmed is null or not v_lot_valid then
        return jsonb_build_object(
          'status', 'invalid_lot',
          'order_id', v_order.id,
          'message', '請選擇或輸入有效的門市未過期生產批號'
        );
      end if;
    end if;

    -- Atomic physical deduction + reservation release on pickup (31.3).
    if exists (select 1 from public.stock_reservations where order_id = v_order.id) then
      perform public._deduct_order_reservations(v_order.id);
    end if;

    update public.orders
      set status = 'picked_up',
          picked_up_at = now(),
          temperature_checked = coalesce(p_temp_ok, false),
          bound_lot_no = v_lot_trimmed
      where id = v_order.id;

    if v_has_voucher then
      update public.vouchers
        set status = 'used',
            used_at = now(),
            used_by = auth.uid(),
            temperature_checked = coalesce(p_temp_ok, false),
            bound_lot_no = v_lot_trimmed
        where id = v_voucher.id;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'order_id', v_order.id,
    'voucher_id', case when v_has_voucher then v_voucher.id else null end
  );
end;
$$;

revoke all on function public.redeem_pickup(text, text, boolean, text, boolean) from public, anon;
grant execute on function public.redeem_pickup(text, text, boolean, text, boolean) to authenticated;

-- 10. Staff list_pending_transfers(): bypasses orders_read & members_self_read RLS safely for staff.
create or replace function public.list_pending_transfers()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'order', to_jsonb(o) || jsonb_build_object(
          'items', coalesce((
            select jsonb_agg(to_jsonb(oi) order by oi.product_id)
            from public.order_items oi
            where oi.order_id = o.id
          ), '[]'::jsonb)
        ),
        'customer_name', coalesce(m.display_name, '會員')
      )
      order by o.created_at asc
    )
    from public.orders o
    left join public.members m on m.id = o.member_id
    where o.status = 'pending_payment'
      and o.payment_method = 'bank_transfer'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_pending_transfers() from public, anon;
grant execute on function public.list_pending_transfers() to authenticated;

-- 11. Update _fulfill_paid_order so online/card pickup fulfillment also issues a pickup voucher
-- inside the same transaction before notifications.
create or replace function public._fulfill_paid_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_token text;
  v_voucher_code text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.status <> 'pending_payment' then
    return;
  end if;

  if v_order.fulfillment = 'pickup' then
    loop
      v_token := lpad((floor(random() * 1000000))::integer::text, 6, '0');
      v_voucher_code := 'PK-' || v_token;
      exit when not exists (
        select 1 from public.orders where pickup_token = v_token and status = 'ready_for_pickup'
      ) and not exists (
        select 1 from public.vouchers where code = v_voucher_code
      );
    end loop;
    update public.orders
      set status = 'ready_for_pickup', pickup_token = v_token, expires_at = null
      where id = v_order.id;

    if v_order.member_id is not null then
      insert into public.vouchers (
        code, kind, status, member_id, order_id, location_id, slot_label, title, rules, valid_until
      ) values (
        v_voucher_code,
        'pickup',
        'active',
        v_order.member_id,
        v_order.id,
        v_order.pickup_location_id,
        coalesce(v_order.pickup_slot_label, '門市營業時間內'),
        '自取取貨憑證・' || v_order.number,
        '請於有效期限內至指定門市出示本憑證 QR，由門市人員完成 −18°C 溫控與批號核銷後領取。',
        now() + interval '7 days'
      )
      on conflict (order_id) where order_id is not null and kind = 'pickup' and status in ('active', 'used') do nothing;
    end if;
  else
    update public.orders
      set status = 'paid', expires_at = null
      where id = v_order.id;
  end if;

  if v_order.member_id is not null then
    perform public._add_points(
      v_order.member_id,
      public._points_earned_for(v_order.total),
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
revoke execute on function public._fulfill_paid_order(uuid) from public, anon, authenticated, service_role;

-- 12. Update refund_order: if order still holds stock_reservations (e.g. unpicked pickup order),
-- release reservations without inflating inventory_lots.qty, and void active vouchers.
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

  if v_order.status in ('paid', 'preparing', 'ready_for_pickup') then
    if exists (select 1 from public.stock_reservations where order_id = v_order.id) then
      delete from public.stock_reservations where order_id = v_order.id;
      v_restocked := true;
    else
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
  end if;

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

  update public.vouchers
    set status = 'void'
    where order_id = v_order.id and status = 'active';

  update public.orders
    set status = 'refunded', expires_at = null
    where id = v_order.id;

  return jsonb_build_object('ok', true, 'restocked', v_restocked);
end;
$$;

revoke execute on function public.refund_order(uuid) from public, anon;
grant execute on function public.refund_order(uuid) to authenticated;
