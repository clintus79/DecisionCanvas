-- Security fix: "templates team-readable" policies granted `to authenticated`
-- without excluding anonymous sign-ins. An anonymous share-link viewer's JWT
-- `role` claim is "authenticated" (same Postgres role as real staff — only a
-- fully unsigned request uses the "anon" role), so any anonymous viewer who
-- had signed in for ANY share link could also read every team template
-- across every client, not just the one page they held a grant for.
-- Discovered and characterised (not fixed) during the Stage A RLS test
-- suite; fixed here as a priority security defect.
--
-- This file is local-only and has never been applied to production or any
-- other shared environment (see docs/migration-runbook.md), so it's
-- corrected in place rather than superseded by another migration on top —
-- unlike the archived legacy migrations, nothing has ever depended on this
-- file's exact original content.
--
-- FAIL-CLOSED, not fail-open: the first version of this fix used
-- `coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false`, which
-- treats a JWT that's simply missing the claim as non-anonymous (i.e.
-- trusts it by default). That's backwards for a security check — a token
-- with no identity signal at all should never be treated as equivalent to a
-- verified staff member. The corrected predicate requires BOTH:
--   1. `(auth.jwt() ->> 'is_anonymous') = 'false'` — the claim must be
--      PRESENT and explicitly 'false'. A missing claim yields SQL NULL from
--      `->>`, and `NULL = 'false'` is NULL (not true), so a missing claim is
--      denied, not silently trusted.
--   2. `exists (select 1 from public.profiles p where p.id = auth.uid())` —
--      the caller's uid must resolve to a real application profile, not
--      just "any signed-in identity". This query is itself subject to
--      `profiles`' own RLS ("profiles: select own",
--      `using (auth.uid() = id)`), which is satisfiable by exactly the
--      caller looking up their own row — no cross-table recursion back into
--      sessions/zones/etc., so this doesn't reintroduce the recursion bug
--      `is_session_owner()` was originally written to avoid (see
--      supabase/migrations-legacy/0001_init.sql's comment on that).
--
-- Verified against the installed Supabase/GoTrue version (local stack, same
-- image family as production):
--   * `is_anonymous` is a genuine top-level claim on every issued JWT —
--     always `true` for a supabase.auth.signInAnonymously() session, always
--     `false` for a real (password/magic-link/OAuth) sign-in. Confirmed by
--     decoding real tokens from both flows against this project's local
--     stack.
--   * `auth.jwt()` (returns the full claim set as jsonb) is a supported
--     built-in SQL helper on this Postgres image, alongside the
--     already-used `auth.uid()` / `auth.role()`.
--
-- Every other RLS policy in the schema already scopes correctly:
--   * "owner full access" policies key off auth.uid() = owner_id, which an
--     anonymous session can never match (its uid is a fresh, unrelated id).
--   * "viewer read granted" policies require a session_viewer_grants row
--     tied to that specific session, so a page-granted viewer's access
--     already stays limited to the one session they redeemed a token for.
-- Only the blanket "any authenticated caller may read any template" shape
-- was missing a fail-closed non-anonymous-staff check.

drop policy "sessions: templates team-readable" on public.sessions;
create policy "sessions: templates team-readable" on public.sessions
  for select to authenticated
  using (
    is_template = true
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );

drop policy "variations: templates team-readable" on public.variations;
create policy "variations: templates team-readable" on public.variations
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );

drop policy "zones: templates team-readable" on public.zones;
create policy "zones: templates team-readable" on public.zones
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );

drop policy "zone_variation_scope: templates team-readable" on public.zone_variation_scope;
create policy "zone_variation_scope: templates team-readable" on public.zone_variation_scope
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_variation_scope.zone_id and s.is_template = true
    )
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );

drop policy "decisions: templates team-readable" on public.decisions;
create policy "decisions: templates team-readable" on public.decisions
  for select to authenticated
  using (
    exists (select 1 from public.sessions s where s.id = session_id and s.is_template = true)
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );

drop policy "zone_comments: templates team-readable" on public.zone_comments;
create policy "zone_comments: templates team-readable" on public.zone_comments
  for select to authenticated
  using (
    exists (
      select 1 from public.zones z
      join public.sessions s on s.id = z.session_id
      where z.id = zone_comments.zone_id and s.is_template = true
    )
    and (auth.jwt() ->> 'is_anonymous') = 'false'
    and exists (select 1 from public.profiles p where p.id = auth.uid())
  );
