---
name: scaffold-feature
description: Scaffold a feature module (route, components, lib logic, shared types, unit + E2E tests) traced to a User Story, GitHub Issue, Acceptance Criteria, and actor role.
---

# Feature Module Scaffolding Workflow

## Input Parameters
- **`feature_name`**: kebab-case name (e.g. `cart`, `store-pickup`, `wallet`, `transfer-confirm`).
- **`story_id`**: Story identifier (e.g. `31.2`, `31.5`, `33.1`).
- **`issue_number`**: GitHub Issue number (e.g. `#17`, `#26`, `#19`).
- **`acceptance_criteria`**: List of Given-When-Then AC scenarios (normal + at least 2 exception/boundary paths).
- **`actor_role`**: Authorized role(s) (`anon` | `customer` | `staff` | `admin`).

## Workflow Steps
1. **Folders & Shared Contracts:**
   - Pages / Route Handlers: `app/<route-group>/<feature_name>/`
   - Presentational Components: `components/features/<feature_name>/`
   - Pure Domain Logic: `lib/<feature_name>/` (no UI dependencies; fully unit-testable)
   - Shared Types: add domain entities in `types/domain.ts` and cross-module contracts in `types/contracts.ts` (aligned with `types/database.ts`).
2. **UI:** Reuse `@/components/ui/*` (`button`, `card`, `badge`, `field`, `notice`). Components receive data via props only. All user-facing copy uses Taiwan zh-TW per `docs/ARCHITECTURE.md` §8 (use `調理包`, never `料理包`). Design mobile-first at `375px` width.
3. **Data Boundary:** Read and mutate through the dual-driver `getRepo()` contract (`lib/data/index.ts`, implemented in both `lib/data/supabase/repo.ts` and `lib/data/memory.ts`) called from Server Components or Server Actions (`app/actions/`). Never import the service-role client into Client Components or let components query Supabase directly.
4. **Schema Changes:** If new tables, columns, RLS policies, or RPCs are needed, follow `supabase-migration`.
5. **Traceable Tests (Never Empty Skeletons):** Create `tests/unit/<feature_name>.test.ts` and `tests/e2e/<feature_name>.spec.ts` pre-populated with AC-mapped cases covering normal, exception, and boundary paths.

## Example Test Cases (Illustrated with Story `31.5 / #26`)
- **Normal (`AC-1`):** Stock `0` or branch time-slot quota full → button renders disabled with `已售完` / `已額滿`; expired lots are excluded from sellable count.
- **Exception (`AC-2`):** Caller bypasses disabled UI button or submits stale form → Server Action + DB transaction re-validates stock/quota and rejects without partial order creation.
- **Boundary (`AC-3`):** Two concurrent requests compete for the final portion or final slot → at most one succeeds; failed request leaves stock and quota untouched.

## Acceptance Criteria
- No Client Component calls Supabase or imports `service_role`.
- Both `supabaseRepo` and `memoryRepo` enforce the exact same authorization, validation, and integer TWD math.
- Every unit/E2E test maps explicitly to an AC and avoids vacuous assertions.
