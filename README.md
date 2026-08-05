# NeuroDesign™ Decision Canvas

A live decision-tagging tool for NeuroDesign™ client workshops. Consultants
build client → project → page (session) hierarchies, tag content zones with
placement decisions (above the fold, lower, duplicate, cut), and share a
read-only live view of the canvas with clients via a token link.

See `MASTER_CLAUDE_CODE_PRODUCT_SPEC.md` (if present in your checkout) for
the longer-term product direction, and [docs/adr/0001-controlled-evolution.md](docs/adr/0001-controlled-evolution.md)
for how this codebase is meant to evolve.

## Stack

- Next.js 16 (App Router), React 19, TypeScript 5
- Tailwind CSS 4
- Supabase (Postgres, Auth, Storage, Realtime)

## Getting started

1. Copy `.env.local.example` to `.env.local` and fill in your Supabase
   project's URL and anon key (Project Settings → API).
2. `npm install`
3. `npm run dev`, then open [http://localhost:3000](http://localhost:3000).

Sign-in is passwordless (magic link), restricted to `@neurodesign.consulting`
addresses.

### Database

Migrations live in `supabase/migrations/` — a schema-only baseline plus four
no-op history markers; `supabase start` / `supabase db reset` apply cleanly
against a fresh database with no manual steps. The original, superseded
migration files are preserved unmodified in `supabase/migrations-legacy/`
for historical record. **Read [docs/migration-runbook.md](docs/migration-runbook.md)
before running anything against the linked production project** — its
migration ledger is not yet reconciled with this baseline; `supabase db
push` and `supabase migration repair` are unsafe against it until that's
done deliberately.

## Testing

- `npm run lint` / `npm run typecheck`
- `npm run test:unit` — Vitest, pure domain logic
- `npm run test:rls` — Vitest against a disposable local Supabase stack
  (`npm run db:test-stack:start` / `db:test-stack:stop`), never
  staging/production
- `npm run test:e2e` / `test:a11y` / `test:visual` — Playwright, critical
  journeys, accessibility smoke checks, and visual regression baselines for
  the protected screens listed in the product spec's repository audit

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, and the
Playwright/RLS suites on every pull request.

## Project structure

- `src/app/` — App Router routes (`(workspace)` is the authenticated shell;
  `login`, `auth/callback`, and `view/[shareToken]` are public)
- `src/components/canvas/` — the Decision Canvas itself
- `src/components/nav/` — the persistent client/project/page navigation tree
- `src/lib/supabase/` — Supabase client factories and the auth proxy
- `src/lib/canvas/` — canvas domain helpers (cloning, loading, tag colours)
- `supabase/migrations/` — database schema, RLS policies, and functions
