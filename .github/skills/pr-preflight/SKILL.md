---
name: pr-preflight
description: Pre-flight checks before pushing - clean diff, secret scan, Conventional Commits, docs sync, 4-gate PR review, and Story/AC verification matrix.
---

# Pull Request Pre-flight Workflow

## Workflow Steps
1. **Diff Sanitization:**
   - Run `git status` and `git diff --staged`.
   - Remove debug leftovers (`console.log`, unused dead code, temporary artifacts like exported `.docx`).
   - Confirm no `.env*` (except `.env.example`), Supabase service-role key, or ECPay HashKey/HashIV is tracked.
2. **Conventional Commits:** Keep commits atomic with `feat:`, `fix:`, `refactor:`, `test:`, `chore:`, or `docs:`.
3. **Docs & Types Sync:**
   - If schema/RPCs changed: run `npm run db:types` and update `docs/ARCHITECTURE.md`.
   - If Stories/ACs changed: update `docs/PRD.md` and `docs/STORY_ACCEPTANCE.md`.
4. **Complete `.github/pull_request_template.md`:**
   - Summarize changes (`git log -n 5 --oneline`), link GitHub Issues (`Fixes #<n>` or `Refs #<n>`).
   - Fill the **Story／Issue／AC 對照表** (`Story／Issue | AC | 情境與預期結果 | 測試檔及案例名稱 | 環境與 commit | 結果與證據連結`). Mark any unverified or unimplemented item as **`待驗證`**—never fabricate passing status.
   - Record test environment (`DATA_MODE=demo` vs Local Supabase), exact commit hash, GitHub Actions CI run URL, and mobile `375px` screenshots for UI changes.
   - Leave the **PR 四關審查與合併裁決** ready for reviewers (`Request Changes` / `Approve` with reviewer name, date, and reason).

## Acceptance Criteria
- Working tree has no untracked secrets or temporary files.
- `qa-workflow` checks passed on the exact pushed commit, and missing evidence is honestly marked `待驗證`.
