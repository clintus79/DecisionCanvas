# Legacy migrations (archived, not executable)

These eight files are byte-for-byte copies of what used to live in
`supabase/migrations/`, moved out of the active migration execution path.
**They are historical record only — nothing in this directory is applied by
`supabase start`, `supabase db reset`, or `supabase db push`.**

## Why they were moved

Two independent problems make this file set impossible to replay end-to-end
against a clean database, discovered during Stage A characterisation:

1. **`0001_init.sql` and `0004_fix_session_viewer_grants_recursion.sql` both
   define `public.is_session_owner(uuid)`, byte-for-byte identically.**
   Applying the eight files in order to an empty database fails at `0004`
   with `function "is_session_owner" already exists with same argument
   types` (Postgres `42723`). This has been true since the very first commit
   of the migrations directory: `0001`'s source was retroactively edited at
   some point to bake `0004`'s fix in directly ("now updated in source for
   future fresh installs," per `0004`'s own comment), without removing or
   reconciling `0004` itself. See `docs/migration-runbook.md` for the full
   investigation.

2. **`0002_seed_template.sql` only works after a real signup has created a
   profile row**, so even before reaching the `0004` conflict, a fully
   automated `supabase start`/`db reset` on a clean database fails at `0002`
   too.

3. **`0007_clients_archive_reorder_subpages.sql`'s client backfill has a
   real bug**: `select distinct on (client_name) ... from public.projects`
   has no `owner_id` scoping, so two different owners with same-named
   clients would collapse into a single client row. Production's own
   migration ledger contains two hotfix migrations for exactly this —
   `fix_client_backfill_per_owner` and
   `fix_client_backfill_per_owner_insert_missing` — applied directly to
   production and never captured as files in this repository. Replaying
   `0007` as it stands here would reproduce a bug production no longer has.

None of this is a risk to production itself — production's live schema was
confirmed (read-only) to already contain every effect these eight files
describe, correctly, including the per-owner-corrected client backfill.
The problem is specific to *replaying* this exact file set from an empty
database, which is what any fresh local dev setup or CI run needs to do.

## What replaced them

`supabase/migrations/` now contains:

- Four no-op history-marker files, named after the four versions actually
  present in production's tracked migration ledger
  (`supabase_migrations.schema_migrations`), so the local migration
  directory's version history lines up with what a future `supabase
  migration repair` / ledger reconciliation against production needs to
  reference. They make no schema or data changes.
- One new schema-only baseline migration, timestamped after those four
  markers, that reproduces production's current application schema exactly
  (including the corrected per-owner client model) as a single, replayable
  migration.

See `docs/migration-runbook.md` for the full mapping between these legacy
files, the markers, the baseline, and production's real history.

## Do not

- Do not move these files back into `supabase/migrations/`.
- Do not edit these files — they're kept exactly as they were for the
  historical record.
- Do not treat this directory as a source of truth for the current schema —
  use the baseline migration in `supabase/migrations/` for that.
