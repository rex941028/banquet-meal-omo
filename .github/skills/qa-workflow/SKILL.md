---
name: qa-workflow
description: Run lint, typecheck, build, Vitest unit tests, Playwright E2E (demo and isolated Supabase), pgTAP, and concurrency checks with full evidence logging.
---

# QA Verification and Remediation Workflow

## Environment Separation (Required)
Always record which data driver a test run exercised—demo results never substitute for real Supabase DB verification:
1. **App & Demo Mode (`DATA_MODE=demo`)**: Used by default `playwright.config.ts` (`next build` + `next start -p 3100`).
2. **Local Supabase Database Mode**: Requires Docker + `npx supabase start` + `npx supabase db reset`, exercising Postgres RLS, transactions, locks, and types. For Supabase E2E, run against a dedicated isolated port/DB config rather than `DATA_MODE=demo`.

## Workflow Steps
1. **Static Checks:** Run `npm run lint` and `npm run typecheck`. Fix every error.
2. **Unit Tests (Vitest):** Run `npm run test:unit`.
   - Assert integer TWD calculations, 20% points cap, expiry boundaries, prefetch header filtering, CSV escaping, and dual-driver edge cases.
3. **Production Build (`DATA_MODE=demo` when testing demo E2E):**
   - Windows PowerShell: `$env:DATA_MODE = "demo"; npm run build`
   - Ensure no stale server occupies port `3100` before Playwright runs.
4. **Playwright E2E (`375px` mobile):** Run `npm run test:e2e`.
   - Required & upcoming journeys:
     - Online purchase & failed-payment hold (`online-purchase.spec.ts`)
     - Banquet QR tracking & expired coupon (`event-qr.spec.ts`)
     - Store pickup redemption & single stock deduction (`store-pickup.spec.ts`)
     - Role access & label publishing gate (`access.spec.ts`), mobile overflow (`mobile-ux.spec.ts`)
     - Target Phase 2 journeys: bank transfer 24h order + manual cancel, staff transfer confirm → voucher issuance (`/account/wallet`) → pickup deduction, branch time-slot quota limits.
5. **Local Supabase DB & Concurrency:**
   - `$env:SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN = "test"; npx supabase db reset`
   - `npx supabase test db`
   - `node supabase/tests/stock-concurrency.mjs`
6. **Evidence & Remediation Loop:** Log environment, git commit, exact commands, pass/fail counts, and root cause of any failure; after any fix, **re-run the full verification suite** before reporting pass.

## Acceptance Criteria
- Every executed command exits `0` on the final commit (no skipped assertions or masked failures).
- Both Demo E2E and Local Supabase (`pgTAP` + concurrency) are explicitly verified and documented separately.
