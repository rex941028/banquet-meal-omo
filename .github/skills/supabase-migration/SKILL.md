---
name: supabase-migration
description: Safely add or modify Supabase tables, RLS policies, and stock/order/voucher DB functions with a migration, regenerated types, upgrade verification, and pgTAP + concurrency tests.
---

# Supabase Migration Workflow

## Cross-Module Inventory & Preorder Lifecycle Rules (Target Specification)
All stock, preorder hold, voucher, and pickup fulfillment migrations must enforce these state invariants (example: lot physical qty `10`, customer orders `2`):

| Operation | Physical Qty | Reserved Qty | Available Qty | Expected Acceptance Result |
|---|---:|---:|---:|---|
| Add to cart | 10 | 0 | 10 | Cart never reserves stock. |
| Submit bank-transfer order (`31.2`) | 10 | 2 | 8 | Single order created; server-side 24h payment countdown starts. |
| Path A: Unpaid & 24h countdown hits 0 | 10 | 2 | 8 | Cron/expiry must **not** auto-cancel or restock transfer orders. |
| Path A: Staff confirms cancellation | 10 | 0 | 10 | Releases hold **exactly once**; retries must not restock again. |
| Path B: Staff confirms transfer before expiry (`33.3`) | 10 | 2 | 8 | Records confirmer, timestamp, result; issues unique pickup voucher (does NOT deduct physical qty yet). |
| Path B: Staff redeems pickup (`31.3` / `33.2`) | 8 | 0 | 8 | Single atomic TX deducts physical qty, clears hold, binds lot, sets `picked_up`, invalidates voucher. |

> Note: Store POS (`pos_sale`) deducts store physical qty immediately and does not enter preorder pickup hold. Behavioral shifts from legacy payment-time deduction to transfer confirm + voucher + pickup-time physical deduction must be introduced via a **new timestamped migration**, never by editing already-applied migrations.

## Current RPC Inventory (Check Before Modifying)
- Ordering & Payment: `place_order`, `commit_payment`, `release_expired`, `cancel_order`, `refund_order`
- Store & POS: `redeem_pickup`, `pos_sale`, `lookup_member_for_pos`
- Admin & Catalog: `create_inventory_lot`, `adjust_stock`, `advance_order`, `product_availability`
- Guest Reviews: `submit_product_review` (internal helpers prefixed with `_` must revoke execute from `public, anon, authenticated`)

## Workflow Steps
1. **Review:** Read `docs/ARCHITECTURE.md` §4–§5 and the cross-module table above before editing SQL.
2. **Create migration:** `npx supabase migration new <description>` under `supabase/migrations/`:
   - Money columns: `integer` (TWD). Never `numeric` with decimals or `float`.
   - Enable RLS on every new table: `alter table <t> enable row level security;`
   - Least-privilege RLS only (never `using (true)` for writes); mutations go through `security definer` RPCs with `set search_path = public`, explicit `auth.uid()` / role guards, and `select ... for update` locking.
3. **Apply locally:** `$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset`
   - Also verify upgrade safety on an existing database where prior migrations are already applied (never modify historical migration files).
4. **Regenerate types (UTF-8 LF, no BOM):**
   - Run `npm run db:types` (do **not** use PowerShell `>` redirection, which produces UTF-16LE BOM + CRLF and fails CI `diff -q`).
5. **Test policies & concurrency (`supabase/tests/`):**
   - Cover: unauthorized (`anon` / wrong member / non-staff) rejection, duplicate payment confirmation idempotency, duplicate pickup redemption refusal, wrong-store / invalid-lot rejection, and concurrent contention (`node supabase/tests/stock-concurrency.mjs`).
6. **Docs:** Update table & RPC lists in `docs/ARCHITECTURE.md`.

## Acceptance Criteria
- Fresh `npx supabase db reset` AND upgrade from previous migration both succeed cleanly.
- `types/database.ts` matches `supabase gen types typescript --local` byte-for-byte in CI (`diff -q`).
- `npm run typecheck`, `npx supabase test db`, and `node supabase/tests/stock-concurrency.mjs` all pass.
