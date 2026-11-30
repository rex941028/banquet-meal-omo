import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

// CI uses its disposable local Supabase DB. Native PostgreSQL test runners can
// supply a psql binary and the path to their private Unix socket instead.
const native = process.env.BANQUET_TEST_PSQL;
if (native) assert(process.env.PGHOST?.startsWith('/'), 'use an isolated local Unix socket');
const [bin, ...args] = native
  ? [native]
  : ['docker', 'exec', '-i', 'supabase_db_banquet-meal-omo', 'psql', '-U', 'postgres', '-d', 'postgres'];

function connect() {
  const child = spawn(bin, [...args, '-XAtq', '-v', 'ON_ERROR_STOP=1']);
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  const session = { child, out: '', error: '' };
  child.stdout.on('data', (s) => { session.out += s; });
  child.stderr.on('data', (s) => { session.error += s; });
  child.stdin.on('error', (error) => { session.error ||= error.message; });
  session.done = new Promise((resolve) => {
    child.on('close', resolve);
    child.on('error', (error) => { session.error ||= error.message; });
  });
  return session;
}

async function finish(session) {
  assert.equal(await session.done, 0, session.error);
  return session.out.trim();
}

async function sql(query) {
  const session = connect();
  session.child.stdin.end(query);
  return finish(session);
}

async function waitUntil(predicate, label) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(30);
  }
  throw new Error(label);
}

const product = randomUUID();
const slug = `stock-race-${product}`;
let first;
let second;
let seeded = false;
try {
  await sql(`
    begin;
    insert into public.products (id, slug, name, price, status, is_active)
      values ('${product}', '${slug}', 'Stock race fixture', 100, 'ready', true);
    insert into public.inventory_lots (id, product_id, location_id, lot_no, expires_on, qty)
      values ('${slug}', '${product}', 'st-hall', '${slug}', current_date + 30, 1);
    commit;
  `);
  seeded = true;
  first = connect();
  first.child.stdin.write(`
    begin;
    set local statement_timeout = '12s';
    set local role authenticated;
    set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000001';
    select public.place_order('[{"slug":"${slug}","qty":1}]',
      'pickup', null, false, 'card', null) ->> 'ok';
  `);
  await waitUntil(() => first.out.trim() === 'true', 'pickup did not acquire the last portion');

  second = connect();
  second.child.stdin.end(`
    begin;
    set local statement_timeout = '12s';
    set local application_name = '${slug}';
    set local role authenticated;
    set local request.jwt.claim.sub = '22222222-0000-4000-8000-000000000002';
    select public.pos_sale('[{"slug":"${slug}","qty":1}]', 'st-hall', null) ->> 'ok';
    commit;
  `);
  await waitUntil(async () => (await sql(`
    select exists (
      select 1 from pg_stat_activity
      where application_name = '${slug}' and wait_event_type = 'Lock'
    );
  `)) === 't', 'POS did not wait for the pickup transaction');

  first.child.stdin.end('commit;\n');
  await finish(first);
  assert.equal(await finish(second), 'false', 'POS must reject the reserved portion');
  const current = await sql(`
    select count(*) from public.order_items where product_id = '${product}';
    select sum(qty) from public.stock_reservations where lot_id = '${slug}';
    select qty from public.inventory_lots where id = '${slug}';
  `);
  assert.equal(current, '1\n1\n1', 'only the pickup order reserved the last portion');
  process.stdout.write('Pickup and POS contention: only one transaction gets the final portion.\n');
} finally {
  if (first && !first.child.stdin.writableEnded) first.child.stdin.end('rollback;\n');
  await Promise.all([first?.done, second?.done]);
  if (seeded) {
    await sql(`
      begin;
      delete from public.orders where id in (
        select order_id from public.order_items where product_id = '${product}'
      );
      delete from public.inventory_lots where id = '${slug}';
      delete from public.products where id = '${product}';
      commit;
    `);
  }
}
