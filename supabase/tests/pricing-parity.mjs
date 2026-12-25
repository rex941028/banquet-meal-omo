// What place_order charges for the carts in tests/fixtures/pricing-cases.json.
// tests/unit/pricing-parity.test.ts checks the checkout preview against the
// same file. Every order is rolled back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sql } from './psql-session.mjs';

const { cases } = JSON.parse(readFileSync(new URL('../../tests/fixtures/pricing-cases.json', import.meta.url), 'utf8'));
const SHOPPER = '22222222-0000-4000-8000-000000000001';
const json = (value) => `'${JSON.stringify(value)}'::jsonb`;

let failed = 0;
for (const c of cases) {
  try {
    const out = await sql(`
      begin;
      delete from public.point_ledger where member_id = '${SHOPPER}';
      update public.members set points = 0 where id = '${SHOPPER}';
      ${c.points > 0 ? `do $$ begin perform public._add_points('${SHOPPER}', ${c.points}, 'Parity fixture', null); end $$;` : ''}
      create temp table placed (v jsonb) on commit drop;
      grant all on placed to authenticated;
      set local role authenticated;
      set local request.jwt.claim.sub = '${SHOPPER}';
      insert into placed select public.place_order(${json(c.lines)}, ${c.usePoints}, ${json({ addons: c.addons })} || coalesce(
        (select jsonb_build_object('member_coupon_id', mc.id) from public.member_coupons mc join public.coupons c on c.id = mc.coupon_id
          where c.code = '${c.coupon ?? ''}'), '{}'));
      reset role;
      select coalesce((select jsonb_build_object('subtotal', subtotal, 'promotionDiscount', promotion_discount, 'addonDiscount', addon_discount,
        'discount', discount, 'pointsUsed', points_used, 'total', total) from public.orders where id = (v ->> 'order_id')::uuid), v) from placed;
      rollback;
    `);
    assert.deepEqual(JSON.parse(out), c.expected);
    process.stdout.write(`ok - ${c.name}\n`);
  } catch (error) {
    failed += 1;
    process.stdout.write(`not ok - ${c.name}\n${error.message}\n`);
  }
}
process.stdout.write(`${cases.length - failed} of ${cases.length} carts cost what the checkout page shows.\n`);
process.exitCode = failed || cases.length === 0 ? 1 : 0;
