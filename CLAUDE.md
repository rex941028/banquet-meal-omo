# CLAUDE.md

The project constitution lives in `.github/copilot-instructions.md`; follow it exactly. It applies to Claude Code and GitHub Copilot alike.

- Architecture, data model and domain rules: `docs/ARCHITECTURE.md`. Requirements: `docs/PRD.md` and the User Story issues (`[章.節][P0–P3]`). Roles and owned paths: `docs/TEAM.md`, `.github/CODEOWNERS`.
- Reusable procedures: `.github/skills/*/SKILL.md` (qa-workflow, pr-preflight, scaffold-feature, supabase-migration, dish-to-product). Use the matching skill instead of improvising.
- Work one issue per branch and PR. Check the issue's Given-When-Then acceptance criteria first; if they are unclear, ask instead of guessing.
- Name every new or changed test `[章.節][AC-n] …` (e.g. `[31.2][AC-1] …`) so each test maps to one acceptance criterion; keep `docs/test-traceability.md` in sync.
- Fill in `.github/pull_request_template.md`, including the four-gate review checklist. Never skip or comment out tests to get CI green.
- Never run `supabase db reset` or `supabase db push` against the shared project; migrations go through the `supabase-migration` skill.
