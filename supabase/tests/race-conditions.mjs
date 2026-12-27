// Two people (or two devices) act on the same thing at the same moment. pgTAP
// can only try one after the other, so these use two real connections: the
// first transaction stays open while the second is proven to wait on its lock.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { as, connect, finish, sql, waitUntil } from './psql-session.mjs';

/** Runs `first` and `second` as overlapping transactions; returns both answers. */
async function race(first, second) {
  const tag = `race-${randomUUID()}`;
  const a = connect();
  let b;
  try {
    a.child.stdin.write(`${as(first.member)}${first.call};\n`);
    await waitUntil(() => a.out.trim() !== '' || a.error, 'the first transaction did not answer');
    assert.equal(a.error, '', a.error);
    b = connect();
    b.child.stdin.end(`${as(second.member)}set local application_name = '${tag}';\n${second.call};\ncommit;\n`);
    await waitUntil(
      async () => (await sql(`select exists (select 1 from pg_stat_activity where application_name = '${tag}' and wait_event_type = 'Lock');`)) === 't',
      'the second transaction did not wait for the first',
    );
    a.child.stdin.end('commit;\n');
    return [JSON.parse(await finish(a)), JSON.parse(await finish(b))];
  } finally {
    if (!a.child.stdin.writableEnded) a.child.stdin.end('rollback;\n');
    await Promise.all([a.done, b?.done]);
  }
}

/**
 * Runs `first` and `second` while both want the same lots. `gate` is a lot both need: holding it
 * stops `first` with some of its lots locked, then lets `second` start, then releases them together.
 * When the two lock lots in different orders, Postgres aborts one of them ("deadlock detected").
 */
async function crossing(gate, first, second) {
  const holder = connect();
  const started = [];
  try {
    holder.child.stdin.write(`begin;\nselect id from public.inventory_lots where id = '${gate}' for update;\n`);
    await waitUntil(() => holder.out.trim() !== '' || holder.error, 'the gate lot was not locked');
    assert.equal(holder.error, '', holder.error);
    for (const { member, call } of [first, second]) {
      const tag = `cross-${randomUUID()}`;
      const session = connect();
      started.push(session);
      session.child.stdin.end(`${as(member)}set local application_name = '${tag}';\n${call};\ncommit;\n`);
      await waitUntil(
        async () => (await sql(`select exists (select 1 from pg_stat_activity where application_name = '${tag}' and wait_event_type = 'Lock');`)) === 't',
        `a transaction did not wait for its lots: ${session.error}`,
      );
    }
    holder.child.stdin.end('commit;\n');
    return [JSON.parse(await finish(started[0])), JSON.parse(await finish(started[1]))];
  } finally {
    if (!holder.child.stdin.writableEnded) holder.child.stdin.end('rollback;\n');
    await Promise.all([holder.done, ...started.map((s) => s.done)]);
  }
}

// Fixtures of its own, so nothing here depends on or changes the seed data.
const id = randomUUID();
const slug = `race-${id}`;
const SHOPPER = randomUUID();
const OTHER = randomUUID();
const STAFF = randomUUID();
const members = `'${SHOPPER}', '${OTHER}', '${STAFF}'`;
const phone = () => `8869${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const line = `[{"slug":"${slug}","qty":1}]`;
const order = (options = {}) => `select public.place_order('${line}', false, '${JSON.stringify(options)}')`;
const place = async (options) => JSON.parse(await sql(`${as(SHOPPER)}${order(options)};\ncommit;`)).order_id;
const totalOf = (orderId) => sql(`select total from public.orders where id = '${orderId}';`);
const confirm = async (orderId) => sql(`${as(STAFF)}select public.confirm_payment('${orderId}', ${await totalOf(orderId)});\ncommit;`);


// Three more dishes. Their lots sort LAST, FIRST, GATE, but LAST is the one `first` reaches last.
// The "0-" keeps them ahead of the seeded lots: every order also locks the gift of a running
// promotion, and queueing there first would hide a missing lock on these.
const dish = (name) => ({ id: randomUUID(), slug: `${slug}-${name}`, lot: `0-${slug}-${name}` });
const [LAST, FIRST, GATE] = [dish('a'), dish('b'), dish('c')];
const BUNDLE = dish('set');
const dishes = [FIRST, GATE, LAST, BUNDLE];
const cart = (...items) => JSON.stringify(items.map((d) => ({ slug: d.slug, qty: 1 })));
const buy = (items, options = {}) => `select public.place_order('${cart(...items)}', false, '${JSON.stringify(options)}')`;
/** Locks LAST, then waits for the gate, then needs FIRST. */
const opposite = { member: OTHER, call: buy([LAST, GATE, FIRST]) };

/**
 * A second lot of FIRST that has to be recalled: SHOPPER picked up one order from it and has another
 * one waiting. Runs `other(waiting order)` against the recall and returns both answers.
 */
async function crossingRecall(other) {
  const lot = `${FIRST.lot}-recalled`;
  await sql(`
    insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
      values ('${lot}', '${FIRST.id}', 'st-hall', '${lot}', current_date + 10, 50);
    update public.members set role = 'admin' where id = '${STAFF}';`);
  try {
    const orders = [];
    for (let i = 0; i < 2; i += 1) {
      const { order_id: orderId } = JSON.parse(await sql(`${as(SHOPPER)}${buy([FIRST])};\ncommit;`));
      await confirm(orderId);
      orders.push({ id: orderId, token: await sql(`select pickup_token from public.orders where id = '${orderId}';`) });
    }
    await sql(`${as(STAFF)}select public.redeem_pickup('${orders[0].token}', 'st-hall');\ncommit;`);
    const answers = await crossing(lot, { member: STAFF, call: `select public.recall_lot('${lot}', 'Race fixture')` }, other(orders[1]));
    // Nothing is left on the recalled lot, whichever of the two came first.
    assert.equal(await sql(`select count(*) from public.stock_reservations where lot_id = '${lot}';`), '0');
    return answers;
  } finally {
    await cleanOrders();
    await sql(`
      alter table public.lot_recalls disable trigger lot_recalls_immutable;
      delete from public.lot_recalls where lot_no = '${lot}';
      alter table public.lot_recalls enable trigger lot_recalls_immutable;
      delete from public.inventory_lots where id = '${lot}';
      update public.members set role = 'staff' where id = '${STAFF}';`);
  }
}

const tests = {
  '[21.15][AC-3] one coupon used by two orders at once is spent on one of them': async () => {
    const mc = await sql(`
      insert into public.coupons (id, code, title, kind, value, min_subtotal, starts_at, ends_at)
        values ('${id}', '${slug}', 'Race coupon', 'amount', 30, 0, now() - interval '1 day', now() + interval '1 day');
      insert into public.member_coupons (member_id, coupon_id) values ('${SHOPPER}', '${id}') returning id;`);
    const call = order({ member_coupon_id: mc });
    const [a, b] = await race({ member: SHOPPER, call }, { member: SHOPPER, call });
    assert.equal(a.ok, true);
    assert.deepEqual([b.ok, b.code], [false, 'COUPON_INVALID']);
    assert.equal(await sql(`select status || ':' || (order_id = '${a.order_id}') from public.member_coupons where id = '${mc}';`), 'used:true');
    assert.equal(await sql(`select count(*) || ':' || sum(discount) from public.orders o join public.order_items i on i.order_id = o.id where i.product_id = '${id}' and discount > 0;`), '1:30');
  },

  '[21.2][AC-1] two admins issuing the same new code at once create one coupon; the other terms are refused': async () => {
    const code = `RACE-${id.slice(0, 8)}`.toUpperCase();
    const to = await sql(`select phone from public.members where id = '${OTHER}';`);
    const issue = (value) => `select public.issue_coupon('${JSON.stringify({ code, title: 'Race code', kind: 'amount', value, ends_at: '2099-01-01' })}', '${to}')`;
    await sql(`update public.members set role = 'admin' where id = '${STAFF}';`);
    try {
      const [a, b] = await race({ member: STAFF, call: issue(100) }, { member: STAFF, call: issue(200) });
      assert.deepEqual([a.ok, a.issued, b.ok], [true, 1, false]);
      assert.equal(await sql(`select string_agg(value::text, ',') from public.coupons where code = '${code}';`), '100');
    } finally {
      await sql(`
        update public.members set role = 'staff' where id = '${STAFF}';
        delete from public.member_coupons where coupon_id in (select id from public.coupons where code = '${code}');
        delete from public.coupons where code = '${code}';`);
    }
  },

  '[31.2][AC-3] one checkout sent twice at once places one order and spends points once': async () => {
    const before = Number(await sql(`select points from public.members where id = '${SHOPPER}';`));
    const call = `select public.place_order_once('${randomUUID()}', '${line}', true)`;
    const [a, b] = await race({ member: SHOPPER, call }, { member: SHOPPER, call });
    assert.deepEqual([a.ok, b.ok, b.order_id, b.already], [true, true, a.order_id, true]);
    try {
      assert.equal(await sql(`select count(*) || ':' || sum(points_used) from public.orders where member_id = '${SHOPPER}' and status = 'pending_payment' and points_used > 0;`), '1:20');
      assert.equal(await sql(`select sum(qty) from public.stock_reservations where order_id = '${a.order_id}';`), '1');
      assert.equal(Number(await sql(`select points from public.members where id = '${SHOPPER}';`)), before - 20);
    } finally {
      await sql(`${as(SHOPPER)}select public.cancel_order('${a.order_id}');\ncommit;`);
    }
  },

  '[31.7][AC-2] the last place in a pickup slot goes to one order': async () => {
    const slot = await sql(`
      insert into public.pickup_slots (location_id, starts_at, ends_at, capacity)
        select 'st-hall', t, t + interval '1 hour', 1 from (select date_trunc('day', now()) + interval '3 days 3 hours 7 minutes' as t) x returning id;`);
    try {
      const call = order({ slot_id: slot });
      const [a, b] = await race({ member: SHOPPER, call }, { member: OTHER, call });
      assert.equal(a.ok, true);
      assert.deepEqual([b.ok, b.code], [false, 'SLOT_FULL']);
      assert.equal(await sql(`select booked from public.pickup_slots where id = '${slot}';`), '1');
      assert.equal(await sql(`select count(*) from public.orders where pickup_slot_id = '${slot}';`), '1');
    } finally {
      await cleanOrders();
      await sql(`delete from public.pickup_slots where id = '${slot}';`);
    }
  },

  '[補充][US-12.1][AC-3] the last preorder portion goes to one buyer': async () => {
    const campaign = randomUUID();
    await sql(`
      insert into public.preorder_campaigns (id, title, opens_at, closes_at, pickup_from, pickup_to)
        values ('${campaign}', 'Race campaign', now() - interval '1 day', now() + interval '1 day', current_date + 10, current_date + 12);
      insert into public.preorder_items (campaign_id, product_id, quota) values ('${campaign}', '${id}', 1);`);
    try {
      const call = `select public.place_preorder('${campaign}', '${line}', current_date + 11)`;
      const [a, b] = await race({ member: SHOPPER, call }, { member: OTHER, call });
      assert.equal(a.ok, true);
      assert.deepEqual([b.ok, b.code, b.remaining], [false, 'PREORDER_FULL', 0]);
      assert.equal(await sql(`select sold from public.preorder_items where campaign_id = '${campaign}';`), '1');
      assert.equal(await sql(`select count(*) from public.orders where preorder_campaign_id = '${campaign}';`), '1');
    } finally {
      await cleanOrders();
      await sql(`delete from public.preorder_items where campaign_id = '${campaign}'; delete from public.preorder_campaigns where id = '${campaign}';`);
    }
  },

  '[31.3][AC-3] a preorder pickup and a new order cannot both take the last portion': async () => {
    const campaign = randomUUID();
    await sql(`
      insert into public.preorder_campaigns (id, title, opens_at, closes_at, pickup_from, pickup_to)
        values ('${campaign}', 'Race pickup', now() - interval '1 day', now() + interval '1 day', current_date + 10, current_date + 12);
      insert into public.preorder_items (campaign_id, product_id, quota) values ('${campaign}', '${id}', 1);`);
    const stock = await sql(`select qty from public.inventory_lots where id = '${slug}';`);
    try {
      const { order_id: orderId } = JSON.parse(await sql(`${as(SHOPPER)}select public.place_preorder('${campaign}', '${line}', current_date + 11);\ncommit;`));
      await confirm(orderId);
      await sql(`update public.inventory_lots set qty = 1 where id = '${slug}';`);
      const token = await sql(`select pickup_token from public.orders where id = '${orderId}';`);
      const [a, b] = await race({ member: STAFF, call: `select public.redeem_pickup('${token}', 'st-hall')` }, { member: OTHER, call: order() });
      assert.equal(a.status, 'ok');
      assert.deepEqual([b.ok, b.code], [false, 'OUT_OF_STOCK']);
      assert.equal(await sql(`select qty from public.inventory_lots where id = '${slug}';`), '0');
      assert.equal(await sql(`select sum(qty) from public.order_lot_allocations where order_id = '${orderId}';`), '1');
    } finally {
      await cleanOrders();
      await sql(`update public.inventory_lots set qty = ${stock} where id = '${slug}'; delete from public.preorder_items where campaign_id = '${campaign}'; delete from public.preorder_campaigns where id = '${campaign}';`);
    }
  },

  '[32.3][AC-2] two staff confirming the same transfer record one payment and one pickup code': async () => {
    const orderId = await place();
    const call = `select public.confirm_payment('${orderId}', ${await totalOf(orderId)})`;
    const [a, b] = await race({ member: STAFF, call }, { member: STAFF, call });
    assert.deepEqual([a.ok, a.already, b.ok, b.already], [true, false, true, true]);
    assert.equal(await sql(`
      select (select count(*) from public.payments where order_id = o.id) || ':' ||
        (select count(*) from public.notifications where order_id = o.id and kind = 'ready_for_pickup') || ':' || (pickup_token is not null)
      from public.orders o where id = '${orderId}';`), '1:1:true');
  },

  '[31.3][AC-3][32.2][AC-3] two devices redeeming one pickup code deduct stock once': async () => {
    const orderId = await place();
    await confirm(orderId);
    const token = await sql(`select pickup_token from public.orders where id = '${orderId}';`);
    const stock = Number(await sql(`select qty from public.inventory_lots where id = '${slug}';`));
    const call = `select public.redeem_pickup('${token}', 'st-hall')`;
    const [a, b] = await race({ member: STAFF, call }, { member: STAFF, call });
    assert.deepEqual([a.status, b.status], ['ok', 'already']);
    assert.equal(Number(await sql(`select qty from public.inventory_lots where id = '${slug}';`)), stock - 1);
    assert.equal(await sql(`select sum(qty) from public.order_lot_allocations where order_id = '${orderId}';`), '1');
  },

  '[32.1][AC-2] two devices redeeming one ticket use it once': async () => {
    const code = `RD${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`;
    await sql(`insert into public.redemption_tickets (member_id, code, title, starts_at, ends_at)
      values ('${SHOPPER}', '${code}', 'Race ticket', now() - interval '1 day', now() + interval '1 day');`);
    try {
      const call = `select public.redeem_ticket('${code}')`;
      const [a, b] = await race({ member: STAFF, call }, { member: STAFF, call });
      assert.deepEqual([a.status, b.status], ['ok', 'already']);
      assert.equal(await sql(`select status from public.redemption_tickets where code = '${code}';`), 'used');
    } finally {
      await sql(`delete from public.redemption_tickets where code = '${code}';`);
    }
  },

  '[US-04.4][AC-3] two cancel requests for one order return its points once': async () => {
    const before = await sql(`select points from public.members where id = '${SHOPPER}';`);
    const { order_id: orderId } = JSON.parse(await sql(`${as(SHOPPER)}select public.place_order('${line}', true);\ncommit;`));
    assert.equal(await sql(`select points_used from public.orders where id = '${orderId}';`), '20');
    const call = `select public.cancel_order('${orderId}')`;
    const [a, b] = await race({ member: SHOPPER, call }, { member: SHOPPER, call });
    assert.deepEqual([a.ok, a.already ?? false, b.already ?? false], [true, false, true]);
    assert.equal(await sql(`select points from public.members where id = '${SHOPPER}';`), before);
  },

  '[31.5][AC-3] two orders for the same dishes in opposite cart order both go through': async () => {
    const [a, b] = await crossing(GATE.lot, { member: SHOPPER, call: buy([FIRST, GATE, LAST]) }, opposite);
    assert.deepEqual([a.ok, b.ok], [true, true]);
  },

  '[31.5][AC-3] an order that reaches a shared dish through a bundle does not deadlock': async () => {
    const [a, b] = await crossing(GATE.lot, { member: SHOPPER, call: buy([FIRST, GATE, BUNDLE]) }, opposite);
    assert.deepEqual([a.ok, b.ok], [true, true]);
  },

  '[31.5][AC-3] an order that reaches a shared dish as an add-on does not deadlock': async () => {
    await sql(`insert into public.addon_offers (product_id, addon_price, max_qty) values ('${LAST.id}', 50, 1);`);
    try {
      const call = buy([FIRST, GATE], { addons: [{ slug: LAST.slug, qty: 1 }] });
      const [a, b] = await crossing(GATE.lot, { member: SHOPPER, call }, opposite);
      assert.deepEqual([a.ok, b.ok], [true, true]);
      assert.equal(await sql(`select addon_qty from public.order_items where order_id = '${a.order_id}' and product_id = '${LAST.id}';`), '1');
    } finally {
      await sql(`delete from public.addon_offers where product_id = '${LAST.id}';`);
    }
  },

  '[31.5][AC-3] an order that is given a shared dish as a gift does not deadlock': async () => {
    await sql(`insert into public.promotions (id, title, kind, threshold, gift_product_id, ends_at)
      values ('${id}', 'Race gift', 'spend_gift', 1, '${LAST.id}', now() + interval '1 day');`);
    try {
      const [a, b] = await crossing(GATE.lot, { member: SHOPPER, call: buy([FIRST, GATE]) }, opposite);
      assert.deepEqual([a.ok, b.ok], [true, true]);
      assert.equal(await sql(`select product_id from public.order_gifts where order_id = '${a.order_id}';`), LAST.id);
    } finally {
      await cleanOrders();
      await sql(`delete from public.promotions where id = '${id}';`);
    }
  },

  '[6.3][AC-3] the last gift goes to one of two orders placed at once': async () => {
    await sql(`
      update public.inventory_lots set qty = 1 where id = '${FIRST.lot}';
      insert into public.promotions (id, title, kind, threshold, gift_product_id, ends_at)
        values ('${id}', 'Race gift', 'spend_gift', 1, '${FIRST.id}', now() + interval '1 day');`);
    try {
      const [a, b] = await race({ member: SHOPPER, call: buy([GATE]) }, { member: OTHER, call: buy([LAST]) });
      assert.deepEqual([a.ok, b.ok], [true, true]);
      assert.equal(await sql(`select string_agg(order_id::text, ',') from public.order_gifts where product_id = '${FIRST.id}';`), a.order_id);
      assert.equal(await sql(`select sum(qty) from public.stock_reservations where lot_id = '${FIRST.lot}';`), '1');
    } finally {
      await cleanOrders();
      await sql(`delete from public.promotions where id = '${id}'; update public.inventory_lots set qty = 50 where id = '${FIRST.lot}';`);
    }
  },

  '[31.3][AC-3] a pickup and a new order for the same dishes do not deadlock': async () => {
    const { order_id: orderId } = JSON.parse(await sql(`${as(SHOPPER)}${buy([FIRST, GATE, LAST])};\ncommit;`));
    await confirm(orderId);
    const token = await sql(`select pickup_token from public.orders where id = '${orderId}';`);
    const [a, b] = await crossing(GATE.lot, { member: STAFF, call: `select public.redeem_pickup('${token}', 'st-hall')` }, opposite);
    assert.deepEqual([a.status, b.ok], ['ok', true]);
  },

  '[US-13.2][AC-3] a recall and a new order for the same dish do not deadlock': async () => {
    const [a, b] = await crossingRecall(() => ({ member: OTHER, call: buy([FIRST]) }));
    assert.deepEqual([a.ok, b.ok], [true, true]);
  },

  '[US-13.2][AC-3] a recall and a new order by a customer it notifies do not deadlock': async () => {
    const [a, b] = await crossingRecall(() => ({ member: SHOPPER, call: buy([FIRST]) }));
    assert.deepEqual([a.ok, b.ok], [true, true]);
  },

  '[US-13.2][AC-3] a recall and the pickup of an order it moves do not deadlock': async () => {
    const [a, b] = await crossingRecall((waiting) => ({ member: STAFF, call: `select public.redeem_pickup('${waiting.token}', 'st-hall')` }));
    assert.deepEqual([a.ok, b.status], [true, 'ok']);
  },
};

async function setUp() {
  await sql(`
    begin;
    insert into auth.users (id, instance_id, aud, role, phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      select u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.phone, now(),
        '{"provider":"phone","providers":["phone"]}', '{"display_name":"Race fixture"}', now(), now()
      from (values ('${SHOPPER}'::uuid, '${phone()}'), ('${OTHER}'::uuid, '${phone()}'), ('${STAFF}'::uuid, '${phone()}')) as u(id, phone);
    update public.members set role = 'staff' where id = '${STAFF}';
    select public._add_points('${SHOPPER}', 100, 'Race fixture', null);
    insert into public.products (id, slug, name, price, status, is_active) values ('${id}', '${slug}', 'Race fixture', 100, 'ready', true);
    insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
      values ('${slug}', '${id}', 'st-hall', '${slug}', current_date + 30, 50);
    insert into public.products (id, slug, name, price, status, is_active)
      values ${dishes.map((d) => `('${d.id}', '${d.slug}', 'Race dish', 100, 'ready', true)`).join(', ')};
    insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
      values ${[FIRST, GATE, LAST].map((d) => `('${d.lot}', '${d.id}', 'st-hall', '${d.lot}', current_date + 30, 50)`).join(', ')};
    insert into public.bundle_items (bundle_id, product_id, qty) values ('${BUNDLE.id}', '${LAST.id}', 1);
    commit;
  `);
}

/** Removes the fixture orders and everything hanging from them. */
async function cleanOrders() {
  await sql(`
    begin;
    delete from public.notifications where member_id in (${members});
    delete from public.point_ledger where member_id in (${members}) and order_id is not null;
    delete from public.member_coupons where member_id in (${members});
    delete from public.payments where order_id in (select id from public.orders where member_id in (${members}));
    delete from public.orders where member_id in (${members});
    commit;
  `);
}

async function tearDown() {
  await cleanOrders();
  await sql(`
    begin;
    delete from public.coupons where id = '${id}';
    delete from public.bundle_items where bundle_id = '${BUNDLE.id}';
    delete from public.inventory_lots where id in ('${slug}', ${dishes.map((d) => `'${d.lot}'`).join(', ')});
    delete from public.products where id in ('${id}', ${dishes.map((d) => `'${d.id}'`).join(', ')});
    delete from public.point_ledger where member_id in (${members});
    alter table public.admin_audit_log disable trigger admin_audit_log_immutable;
    delete from public.admin_audit_log where actor_id = '${STAFF}';
    alter table public.admin_audit_log enable trigger admin_audit_log_immutable;
    delete from auth.users where id in (${members});
    commit;
  `);
}

let failed = 0;
try {
  await setUp();
  for (const [name, run] of Object.entries(tests)) {
    try {
      await run();
      process.stdout.write(`ok - ${name}\n`);
    } catch (error) {
      failed += 1;
      process.stdout.write(`not ok - ${name}\n${error.stack}\n`);
    }
  }
} finally {
  await tearDown();
}
process.stdout.write(`${Object.keys(tests).length - failed} of ${Object.keys(tests).length} race tests passed.\n`);
process.exitCode = failed ? 1 : 0;
