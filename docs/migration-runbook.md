# Migration runbook

## Current active migration chain

`supabase/migrations/` contains, in order:

1. `20260803054836_clients_archive_reorder_subpages.sql` — no-op history marker
2. `20260803064534_fix_client_backfill_per_owner.sql` — no-op history marker
3. `20260803064612_fix_client_backfill_per_owner_insert_missing.sql` — no-op history marker
4. `20260803074306_client_logo_storage.sql` — no-op history marker
5. `20260804000000_baseline_schema.sql` — schema-only baseline, reproduces production's full current application schema
6. `20260804010000_restrict_templates_to_non_anonymous_staff.sql` — security fix: restricts every "templates team-readable" RLS policy to non-anonymous, genuinely-authenticated staff (see "Security fix" below)

This chain applies cleanly, in order, via a plain `supabase start` or
`supabase db reset` against a genuinely empty database — no manual steps, no
statement skipping, no interleaving. Verified locally during the Stage A
migration reconciliation (see "Verification performed" below).

The eight original migrations (`0001_init.sql` through
`0008_client_logo_storage.sql`) are **archived, byte-for-byte, in
`supabase/migrations-legacy/`** and are no longer part of the active
migration path. See that directory's `README.md` for the two independent
problems that made them impossible to replay from empty (a function defined
twice across `0001`/`0004`, and `0002`'s hard dependency on a pre-existing
profile row) and for the bug in `0007`'s client backfill that production
needed two undocumented hotfixes to correct.

## Why the legacy files were archived instead of fixed in place

Editing `0004` (e.g. to `create or replace function`) would mean editing an
already-applied migration file, which this project's policy prohibits.
Reordering or deleting migrations that are part of production's real history
would misrepresent what actually happened. Archiving the original files
unmodified — while replacing the *active, replayable* path with a baseline
that reflects reality — preserves both: an honest historical record, and a
migration chain that actually works from empty.

## How the four history markers relate to production

Production's tracked migration ledger
(`supabase_migrations.schema_migrations`, confirmed read-only against the
linked project `vrgamjccfbgnciwfkafc`) contains exactly these four entries:

| version | name |
|---|---|
| `20260803054836` | `clients_archive_reorder_subpages` |
| `20260803064534` | `fix_client_backfill_per_owner` |
| `20260803064612` | `fix_client_backfill_per_owner_insert_missing` |
| `20260803074306` | `client_logo_storage` |

The four marker files use these exact version/name pairs so the local
migration directory's version history lines up with production's. They are
intentionally no-op — comments only, no SQL statements — because:

- `clients_archive_reorder_subpages` and `client_logo_storage` correspond to
  legacy files `0007` and `0008` (same descriptive name); their real effects
  are reproduced by the baseline migration instead of being replayed
  incrementally.
- `fix_client_backfill_per_owner` and `fix_client_backfill_per_owner_insert_missing`
  were applied directly to production and never existed as files in this
  repository at all — their exact original SQL is not known and is not
  reconstructed. Their *effect* (a correct, per-owner client model with no
  cross-owner backfill collisions) is what the baseline migration produces
  directly, since a fresh install has no legacy data to backfill in the
  first place.

`supabase/migrations-legacy/0007_clients_archive_reorder_subpages.sql`'s
backfill query (`select distinct on (client_name) ... from public.projects`)
has no `owner_id` scoping and would collapse same-named clients across
different owners — that bug is structurally absent from the baseline
because the baseline defines `clients`/`projects.client_id` directly rather
than replaying a create-then-backfill sequence against pre-existing data.

## Security fix: anonymous template exposure (`20260804010000`)

Discovered during the Stage A RLS test suite: every "templates team-readable"
policy (`sessions`, `variations`, `zones`, `zone_variation_scope`,
`decisions`, `zone_comments`) was granted `to authenticated` without
excluding anonymous sign-ins. An anonymous share-link viewer's JWT `role`
claim is `authenticated` (identical Postgres role to real staff — only a
fully unsigned request uses `anon`), so any anonymous viewer who had ever
redeemed *any* share link could also read every team template across every
client, not just the specific page they held a grant for.

The fix adds `coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) =
false` to each affected policy's `using` clause. Verified against the
installed Supabase/GoTrue version (same image family as production):
`is_anonymous` is a genuine top-level JWT claim, always `true` for an
anonymous `signInAnonymously()` session and always `false` for a real
sign-in — confirmed by decoding real tokens from both flows locally.
`auth.jwt()` is a supported built-in SQL helper on this Postgres image
(alongside the already-used `auth.uid()`/`auth.role()`).

Tests: `tests/rls/policies.test.ts` now asserts owner read, genuine other
staff read, anonymous-without-grant denied, and anonymous-with-a-valid-page-
grant *still* denied (36 RLS tests total, up from 34).

**Applied and tested locally only** — never applied to production. See
"Future production deployment sequence" below for how this should reach
production when approved.

## How fresh installations work now

```bash
supabase start   # or: supabase db reset
```

Applies the four markers (no-op) then the baseline (full schema) against an
empty database. No manual steps, no pre-existing profile required, no
partial-failure workarounds. This resolved both blockers described in
earlier drafts of this runbook (the `0002` profile-bootstrap requirement and
the `0001`/`0004` duplicate-function conflict) — neither applies to the
active chain anymore.

If you need seeded data (a template, a demo client/project) for manual
testing, see "Fixtures" below — seeding is a separate, explicit step that
runs after all migrations, never part of the migration chain itself.

## Fixtures (not migrations)

`supabase/fixtures/template_seed.sql` seeds the "Standard PDP Decision
Framework" template. It needs a real profile row to attach the template to
(same requirement the old `0002_seed_template.sql` had), so it's applied
explicitly, after migrations, via `scripts/testing/supabase-test-stack.mjs`'s
`createBootstrapUser()` (creates a real user through the local GoTrue Admin
API — the same mechanism a real signup uses, so `handle_new_user()` creates
the profile the normal way) followed by `applyFixture()`. It is never run
automatically by `supabase start`/`db reset` — `db.seed.sql_paths` in
`supabase/config.toml` points at a `seed.sql` that doesn't exist on purpose,
so a fresh install never depends on fixture data existing.

## Local verification (automated tests, CI)

Automated tests never run against staging or production and never use
production credentials. `scripts/testing/supabase-test-stack.mjs` orchestrates
a fully disposable local Supabase stack:

```bash
npm run db:test-stack:start   # boots an ephemeral stack on ports +10000, applies migrations
npm run db:test-stack:stop    # tears it down and deletes its volumes
```

It uses the local email-testing server (Mailpit, port `54324 + 10000`) for
anything that needs to observe outgoing auth emails, never a production mail
path.

## Verification performed (Stage A migration reconciliation)

- Applied the active chain (4 markers + baseline) against an empty ephemeral
  local stack via plain `supabase start` — succeeded end-to-end, all five
  migrations applied in order, confirmed via
  `supabase_migrations.schema_migrations`.
- Compared the resulting local schema against production, read-only, across:
  tables/columns/nullability/defaults, the two named constraints
  (`sessions_template_has_no_project`, `decisions_parent_zone_fk`), all 16
  indexes, all 7 triggers, all RLS policies (`public` and `storage` schemas)
  including exact `qual`/`with_check` text, table grants for `anon`/
  `authenticated`, Realtime publication membership (`zones`, `zone_tags`,
  `decisions`), and the `client-logos` storage bucket + its 4 policies.
  **Every object matched exactly.**
- Generated TypeScript types from the local baseline schema
  (`supabase gen types typescript --db-url ...`) and diffed against types
  generated from production the same way: identical, aside from a
  `--db-url`-vs-linked-project tooling artifact (`__InternalSupabase`
  metadata block, which only linked-project mode populates) and a trailing
  newline — no schema-derived differences.
- Confirmed clean teardown: no leftover Docker containers or volumes after
  `db:test-stack:stop`.

## Future production ledger reconciliation (not yet done)

Production's tracked ledger already contains the four marker versions
(`20260803054836`, `20260803064534`, `20260803064612`, `20260803074306`) —
that's exactly why the local history markers were given those same
version/name pairs. The **only** active local version missing from
production's ledger is the new baseline, `20260804000000`. Production
already has the schema this baseline describes (that's how the baseline was
authored — reproducing production's confirmed current state), so the
correct operation is a ledger *repair* (metadata only), never a `push`
(which would attempt to re-run the baseline's DDL against a database that
already has every object it creates).

Confirmed against the installed CLI (`supabase` 2.111.0,
`supabase migration repair --help`):

```bash
# NOT EXECUTED. Proposed for future approval only.
supabase migration repair 20260804000000 --status applied --linked
```

After this repair, both local and remote active migration ledgers would
contain the same five versions (the four markers + the baseline) — nothing
else. A subsequent `supabase db push` would then have nothing pending and
do nothing, which is the correct, safe outcome.

**`0001`–`0006`'s effects** (live in production, predating the four tracked
markers) remain absent from production's tracked ledger, and that gap is
not fixed by the repair above. This is no longer an operational risk to
`db push`, though: those six files are archived in
`supabase/migrations-legacy/` and are not part of the active
`supabase/migrations/` directory, so no future `db push` will ever attempt
to replay them again. The gap is a historical record limitation only —
production's ledger simply doesn't document how that portion of its schema
came to exist. Closing it (if ever wanted) is a separate, lower-priority
decision, not a prerequisite for safe day-to-day migration work going
forward.

**Do not run `supabase db push`, `supabase migration repair`, or any
production DDL against this project until the repair above is explicitly
approved and executed by the project owner.**

## Future production deployment sequence (documented, not executed)

The order below is the required sequence once the project owner approves
moving this checkpoint's work to production. Every step must complete, in
order, before the next one starts. **Nothing in this section has been run.**

1. **Establish and verify a production backup/recovery point.** Confirm a
   restorable backup exists and its recovery point is understood before
   touching anything.
2. **Commit, review, and push the Stage A code.** Nothing here should reach
   production straight from an uncommitted working tree — see the proposed
   ordered commit series in this checkpoint's report.
3. **Reconfirm production schema still equals the baseline.** Re-run the
   read-only schema comparison from "Verification performed" above against
   production's *current* state before assuming nothing has drifted since
   this runbook was last updated — do not trust a stale comparison.
4. **Mark *only* `20260804000000` as applied, using migration repair** — the
   repair command in "Future production ledger reconciliation" above, and
   only that command/version. Do not mark `20260804010000` (the security
   migration) as applied via repair — see step 6.
5. **Immediately verify local and remote ledgers agree.** Confirm
   `supabase migration list` (or equivalent) shows the same set of applied
   versions on both sides before proceeding — stop if they disagree.
6. **Apply `20260804010000` through the normal migration deployment**
   (`supabase db push` or the project's approved deployment workflow) —
   **not** a separate `migration repair` call. A real `db push`/deployment
   both runs the migration's DDL *and* records it in the ledger as part of
   the same operation; `migration repair` only ever edits ledger metadata
   without running anything, which would be the wrong tool here since this
   migration's actual policy changes still need to reach the database.
   Repair is for step 4 (`20260804000000`) precisely because that
   migration's *effects* already exist in production from prior work —
   `20260804010000`'s effects do not exist yet anywhere, so it needs a real
   deployment, not a bookkeeping-only repair.
7. **Run post-deployment RLS and share-viewer smoke checks against
   production** — at minimum: confirm a genuine anonymous share-link viewer
   can still redeem a valid token and view their granted page normally, and
   confirm that same viewer can no longer read team templates.
8. **Stop and investigate on any discrepancy** at any step above, rather
   than proceeding past it. Do not attempt to "fix forward" past an
   unexplained mismatch without understanding it first.

## Policy

- Migrations are **forward-only**. Never edit a migration file that has
  already been applied anywhere (local, staging, or production) — add a new
  migration instead. The legacy files are a documented historical exception
  to this (see above); nothing currently active violates it.
- Every migration in `supabase/migrations/` is applied to production through
  the Supabase CLI's tracked migration flow (`supabase db push` against the
  linked project `vrgamjccfbgnciwfkafc`), which only applies migrations not
  already present in the project's `supabase_migrations.schema_migrations`
  history table. **Do not run this against the current project until the
  ledger reconciliation above is complete** — see the real risk described
  there.
- Before running any migration against staging or production:
  1. Rehearse it on a disposable local/staging copy first.
  2. Record pre/post row counts and run an orphan-row check for any table
     the migration touches.
  3. Confirm RLS behaviour for every role that reads/writes the affected
     table(s): owner, other authenticated staff, anonymous share-token
     viewer, unauthenticated.
  4. Regenerate and diff TypeScript types (`supabase gen types typescript`)
     against `src/lib/supabase/types.ts`.
  5. Have a rollback or forward-fix plan written down before applying.
  6. Back up before any production execution.

## Rollback / forward-fix

This project has no automated rollback tooling yet (Stage A doesn't add
one). Treat every production migration as forward-fix-only: if a migration
causes a problem, write and apply a new corrective migration rather than
attempting to revert the original file or its effects by hand.

## Recovery

If the active migration chain is ever suspected of drifting from
production again (e.g. after a manual production hotfix, mirroring how
`fix_client_backfill_per_owner*` happened before): re-run the schema
comparison in "Verification performed" above against a fresh local replay,
read-only, before trusting either side. Never assume the local chain and
production match without checking — that assumption is exactly what broke
last time.
