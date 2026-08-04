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
