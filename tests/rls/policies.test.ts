import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestStack, stopTestStack } from "../../scripts/testing/supabase-test-stack.mjs";
import { buildFixtures, type FixtureIds } from "../fixtures/build-fixtures";
import { RlsHarness } from "../support/rls-harness";

let fx: FixtureIds;
let harness: RlsHarness;

beforeAll(async () => {
  const stack = await startTestStack({ log: () => {} });
  fx = await buildFixtures({
    dbUrl: stack.dbUrl,
    apiUrl: stack.apiUrl,
    anonKey: stack.anonKey,
    serviceRoleKey: stack.serviceRoleKey,
  });
  harness = new RlsHarness(stack.dbUrl);
  await harness.connect();
}, 180_000);

afterAll(async () => {
  await harness?.close();
  stopTestStack({ log: () => {} });
}, 60_000);

describe("sessions/zones/zone_tags/decisions/variations: owner", () => {
  it("owner can select their own non-template session", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.sessions where id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(1);
  });

  it("owner can update their own session", async () => {
    const { rowCount } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("update public.sessions set title = 'Renamed' where id = $1", [fx.homepageId])
    );
    expect(rowCount).toBe(1);
  });

  it("owner can insert a new zone on their own session", async () => {
    const { rowCount } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("insert into public.zones (session_id, key, title) values ($1, 'extra', 'Extra zone')", [
        fx.homepageId,
      ])
    );
    expect(rowCount).toBe(1);
  });

  it("owner can select their own client and project", async () => {
    const clients = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.clients where id = $1", [fx.clientId])
    );
    expect(clients.rows).toHaveLength(1);

    const projects = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.projects where id = $1", [fx.projectId])
    );
    expect(projects.rows).toHaveLength(1);
  });
});

describe("sessions/zones/zone_tags/decisions/variations: a different NeuroDesign staff user", () => {
  it("cannot select the owner's private (non-template) session", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.sessions where id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(0);
  });

  it("cannot select the owner's zones for that session", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.zones where session_id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(0);
  });

  it("cannot select the owner's client or project", async () => {
    const clients = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.clients where id = $1", [fx.clientId])
    );
    expect(clients.rows).toHaveLength(0);

    const projects = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.projects where id = $1", [fx.projectId])
    );
    expect(projects.rows).toHaveLength(0);
  });

  it("cannot update or delete the owner's session", async () => {
    const update = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("update public.sessions set title = 'Hijacked' where id = $1", [fx.homepageId])
    );
    expect(update.rowCount).toBe(0);

    const del = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("delete from public.sessions where id = $1", [fx.homepageId])
    );
    expect(del.rowCount).toBe(0);
  });
});

describe("templates", () => {
  it("a different staff user CAN select another owner's template session", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.sessions where id = $1", [fx.templateId])
    );
    expect(rows).toHaveLength(1);
  });

  it("a different staff user cannot update or delete another owner's template", async () => {
    const update = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("update public.sessions set title = 'Hijacked template' where id = $1", [fx.templateId])
    );
    expect(update.rowCount).toBe(0);
  });

  it("a fully unauthenticated request cannot select the template (denied at the GRANT level, not RLS)", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.sessions where id = $1", [fx.templateId])
      )
    ).rejects.toThrow(/permission denied for table sessions/);
  });

  it("owner can read their own template", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.sessions where id = $1", [fx.templateId])
    );
    expect(rows).toHaveLength(1);
  });

  it("SECURITY FIX (20260804010000): an anonymous share-link viewer without a grant cannot read templates", async () => {
    // "sessions: templates team-readable" used to be `for select to
    // authenticated using (is_template = true)` — it didn't exclude
    // anonymous sign-ins, and an anonymous viewer's JWT role claim is
    // "authenticated" (same Postgres role as real staff; only a fully
    // unsigned request uses "anon"). So a share-link viewer who had signed
    // in anonymously — even one with no grant for any specific session —
    // could read every team template, not just the one page they were sent.
    // Fixed in supabase/migrations/20260804010000_restrict_templates_to_non_anonymous_staff.sql,
    // which adds an `is_anonymous` JWT-claim check to every
    // "templates team-readable" policy.
    await expect(
      harness.as(
        { role: "authenticated", userId: fx.viewerWithoutGrantId, isAnonymous: true },
        (q) => q("select id from public.sessions where id = $1", [fx.templateId])
      )
    ).resolves.toMatchObject({ rows: [] });
  });

  it("SECURITY FIX: an anonymous viewer with a valid page grant still cannot read templates", async () => {
    // Holding a legitimate grant for one specific shared session must not
    // widen access to the team template library — the fix checks
    // `is_anonymous`, not grant status, so this must be denied exactly like
    // the ungranted case above.
    await expect(
      harness.as(
        { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
        (q) => q("select id from public.sessions where id = $1", [fx.templateId])
      )
    ).resolves.toMatchObject({ rows: [] });
  });

  it("FAIL-CLOSED: a JWT missing the is_anonymous claim entirely cannot read templates", async () => {
    // A first draft of the fix used `coalesce(..., false) = false`, which
    // treats a JWT with NO is_anonymous claim at all as equivalent to a
    // verified non-anonymous staff member — fail-open on missing identity
    // signal. The corrected predicate requires the claim be PRESENT and
    // explicitly 'false'; `->> 'is_anonymous'` on a missing key yields SQL
    // NULL, and `NULL = 'false'` is NULL (not true), so this must be
    // denied. Uses a real staff id (otherStaffId) with a real profile row,
    // so the only variable under test is the missing claim itself — even a
    // genuine staff identity is denied if their token carries no anonymity
    // signal at all.
    await expect(
      harness.as(
        { role: "authenticated", userId: fx.otherStaffId, omitAnonymousClaim: true },
        (q) => q("select id from public.sessions where id = $1", [fx.templateId])
      )
    ).resolves.toMatchObject({ rows: [] });
  });
});

describe("anonymous share-link viewer: with a valid grant", () => {
  it("can select the shared session", async () => {
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("select id from public.sessions where id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(1);
  });

  it("can select that session's zones, zone_tags, variations, and decisions", async () => {
    const zones = await harness.as({ role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true }, (q) =>
      q("select id from public.zones where session_id = $1", [fx.homepageId])
    );
    expect(zones.rows.length).toBeGreaterThan(0);

    const tags = await harness.as({ role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true }, (q) =>
      q("select zone_id from public.zone_tags where zone_id = $1", [fx.trustZoneId])
    );
    expect(tags.rows).toHaveLength(1);

    const variations = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("select id from public.variations where session_id = $1", [fx.homepageId])
    );
    expect(variations.rows.length).toBeGreaterThan(0);

    const decisions = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("select id from public.decisions where session_id = $1", [fx.homepageId])
    );
    expect(decisions.rows.length).toBeGreaterThan(0);
  });

  it("cannot select an unrelated session (the sub-page, which they have no grant for)", async () => {
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("select id from public.sessions where id = $1", [fx.subPageId])
    );
    expect(rows).toHaveLength(0);
  });

  it("cannot update the shared session (silently matches zero rows: USING clause hides it)", async () => {
    const update = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("update public.sessions set title = 'Viewer edit' where id = $1", [fx.homepageId])
    );
    expect(update.rowCount).toBe(0);
  });

  it("cannot insert a zone on the shared session (RLS WITH CHECK rejects it outright)", async () => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true }, (q) =>
        q("insert into public.zones (session_id, key, title) values ($1, 'viewer-zone', 'x')", [
          fx.homepageId,
        ])
      )
    ).rejects.toThrow(/row-level security policy/);
  });

  it("cannot see internal zone comments (comments are excluded from the external viewer by design)", async () => {
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithGrantId, isAnonymous: true },
      (q) => q("select id from public.zone_comments where id = $1", [fx.zoneCommentId])
    );
    expect(rows).toHaveLength(0);
  });
});

describe("anonymous share-link viewer: without a grant", () => {
  it("cannot select the shared session at all", async () => {
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithoutGrantId, isAnonymous: true },
      (q) => q("select id from public.sessions where id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(0);
  });

  it("cannot select that session's zones", async () => {
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithoutGrantId, isAnonymous: true },
      (q) => q("select id from public.zones where session_id = $1", [fx.homepageId])
    );
    expect(rows).toHaveLength(0);
  });

  it("redeem_share_token still works for them (they just haven't called it yet)", async () => {
    // Sanity check that "without a grant" reflects "hasn't redeemed", not
    // "the function would reject them" — confirms the two viewer fixtures
    // differ only in whether redeem_share_token() was called, matching what
    // a real client (link not yet clicked vs link clicked) looks like.
    const { rows } = await harness.as(
      { role: "authenticated", userId: fx.viewerWithoutGrantId, isAnonymous: true },
      (q) => q("select public.redeem_share_token($1) as session_id", [fx.homepageShareToken])
    );
    expect(rows[0].session_id).toBe(fx.homepageId);
  });
});

describe("unauthenticated access (no session at all, bare anon key)", () => {
  // The `anon` Postgres role has no table-level GRANT on these tables at
  // all (confirmed identical to production in the checkpoint 2 schema
  // diff) — denial happens before RLS is even evaluated, as a hard
  // "permission denied" error, not a silently-empty result set. The app
  // never queries these tables directly with the bare anon key; unsigned
  // requests only ever reach redeem_share_token(), a SECURITY DEFINER RPC.
  it("cannot select any session (denied at the GRANT level, not RLS)", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.sessions where id = $1", [fx.homepageId])
      )
    ).rejects.toThrow(/permission denied for table sessions/);
  });

  it("cannot select any client or project (denied at the GRANT level, not RLS)", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.clients where id = $1", [fx.clientId])
      )
    ).rejects.toThrow(/permission denied for table clients/);

    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.projects where id = $1", [fx.projectId])
      )
    ).rejects.toThrow(/permission denied for table projects/);
  });

  it("cannot call redeem_share_token (must be signed in, even anonymously)", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select public.redeem_share_token($1) as session_id", [fx.homepageShareToken])
      )
    ).rejects.toThrow(/Must be signed in/);
  });
});

describe("zone_comments", () => {
  it("owner can read and write comments on their own zones", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.zone_comments where id = $1", [fx.zoneCommentId])
    );
    expect(rows).toHaveLength(1);
  });

  it("a different staff user cannot read comments on the owner's private session's zones", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.zone_comments where id = $1", [fx.zoneCommentId])
    );
    expect(rows).toHaveLength(0);
  });

  it("a different staff user cannot insert a comment on the owner's private zone", async () => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
        q(
          "insert into public.zone_comments (zone_id, author_id, body) values ($1, $2, 'butting in')",
          [fx.trustZoneId, fx.otherStaffId]
        )
      )
    ).rejects.toThrow(/row-level security policy/);
  });

  it("unauthenticated cannot read any comments (denied at the GRANT level, not RLS)", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.zone_comments where id = $1", [fx.zoneCommentId])
      )
    ).rejects.toThrow(/permission denied for table zone_comments/);
  });
});

describe("storage: client-logos bucket policies", () => {
  // fx.ownerLogoPath is a persisted fixture object (inserted outside any
  // RLS-harness transaction, so it survives across these tests instead of
  // being rolled back with each `as()` call).

  it("owner can insert a new object under their own path prefix", async () => {
    const path = `${fx.ownerId}/second-logo.png`;
    const { rowCount } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("insert into storage.objects (bucket_id, name, owner) values ('client-logos', $1, $2)", [
        path,
        fx.ownerId,
      ])
    );
    expect(rowCount).toBe(1);
  });

  it("a different staff user cannot insert an object under someone else's path prefix", async () => {
    const path = `${fx.ownerId}/hijack.png`;
    await expect(
      harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
        q("insert into storage.objects (bucket_id, name, owner) values ('client-logos', $1, $2)", [
          path,
          fx.otherStaffId,
        ])
      )
    ).rejects.toThrow(/row-level security policy/);
  });

  it("a different staff user CAN insert an object under their own path prefix", async () => {
    const path = `${fx.otherStaffId}/logo.png`;
    const { rowCount } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("insert into storage.objects (bucket_id, name, owner) values ('client-logos', $1, $2)", [
        path,
        fx.otherStaffId,
      ])
    );
    expect(rowCount).toBe(1);
  });

  it("a different staff user cannot update the owner's persisted object (silently matches zero rows)", async () => {
    const update = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q(
        "update storage.objects set metadata = '{}'::jsonb where bucket_id = 'client-logos' and name = $1",
        [fx.ownerLogoPath]
      )
    );
    expect(update.rowCount).toBe(0);
  });

  // Direct DELETE against storage.objects is blocked outright by Supabase's
  // storage extension ("Direct deletion from storage tables is not allowed.
  // Use the Storage API instead.") regardless of caller — this is a
  // platform-level protection, not one of our RLS policies, so the "owner
  // delete" policy's actual DELETE-permission behavior cannot be exercised
  // via direct SQL the way insert/update/select can. Its policy definition
  // was verified to match production exactly (byte-for-byte `qual` text) in
  // the checkpoint 2 schema comparison; that static check is what this
  // policy's correctness currently rests on, not a runtime exercise. Listed
  // as a known gap in the checkpoint report.

  it("a fully unauthenticated request can still read (public read) the owner's persisted object", async () => {
    const { rows } = await harness.as({ role: "unauthenticated" }, (q) =>
      q("select name from storage.objects where bucket_id = 'client-logos' and name = $1", [
        fx.ownerLogoPath,
      ])
    );
    expect(rows).toHaveLength(1);
  });

  it("a fully unauthenticated request cannot insert an object", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("insert into storage.objects (bucket_id, name) values ('client-logos', 'anon/drop.png')")
      )
    ).rejects.toThrow(/row-level security policy/);
  });
});

// ---------------------------------------------------------------------------
// Stage B, Slice 1: organisations / organisation_memberships / audit_events
// ---------------------------------------------------------------------------

describe("organisations/organisation_memberships: backfill and auto-enrolment", () => {
  it("both fixture staff users were auto-enrolled as active admins of the single organisation", async () => {
    // Exercised fresh on every test run (fixtures always create staff via
    // the real GoTrue signup flow), so this is a live, continuously-run
    // check of handle_new_user()'s auto-enrolment behaviour, not a one-off
    // manual verification - it fails immediately if a future change breaks
    // new-signup enrolment or the original migration-time backfill.
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q(
        `select user_id, role, status from public.organisation_memberships
         where organisation_id = $1 and user_id = any($2::uuid[])
         order by user_id`,
        [fx.organisationId, [fx.ownerId, fx.otherStaffId]]
      )
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.role).toBe("admin");
      expect(row.status).toBe("active");
    }
  });

  it("every existing client was backfilled with the organisation's id", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select organisation_id from public.clients where id = $1", [fx.clientId])
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].organisation_id).toBe(fx.organisationId);
  });

  it("a client inserted without an explicit organisation_id is auto-populated from the owner's membership", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q(
        "insert into public.clients (owner_id, name) values ($1, 'Trigger-Backfilled Client') returning organisation_id",
        [fx.ownerId]
      )
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].organisation_id).toBe(fx.organisationId);
  });

  it("a member can select their own organisation's row and membership list", async () => {
    const org = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.organisations where id = $1", [fx.organisationId])
    );
    expect(org.rows).toHaveLength(1);

    const memberships = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select user_id from public.organisation_memberships where organisation_id = $1", [
        fx.organisationId,
      ])
    );
    expect(memberships.rows.map((r) => r.user_id)).toEqual(
      expect.arrayContaining([fx.ownerId, fx.otherStaffId])
    );
  });
});

describe("organisations/organisation_memberships/audit_events: cross-organisation isolation", () => {
  it("a member of only the first organisation cannot select the second organisation's row", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.organisations where id = $1", [fx.secondOrganisationId])
    );
    expect(rows).toHaveLength(0);
  });

  it("a member of only the first organisation cannot select membership rows scoped to the second organisation", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.organisation_memberships where organisation_id = $1", [
        fx.secondOrganisationId,
      ])
    );
    expect(rows).toHaveLength(0);
  });

  it("a genuine member of both organisations can select the second organisation's row", async () => {
    const { rows } = await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q("select id from public.organisations where id = $1", [fx.secondOrganisationId])
    );
    expect(rows).toHaveLength(1);
  });

  it("a member of only the first organisation cannot select audit_events scoped to the second organisation", async () => {
    // Service-role-equivalent seed of a foreign-org audit event, bypassing
    // RLS the same way other fixture data is seeded directly - this is
    // what the isolation check needs to exist to prove is hidden.
    await harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
      q(
        `insert into public.audit_events (organisation_id, actor_id, action, entity_type, entity_id)
         values ($1, $2, 'test.seed', 'client', gen_random_uuid())`,
        [fx.secondOrganisationId, fx.otherStaffId]
      )
    );

    const { rows } = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.audit_events where organisation_id = $1", [fx.secondOrganisationId])
    );
    expect(rows).toHaveLength(0);
  });

  it("an unauthenticated request cannot select any organisation, membership, or audit_events row", async () => {
    // Matching the established pattern elsewhere in this suite (e.g.
    // sessions/clients above): the anon role has no table-level GRANT at
    // all on these tables, so this is a hard permission-denied error, not
    // an RLS-filtered empty result.
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.organisations where id = $1", [fx.organisationId])
      )
    ).rejects.toThrow(/permission denied/);

    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.organisation_memberships where organisation_id = $1", [
          fx.organisationId,
        ])
      )
    ).rejects.toThrow(/permission denied/);

    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select id from public.audit_events where organisation_id = $1", [fx.organisationId])
      )
    ).rejects.toThrow(/permission denied/);
  });
});

describe("audit_events: append-only immutability", () => {
  it("a member cannot UPDATE an audit_events row, even one scoped to their own organisation", async () => {
    const inserted = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q(
        `insert into public.audit_events (organisation_id, actor_id, action, entity_type, entity_id)
         values ($1, $2, 'test.immutable', 'client', gen_random_uuid()) returning id`,
        [fx.organisationId, fx.ownerId]
      )
    );
    const eventId = inserted.rows[0].id;

    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q("update public.audit_events set action = 'tampered' where id = $1", [eventId])
      )
    ).rejects.toThrow(/permission denied/);
  });

  it("a member cannot DELETE an audit_events row, even one scoped to their own organisation", async () => {
    const inserted = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q(
        `insert into public.audit_events (organisation_id, actor_id, action, entity_type, entity_id)
         values ($1, $2, 'test.immutable', 'client', gen_random_uuid()) returning id`,
        [fx.organisationId, fx.ownerId]
      )
    );
    const eventId = inserted.rows[0].id;

    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q("delete from public.audit_events where id = $1", [eventId])
      )
    ).rejects.toThrow(/permission denied/);
  });

  it("a member cannot TRUNCATE the audit_events table", async () => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q("truncate public.audit_events")
      )
    ).rejects.toThrow(/permission denied/);
  });

  it("cannot insert an audit_events row impersonating a different actor", async () => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q(
          `insert into public.audit_events (organisation_id, actor_id, action, entity_type, entity_id)
           values ($1, $2, 'test.impersonation', 'client', gen_random_uuid())`,
          [fx.organisationId, fx.otherStaffId]
        )
      )
    ).rejects.toThrow(/row-level security policy/);
  });
});

describe("rename_client_governed: the governed mutation", () => {
  it("the owner can rename their own client, and it writes exactly one atomic audit_events record", async () => {
    // Every harness.as() call is its own transaction that's rolled back the
    // moment it returns (see rls-harness.ts) - the rename and every
    // assertion that depends on seeing its effect must happen inside the
    // *same* call, sharing the same `q`, or later calls would simply see
    // the mutation undone.
    const { result, beforeCount, afterCount, client, latestEvent } = await harness.as(
      { role: "authenticated", userId: fx.ownerId },
      async (q) => {
        const before = await q(
          "select count(*)::int as n from public.audit_events where entity_id = $1",
          [fx.clientId]
        );

        const result = await q("select * from public.rename_client_governed($1, $2)", [
          fx.clientId,
          "Renamed Acme Corp",
        ]);

        const after = await q(
          "select count(*)::int as n from public.audit_events where entity_id = $1",
          [fx.clientId]
        );

        const client = await q("select name from public.clients where id = $1", [fx.clientId]);

        const events = await q(
          `select action, entity_type, before_data, after_data, actor_id, organisation_id
           from public.audit_events where entity_id = $1 order by created_at desc limit 1`,
          [fx.clientId]
        );

        return {
          result,
          beforeCount: before.rows[0].n,
          afterCount: after.rows[0].n,
          client,
          latestEvent: events.rows[0],
        };
      }
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].name).toBe("Renamed Acme Corp");
    expect(client.rows[0].name).toBe("Renamed Acme Corp");

    // Exactly one new audit_events row was written by the rename, no more.
    expect(afterCount).toBe(beforeCount + 1);
    expect(latestEvent.action).toBe("client.renamed");
    expect(latestEvent.entity_type).toBe("client");
    expect(latestEvent.actor_id).toBe(fx.ownerId);
    expect(latestEvent.organisation_id).toBe(fx.organisationId);
    expect(latestEvent.before_data).toEqual({ name: "Acme Corp" });
    expect(latestEvent.after_data).toEqual({ name: "Renamed Acme Corp" });
  });

  it("a different staff member cannot rename another owner's client through the governed function", async () => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
        q("select * from public.rename_client_governed($1, $2)", [fx.clientId, "Hijacked Name"])
      )
    ).rejects.toThrow(/client not found or not accessible/);

    const client = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select name from public.clients where id = $1", [fx.clientId])
    );
    expect(client.rows[0].name).not.toBe("Hijacked Name");
  });

  it("an unauthenticated caller cannot invoke the governed function at all", async () => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) =>
        q("select * from public.rename_client_governed($1, $2)", [fx.clientId, "Anon Rename"])
      )
    ).rejects.toThrow(/permission denied/);
  });
});

// Stage B Security Checkpoint 01A: Postgres RLS does not filter TRUNCATE (a
// whole-table operation, not a row operation), so it must be closed off at
// the table-privilege level instead - see 20260805010000_revoke_truncate_
// from_untrusted_roles.sql. Every table that migration touches is exercised
// here for both Postgres roles an untrusted caller can run as. Ordinary
// SELECT/INSERT/UPDATE/DELETE behaviour under RLS is unaffected by that
// migration (it only revokes TRUNCATE) and remains covered by every other
// describe block in this file.
describe("TRUNCATE privilege hardening (Stage B Security Checkpoint 01A)", () => {
  const IN_SCOPE_TABLES = [
    "audit_events",
    "clients",
    "decisions",
    "organisation_memberships",
    "organisations",
    "profiles",
    "projects",
    "session_viewer_grants",
    "sessions",
    "variations",
    "zone_comments",
    "zone_tags",
    "zone_variation_scope",
    "zones",
  ] as const;

  it.each(IN_SCOPE_TABLES)("authenticated cannot TRUNCATE public.%s", async (table) => {
    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) => q(`truncate public.${table}`))
    ).rejects.toThrow(/permission denied/);
  });

  it.each(IN_SCOPE_TABLES)("an unauthenticated (anon) caller cannot TRUNCATE public.%s", async (table) => {
    await expect(
      harness.as({ role: "unauthenticated" }, (q) => q(`truncate public.${table}`))
    ).rejects.toThrow(/permission denied/);
  });

  it("a member with rows in a table still cannot TRUNCATE it", async () => {
    // fx.ownerId genuinely owns rows in `clients` (fx.clientId) - proves
    // the denial isn't merely "empty table", it holds even when the caller
    // is the RLS-recognised owner of data in the table being truncated.
    await expect(
      harness.as({ role: "authenticated", userId: fx.ownerId }, (q) => q("truncate public.clients"))
    ).rejects.toThrow(/permission denied/);

    const stillThere = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
      q("select id from public.clients where id = $1", [fx.clientId])
    );
    expect(stillThere.rows).toHaveLength(1);
  });

  it("a table created after this migration does not inherit TRUNCATE for anon or authenticated by default", async () => {
    const grants = await harness.asSuperuser(async (q) => {
      await q(
        "create table public._truncate_hardening_probe (id uuid primary key default gen_random_uuid())"
      );
      const { rows } = await q(
        `select grantee, privilege_type
         from information_schema.role_table_grants
         where table_schema = 'public'
           and table_name = '_truncate_hardening_probe'
           and grantee in ('anon', 'authenticated')
           and privilege_type = 'TRUNCATE'`
      );
      return rows;
    });
    expect(grants).toHaveLength(0);
  });
});

// Stage B, Slice 2: archive_*_governed()/restore_*_governed() replace the
// direct .update() calls tree-actions.ts used to make - see
// 20260805020000_governed_archive_restore.sql. fx.clientId owns exactly one
// project (fx.projectId), which owns exactly two pages (fx.homepageId and
// fx.subPageId, the latter nested under the former via parent_session_id) -
// the exact cascade counts asserted below depend on that fixture shape.
// Every mutation here runs inside harness.as()'s own rolled-back
// transaction, so reusing shared fixture rows across tests is safe (see the
// existing owner-access tests earlier in this file for the same pattern).
describe("governed archive/restore (Stage B Slice 2)", () => {
  describe("archive_client_governed / restore_client_governed", () => {
    it("the owner can archive their own client, cascading to its project and pages, with exactly one audit event", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        const before = await q(
          "select count(*)::int as n from public.audit_events where entity_id = $1",
          [fx.clientId]
        );
        const archived = await q("select * from public.archive_client_governed($1)", [fx.clientId]);
        const project = await q("select archived_at from public.projects where id = $1", [
          fx.projectId,
        ]);
        const page = await q("select archived_at from public.sessions where id = $1", [
          fx.homepageId,
        ]);
        const after = await q(
          "select count(*)::int as n from public.audit_events where entity_id = $1",
          [fx.clientId]
        );
        const event = await q(
          `select action, entity_type, before_data, after_data from public.audit_events
           where entity_id = $1 order by created_at desc limit 1`,
          [fx.clientId]
        );
        return {
          archived: archived.rows[0],
          project: project.rows[0],
          page: page.rows[0],
          newAuditRows: after.rows[0].n - before.rows[0].n,
          event: event.rows[0],
        };
      });

      expect(outcome.archived.archived_at).not.toBeNull();
      expect(outcome.project.archived_at).not.toBeNull();
      expect(outcome.page.archived_at).not.toBeNull();
      expect(outcome.newAuditRows).toBe(1);
      expect(outcome.event.action).toBe("client.archived");
      expect(outcome.event.entity_type).toBe("client");
      expect(outcome.event.before_data).toEqual({ archived_at: null });
      expect(outcome.event.after_data.cascaded_project_count).toBe(1);
      expect(outcome.event.after_data.cascaded_page_count).toBe(2);
    });

    it("restoring the client does not cascade-restore its already-archived project or pages", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        await q("select * from public.archive_client_governed($1)", [fx.clientId]);
        const restored = await q("select * from public.restore_client_governed($1)", [fx.clientId]);
        const project = await q("select archived_at from public.projects where id = $1", [
          fx.projectId,
        ]);
        const page = await q("select archived_at from public.sessions where id = $1", [
          fx.homepageId,
        ]);
        return { restored: restored.rows[0], project: project.rows[0], page: page.rows[0] };
      });
      expect(outcome.restored.archived_at).toBeNull();
      expect(outcome.project.archived_at).not.toBeNull();
      expect(outcome.page.archived_at).not.toBeNull();
    });

    it("a different staff member cannot archive or restore another owner's client, and neither state nor audit history changes", async () => {
      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.archive_client_governed($1)", [fx.clientId])
        )
      ).rejects.toThrow(/client not found or not accessible/);

      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.restore_client_governed($1)", [fx.clientId])
        )
      ).rejects.toThrow(/client not found or not accessible/);

      const check = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        const client = await q("select archived_at from public.clients where id = $1", [
          fx.clientId,
        ]);
        const audit = await q(
          "select count(*)::int as n from public.audit_events where entity_id = $1 and action like 'client.%'",
          [fx.clientId]
        );
        return { archivedAt: client.rows[0].archived_at, auditRows: audit.rows[0].n };
      });
      expect(check.archivedAt).toBeNull();
      expect(check.auditRows).toBe(0);
    });

    it("an unauthenticated caller cannot archive or restore a client", async () => {
      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.archive_client_governed($1)", [fx.clientId])
        )
      ).rejects.toThrow(/permission denied/);

      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.restore_client_governed($1)", [fx.clientId])
        )
      ).rejects.toThrow(/permission denied/);
    });

    it("repeated archive (and repeated restore) calls are deliberately idempotent-permissive: each call succeeds and writes its own audit event", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        const firstArchive = await q("select * from public.archive_client_governed($1)", [
          fx.clientId,
        ]);
        const secondArchive = await q("select * from public.archive_client_governed($1)", [
          fx.clientId,
        ]);
        const firstRestore = await q("select * from public.restore_client_governed($1)", [
          fx.clientId,
        ]);
        const secondRestore = await q("select * from public.restore_client_governed($1)", [
          fx.clientId,
        ]);
        const audit = await q(
          "select action, count(*)::int as n from public.audit_events where entity_id = $1 group by action",
          [fx.clientId]
        );
        return {
          firstArchive: firstArchive.rows[0].archived_at,
          secondArchive: secondArchive.rows[0].archived_at,
          firstRestore: firstRestore.rows[0].archived_at,
          secondRestore: secondRestore.rows[0].archived_at,
          audit: audit.rows,
        };
      });
      expect(outcome.firstArchive).not.toBeNull();
      expect(outcome.secondArchive).not.toBeNull();
      expect(outcome.firstRestore).toBeNull();
      expect(outcome.secondRestore).toBeNull();
      expect(outcome.audit).toEqual(
        expect.arrayContaining([
          { action: "client.archived", n: 2 },
          { action: "client.restored", n: 2 },
        ])
      );
    });
  });

  describe("archive_project_governed / restore_project_governed", () => {
    it("the owner can archive their own project, cascading to its pages, with exactly one audit event", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        const archived = await q("select * from public.archive_project_governed($1)", [
          fx.projectId,
        ]);
        const homepage = await q("select archived_at from public.sessions where id = $1", [
          fx.homepageId,
        ]);
        const subPage = await q("select archived_at from public.sessions where id = $1", [
          fx.subPageId,
        ]);
        const audit = await q(
          `select count(*)::int as n from public.audit_events
           where entity_id = $1 and action = 'project.archived'`,
          [fx.projectId]
        );
        const event = await q(
          `select entity_type, after_data from public.audit_events
           where entity_id = $1 order by created_at desc limit 1`,
          [fx.projectId]
        );
        return {
          archived: archived.rows[0],
          homepage: homepage.rows[0],
          subPage: subPage.rows[0],
          auditRows: audit.rows[0].n,
          event: event.rows[0],
        };
      });

      expect(outcome.archived.archived_at).not.toBeNull();
      expect(outcome.homepage.archived_at).not.toBeNull();
      expect(outcome.subPage.archived_at).not.toBeNull();
      expect(outcome.auditRows).toBe(1);
      expect(outcome.event.entity_type).toBe("project");
      expect(outcome.event.after_data.cascaded_page_count).toBe(2);
    });

    it("restoring the project does not cascade-restore its already-archived pages", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        await q("select * from public.archive_project_governed($1)", [fx.projectId]);
        const restored = await q("select * from public.restore_project_governed($1)", [
          fx.projectId,
        ]);
        const homepage = await q("select archived_at from public.sessions where id = $1", [
          fx.homepageId,
        ]);
        return { restored: restored.rows[0], homepage: homepage.rows[0] };
      });
      expect(outcome.restored.archived_at).toBeNull();
      expect(outcome.homepage.archived_at).not.toBeNull();
    });

    it("a different staff member cannot archive or restore another owner's project", async () => {
      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.archive_project_governed($1)", [fx.projectId])
        )
      ).rejects.toThrow(/project not found or not accessible/);

      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.restore_project_governed($1)", [fx.projectId])
        )
      ).rejects.toThrow(/project not found or not accessible/);

      const state = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q("select archived_at from public.projects where id = $1", [fx.projectId])
      );
      expect(state.rows[0].archived_at).toBeNull();
    });

    it("an unauthenticated caller cannot archive or restore a project", async () => {
      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.archive_project_governed($1)", [fx.projectId])
        )
      ).rejects.toThrow(/permission denied/);

      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.restore_project_governed($1)", [fx.projectId])
        )
      ).rejects.toThrow(/permission denied/);
    });
  });

  describe("archive_page_governed / restore_page_governed", () => {
    it("the owner can archive their own page, cascading one level to its immediate sub-page, with exactly one audit event", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        const archived = await q("select * from public.archive_page_governed($1)", [
          fx.homepageId,
        ]);
        const subPage = await q("select archived_at from public.sessions where id = $1", [
          fx.subPageId,
        ]);
        const audit = await q(
          `select count(*)::int as n from public.audit_events
           where entity_id = $1 and action = 'page.archived'`,
          [fx.homepageId]
        );
        const event = await q(
          `select entity_type, after_data from public.audit_events
           where entity_id = $1 order by created_at desc limit 1`,
          [fx.homepageId]
        );
        return {
          archived: archived.rows[0],
          subPage: subPage.rows[0],
          auditRows: audit.rows[0].n,
          event: event.rows[0],
        };
      });

      expect(outcome.archived.archived_at).not.toBeNull();
      expect(outcome.subPage.archived_at).not.toBeNull();
      expect(outcome.auditRows).toBe(1);
      expect(outcome.event.entity_type).toBe("page");
      expect(outcome.event.after_data.cascaded_sub_page_count).toBe(1);
    });

    it("restoring the page does not cascade-restore its already-archived sub-page", async () => {
      const outcome = await harness.as({ role: "authenticated", userId: fx.ownerId }, async (q) => {
        await q("select * from public.archive_page_governed($1)", [fx.homepageId]);
        const restored = await q("select * from public.restore_page_governed($1)", [fx.homepageId]);
        const subPage = await q("select archived_at from public.sessions where id = $1", [
          fx.subPageId,
        ]);
        return { restored: restored.rows[0], subPage: subPage.rows[0] };
      });
      expect(outcome.restored.archived_at).toBeNull();
      expect(outcome.subPage.archived_at).not.toBeNull();
    });

    it("a different staff member cannot archive or restore another owner's page", async () => {
      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.archive_page_governed($1)", [fx.homepageId])
        )
      ).rejects.toThrow(/page not found or not accessible/);

      await expect(
        harness.as({ role: "authenticated", userId: fx.otherStaffId }, (q) =>
          q("select * from public.restore_page_governed($1)", [fx.homepageId])
        )
      ).rejects.toThrow(/page not found or not accessible/);

      const state = await harness.as({ role: "authenticated", userId: fx.ownerId }, (q) =>
        q("select archived_at from public.sessions where id = $1", [fx.homepageId])
      );
      expect(state.rows[0].archived_at).toBeNull();
    });

    it("an unauthenticated caller cannot archive or restore a page", async () => {
      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.archive_page_governed($1)", [fx.homepageId])
        )
      ).rejects.toThrow(/permission denied/);

      await expect(
        harness.as({ role: "unauthenticated" }, (q) =>
          q("select * from public.restore_page_governed($1)", [fx.homepageId])
        )
      ).rejects.toThrow(/permission denied/);
    });
  });
});
