-- Stage B Security Checkpoint 01A: close the schema-wide TRUNCATE gap.
--
-- Postgres RLS does not filter TRUNCATE at all - it is a whole-table
-- operation, not a row operation, so no policy can restrict it. Supabase's
-- own default-privilege setup for the `public` schema grants every table
-- created by `postgres` a default ACL that includes TRUNCATE (alongside
-- REFERENCES/TRIGGER/MAINTAIN) for both `anon` and `authenticated` - see
-- `pg_default_acl` for role `postgres`, schema `public`, object type `r`.
-- That means any authenticated user (or, on some of these tables, even an
-- unauthenticated one) could truncate any application table today,
-- discarding every row regardless of RLS ownership. This was discovered
-- while building `audit_events`' immutability guarantee (20260805000000
-- revoked TRUNCATE from `authenticated` on that one table specifically) and
-- is closed here for every application table, plus `anon`, which the
-- earlier migration did not cover.
--
-- Scope is deliberately limited to this application's own tables in the
-- `public` schema - not `storage`, `auth`, or `supabase_functions`, which
-- are Supabase-managed platform schemas this repository's migrations don't
-- own and shouldn't alter.

revoke truncate on table
  public.audit_events,
  public.clients,
  public.decisions,
  public.organisation_memberships,
  public.organisations,
  public.profiles,
  public.projects,
  public.session_viewer_grants,
  public.sessions,
  public.variations,
  public.zone_comments,
  public.zone_tags,
  public.zone_variation_scope,
  public.zones
from anon, authenticated;

-- Every migration in this repository runs as `postgres`, so only that
-- role's default ACL for the `public` schema determines what future tables
-- this repository creates will grant. Correct it so the gap cannot reopen
-- without an explicit, reviewable GRANT in a future migration.
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon, authenticated;
