# Project Instructions
- App: OMO e-commerce selling wedding-banquet dishes as frozen ready-meal packs (online shop + banquet-hall on-site QR/pickup). Details: `docs/ARCHITECTURE.md` & `docs/STORY_ACCEPTANCE.md`.
- Stack: TypeScript (strict, no `any`), Next.js App Router, Tailwind CSS, Supabase (Postgres, Auth Phone OTP, Storage), Vercel.
- Structure: routes in `app/`, UI primitives in `components/ui/`, feature components in `components/features/`, business logic and DB access in `lib/`.
- Supabase boundary: browser client `lib/data/supabase/client.ts`; server client `lib/data/supabase/server.ts`; service-role key only in Server Actions/Route Handlers; server-only modules start with `import 'server-only'`. Every table has RLS.
- Domain: money is integer TWD (no floats); stock & pickup slot quotas change only via DB functions (`FOR UPDATE`); checkout uses 24h bank transfer with mutual-exclusion staff confirm/cancel and atomic pickup deduction; publishing requires complete food labels, `price > 0`, and non-expired sellable stock; `/trace/[lotNo]` never leaks internal stock `qty`.
- UI text: Traditional Chinese (zh-TW, Taiwan phrasing). Code, comments, commits: English.
- Verify: `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npx supabase test db`, `node supabase/tests/stock-concurrency.mjs`, `npm run test:e2e`, `npm run test:e2e:supabase`. Never commit `.env*` or secrets.
- Commits: Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`); atomic changes.
