-- Explicit table grants for the `authenticated` role.
--
-- Supabase projects normally get sensible default privileges (and default
-- privileges for future tables) configured automatically at provisioning
-- time. This project didn't have them — surfaced as a plain Postgres
-- "permission denied for table X" on ordinary CRUD, which is a different
-- failure mode than an RLS policy violation ("new row violates row-level
-- security policy for table X"). RLS only ever narrows access after the
-- base GRANT check already passes, so without this, every table is
-- inaccessible regardless of how correct the RLS policies in 0001_init.sql
-- are.

grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.projects,
  public.sessions,
  public.session_viewer_grants,
  public.variations,
  public.zones,
  public.zone_variation_scope,
  public.zone_tags,
  public.decisions
to authenticated;

-- anon never touches these tables directly (see 0001_init.sql's
-- session_viewer_grants design) — it only ever calls redeem_share_token(),
-- a SECURITY DEFINER function that runs with the function owner's
-- privileges, not the caller's.
grant execute on function public.redeem_share_token(uuid) to anon, authenticated;

-- So the next migration that adds a table doesn't hit this same problem.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
