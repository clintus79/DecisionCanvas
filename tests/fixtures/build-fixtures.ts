// Deterministic fixture builder for the RLS/e2e/a11y/visual test suites.
//
// Runs strictly AFTER all migrations have completed (never part of the
// migration chain — see docs/migration-runbook.md). Uses the real
// mechanisms production uses: staff accounts are created through the local
// GoTrue Admin API (the same trigger, handle_new_user(), creates their
// profiles row that a real signup would use); the anonymous "viewer with a
// valid grant" actually calls the real redeem_share_token() RPC as a real
// anonymous session, exercising the real grant-issuing path rather than
// hand-inserting a session_viewer_grants row.
//
// Everything else (client/project/pages/zones/decisions/comments/template/
// archive) is inserted directly via a service connection (the local
// Postgres superuser, which bypasses RLS) since fixture setup is not itself
// something we want RLS-gated.

import pg from "pg";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export interface FixtureIds {
  ownerId: string;
  ownerEmail: string;
  otherStaffId: string;
  otherStaffEmail: string;
  // The single organisation every @neurodesign.consulting signup is
  // auto-enrolled into (handle_new_user(), see
  // supabase/migrations/20260805000000_*.sql) - ownerId and otherStaffId
  // are both 'admin' members of this org, with no fixture step needed.
  organisationId: string;
  // A second, genuinely separate organisation that neither ownerId nor
  // otherStaffId belongs to (except where explicitly noted below), used to
  // prove cross-organisation RLS isolation.
  secondOrganisationId: string;
  // otherStaffId is deliberately also made a member of secondOrganisationId
  // (in addition to their automatic organisationId membership) - lets RLS
  // tests exercise "a real multi-org member can see both" alongside
  // "ownerId, a member of organisationId only, cannot see
  // secondOrganisationId's data" using existing fixture identities instead
  // of a dedicated throwaway user.
  clientId: string;
  archivedClientId: string;
  projectId: string;
  homepageId: string;
  homepageShareToken: string;
  subPageId: string;
  templateId: string;
  variationSdaId: string;
  variationMdaId: string;
  coreZoneId: string;
  trustZoneId: string;
  zoneCommentId: string;
  viewerWithGrantId: string;
  viewerWithoutGrantId: string;
  ownerLogoPath: string;
}

const OWNER_EMAIL = "fixture-owner@neurodesign.consulting";
const OTHER_STAFF_EMAIL = "fixture-other-staff@neurodesign.consulting";

async function createStaffUser(apiUrl: string, serviceRoleKey: string, email: string) {
  const res = await fetch(`${apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify({ email, email_confirm: true, password: crypto.randomUUID() }),
  });
  if (!res.ok) {
    throw new Error(`[fixtures] failed to create staff user ${email}: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return body.id as string;
}

async function createAnonymousViewer(apiUrl: string, anonKey: string) {
  const client = createSupabaseClient(apiUrl, anonKey);
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user) {
    throw new Error(`[fixtures] failed to create anonymous viewer: ${error?.message}`);
  }
  return { id: data.user.id, client };
}

export async function buildFixtures({
  dbUrl,
  apiUrl,
  anonKey,
  serviceRoleKey,
}: {
  dbUrl: string;
  apiUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}): Promise<FixtureIds> {
  const ownerId = await createStaffUser(apiUrl, serviceRoleKey, OWNER_EMAIL);
  const otherStaffId = await createStaffUser(apiUrl, serviceRoleKey, OTHER_STAFF_EMAIL);

  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();

  try {
    // ownerId/otherStaffId are already 'admin' members of this org via
    // handle_new_user()'s automatic enrolment - just look it up.
    const orgRow = await client.query(
      `select id from public.organisations where slug = 'neurodesign'`
    );
    if (orgRow.rows.length === 0) {
      throw new Error(
        "[fixtures] no 'neurodesign' organisation found - was the Stage B governance migration applied?"
      );
    }
    const organisationId = orgRow.rows[0].id as string;

    const secondOrgRow = await client.query(
      `insert into public.organisations (name, slug) values ('Rival Agency', 'rival-agency') returning id`
    );
    const secondOrganisationId = secondOrgRow.rows[0].id as string;

    // otherStaffId becomes a genuine member of both organisations; ownerId
    // remains a member of organisationId only.
    await client.query(
      `insert into public.organisation_memberships (organisation_id, user_id, role, status)
       values ($1, $2, 'admin', 'active')`,
      [secondOrganisationId, otherStaffId]
    );

    const clientRow = await client.query(
      `insert into public.clients (owner_id, name) values ($1, 'Acme Corp') returning id`,
      [ownerId]
    );
    const clientId = clientRow.rows[0].id as string;

    const archivedClientRow = await client.query(
      `insert into public.clients (owner_id, name, archived_at) values ($1, 'Old Client', now()) returning id`,
      [ownerId]
    );
    const archivedClientId = archivedClientRow.rows[0].id as string;

    const projectRow = await client.query(
      `insert into public.projects (owner_id, client_id, title) values ($1, $2, 'Website Redesign') returning id`,
      [ownerId, clientId]
    );
    const projectId = projectRow.rows[0].id as string;

    const homepageRow = await client.query(
      `insert into public.sessions (owner_id, project_id, title, sharing_enabled)
       values ($1, $2, 'Homepage', true) returning id, share_token`,
      [ownerId, projectId]
    );
    const homepageId = homepageRow.rows[0].id as string;
    const homepageShareToken = homepageRow.rows[0].share_token as string;

    const subPageRow = await client.query(
      `insert into public.sessions (owner_id, project_id, title, parent_session_id)
       values ($1, $2, 'Homepage / Details', $3) returning id`,
      [ownerId, projectId, homepageId]
    );
    const subPageId = subPageRow.rows[0].id as string;

    const templateRow = await client.query(
      `insert into public.sessions (owner_id, title, is_template, project_id)
       values ($1, 'Fixture Template', true, null) returning id`,
      [ownerId]
    );
    const templateId = templateRow.rows[0].id as string;

    const sdaRow = await client.query(
      `insert into public.variations (session_id, name, sort_order) values ($1, 'SDA', 0) returning id`,
      [homepageId]
    );
    const variationSdaId = sdaRow.rows[0].id as string;
    const mdaRow = await client.query(
      `insert into public.variations (session_id, name, sort_order) values ($1, 'MDA', 1) returning id`,
      [homepageId]
    );
    const variationMdaId = mdaRow.rows[0].id as string;

    const coreZoneRow = await client.query(
      `insert into public.zones (session_id, key, title, is_core, zone_type)
       values ($1, 'core', 'Core content', true, 'builtin') returning id`,
      [homepageId]
    );
    const coreZoneId = coreZoneRow.rows[0].id as string;

    const trustZoneRow = await client.query(
      `insert into public.zones (session_id, key, title, allowed_tags)
       values ($1, 'trust', 'Trust signals', array['above','lower','cut']) returning id`,
      [homepageId]
    );
    const trustZoneId = trustZoneRow.rows[0].id as string;

    await client.query(
      `insert into public.zone_tags (zone_id, tag, updated_by) values ($1, 'above', $2)`,
      [trustZoneId, ownerId]
    );

    await client.query(
      `insert into public.decisions (session_id, key, label, parent_zone_key, options, updated_by)
       values ($1, 'reviews', 'Reviews & star rating', 'trust',
         '[{"value":"include","label":"Include","color_token":"above","is_cut_equivalent":false},
           {"value":"cut","label":"Cut","color_token":"cut","is_cut_equivalent":true}]'::jsonb, $2)`,
      [homepageId, ownerId]
    );

    const commentRow = await client.query(
      `insert into public.zone_comments (zone_id, author_id, body) values ($1, $2, 'Looks good, ship it.') returning id`,
      [trustZoneId, ownerId]
    );
    const zoneCommentId = commentRow.rows[0].id as string;

    // A persisted storage fixture (inserted via the superuser connection,
    // outside any RLS-harness transaction so it survives past-test
    // rollbacks) representing a logo the owner has already uploaded.
    const ownerLogoPath = `${ownerId}/logo.png`;
    await client.query(
      `insert into storage.objects (bucket_id, name, owner) values ('client-logos', $1, $2)`,
      [ownerLogoPath, ownerId]
    );

    await client.end();

    const { id: viewerWithGrantId, client: viewerClient } = await createAnonymousViewer(apiUrl, anonKey);
    const { error: redeemError } = await viewerClient.rpc("redeem_share_token", {
      p_token: homepageShareToken,
    });
    if (redeemError) {
      throw new Error(`[fixtures] redeem_share_token failed: ${redeemError.message}`);
    }

    const { id: viewerWithoutGrantId } = await createAnonymousViewer(apiUrl, anonKey);

    return {
      ownerId,
      ownerEmail: OWNER_EMAIL,
      otherStaffId,
      otherStaffEmail: OTHER_STAFF_EMAIL,
      organisationId,
      secondOrganisationId,
      clientId,
      archivedClientId,
      projectId,
      homepageId,
      homepageShareToken,
      subPageId,
      templateId,
      variationSdaId,
      variationMdaId,
      coreZoneId,
      trustZoneId,
      zoneCommentId,
      viewerWithGrantId,
      viewerWithoutGrantId,
      ownerLogoPath,
    };
  } catch (err) {
    await client.end().catch(() => {});
    throw err;
  }
}
