// Real, separate database connections for tests that need two transactions at
// once (pgTAP runs in a single one). Used by race-conditions.mjs and
// pricing-parity.mjs against the disposable local Supabase database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// Same switch as stock-concurrency.mjs: a native psql must use a private socket.
const native = process.env.BANQUET_TEST_PSQL;
if (native) assert(process.env.PGHOST?.startsWith('/'), 'use an isolated local Unix socket');
const [bin, ...args] = native
  ? [native]
  : ['docker', 'exec', '-i', 'supabase_db_banquet-meal-omo', 'psql', '-U', 'postgres', '-d', 'postgres'];

export function connect() {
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

export async function finish(session) {
  assert.equal(await session.done, 0, session.error);
  return session.out.trim();
}

export async function sql(query) {
  const session = connect();
  session.child.stdin.end(query);
  return finish(session);
}

export async function waitUntil(predicate, label) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(30);
  }
  throw new Error(label);
}

/** SQL that opens a transaction as a signed-in member. */
export const as = (member) => `
  begin;
  set local statement_timeout = '12s';
  set local role authenticated;
  set local request.jwt.claim.sub = '${member}';
`;
