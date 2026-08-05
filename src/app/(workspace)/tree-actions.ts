"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { CORRELATION_HEADER } from "@/lib/logger";
import { archiveClientGoverned, renameClientGoverned, restoreClientGoverned } from "@/lib/governance/clients";
import { archiveProjectGoverned, restoreProjectGoverned } from "@/lib/governance/projects";
import { archivePageGoverned, restorePageGoverned } from "@/lib/governance/pages";

async function requireUserId() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

// The proxy/middleware layer (src/lib/supabase/middleware.ts) stamps a
// fresh server-generated x-request-id on every request; reading it back
// here ties each governed mutation's audit_events row to the same
// correlation id already used for this request's structured logging.
async function currentCorrelationId() {
  const h = await headers();
  return h.get(CORRELATION_HEADER);
}

function refresh() {
  revalidatePath("/dashboard", "layout");
}

// ---------------------------------------------------------------------------
// clients
// ---------------------------------------------------------------------------

// Routed through the governed rename_client_governed() database function
// (Stage B, Slice 1) instead of a direct .update() - see
// src/lib/governance/clients.ts. Same visible behaviour, same access
// control (still owner-scoped RLS), now with an atomic audit_events record.
export async function renameClient(clientId: string, name: string) {
  await requireUserId();
  const trimmed = name.trim();
  if (!trimmed) return;
  const supabase = await createClient();
  await renameClientGoverned(supabase, clientId, trimmed);
  refresh();
}

// Creates a client with just a name (logo comes after, from the edit screen,
// since the storage path needs an existing client id). If returnTo is given
// (e.g. the new-project screen), redirects back there with the new client
// preselected instead of going to the edit screen.
export async function createClientOnly(formData: FormData) {
  const ownerId = await requireUserId();
  const name = String(formData.get("name") ?? "").trim();
  const returnTo = String(formData.get("return_to") ?? "");
  if (!name) return;

  const supabase = await createClient();
  const { count } = await supabase
    .from("clients")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);

  const { data: client, error } = await supabase
    .from("clients")
    .insert({ owner_id: ownerId, name, sort_order: count ?? 0 })
    .select("id")
    .single();
  if (error) throw new Error(`createClientOnly: ${error.message}`);

  refresh();
  redirect(returnTo ? `${returnTo}?clientId=${client.id}` : `/clients/${client.id}/edit`);
}

export async function updateClientLogoUrl(clientId: string, logoUrl: string | null) {
  await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("clients").update({ logo_url: logoUrl }).eq("id", clientId);
  if (error) throw new Error(`updateClientLogoUrl: ${error.message}`);
  refresh();
  revalidatePath(`/clients/${clientId}/edit`);
}

// Routed through archive_client_governed() (Stage B, Slice 2) instead of
// three direct .update() calls - see src/lib/governance/clients.ts. Same
// cascade (client's non-archived projects and their non-archived pages),
// same access control, now atomic with one audit_events record.
export async function archiveClient(clientId: string) {
  await requireUserId();
  const supabase = await createClient();
  await archiveClientGoverned(supabase, clientId, await currentCorrelationId());
  refresh();
}

export async function restoreClient(clientId: string) {
  await requireUserId();
  const supabase = await createClient();
  await restoreClientGoverned(supabase, clientId, await currentCorrelationId());
  refresh();
  revalidatePath("/vault");
}

export async function deleteClientPermanently(clientId: string) {
  await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("clients").delete().eq("id", clientId);
  if (error) throw new Error(`deleteClientPermanently: ${error.message}`);
  refresh();
  revalidatePath("/vault");
}

// ---------------------------------------------------------------------------
// projects
// ---------------------------------------------------------------------------

export async function renameProject(projectId: string, title: string) {
  await requireUserId();
  const trimmed = title.trim();
  if (!trimmed) return;
  const supabase = await createClient();
  const { error } = await supabase.from("projects").update({ title: trimmed }).eq("id", projectId);
  if (error) throw new Error(`renameProject: ${error.message}`);
  refresh();
}

// Routed through archive_project_governed() (Stage B, Slice 2) - see
// src/lib/governance/projects.ts. Same cascade (project's non-archived
// pages), same access control, now atomic with one audit_events record.
export async function archiveProject(projectId: string) {
  await requireUserId();
  const supabase = await createClient();
  await archiveProjectGoverned(supabase, projectId, await currentCorrelationId());
  refresh();
}

export async function restoreProject(projectId: string) {
  await requireUserId();
  const supabase = await createClient();
  await restoreProjectGoverned(supabase, projectId, await currentCorrelationId());
  refresh();
  revalidatePath("/vault");
}

export async function deleteProjectPermanently(projectId: string) {
  await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", projectId);
  if (error) throw new Error(`deleteProjectPermanently: ${error.message}`);
  refresh();
  revalidatePath("/vault");
}

// ---------------------------------------------------------------------------
// pages (sessions)
// ---------------------------------------------------------------------------

export async function renamePage(pageId: string, title: string) {
  await requireUserId();
  const trimmed = title.trim();
  if (!trimmed) return;
  const supabase = await createClient();
  const { error } = await supabase.from("sessions").update({ title: trimmed }).eq("id", pageId);
  if (error) throw new Error(`renamePage: ${error.message}`);
  refresh();
}

// Routed through archive_page_governed() (Stage B, Slice 2) - see
// src/lib/governance/pages.ts. Same one-level sub-page cascade, same
// access control, now atomic with one audit_events record.
export async function archivePage(pageId: string) {
  await requireUserId();
  const supabase = await createClient();
  await archivePageGoverned(supabase, pageId, await currentCorrelationId());
  refresh();
}

export async function restorePage(pageId: string) {
  await requireUserId();
  const supabase = await createClient();
  await restorePageGoverned(supabase, pageId, await currentCorrelationId());
  refresh();
  revalidatePath("/vault");
}

export async function deletePagePermanently(pageId: string) {
  await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("sessions").delete().eq("id", pageId);
  if (error) throw new Error(`deletePagePermanently: ${error.message}`);
  refresh();
  revalidatePath("/vault");
}

// ---------------------------------------------------------------------------
// reorder
// ---------------------------------------------------------------------------

export async function reorderProjects(orderedProjectIds: string[]) {
  await requireUserId();
  const supabase = await createClient();
  await Promise.all(
    orderedProjectIds.map((id, index) =>
      supabase.from("projects").update({ sort_order: index }).eq("id", id)
    )
  );
  refresh();
}

export async function reorderPages(orderedPageIds: string[]) {
  await requireUserId();
  const supabase = await createClient();
  await Promise.all(
    orderedPageIds.map((id, index) =>
      supabase.from("sessions").update({ sort_order: index }).eq("id", id)
    )
  );
  refresh();
}

// Moves a page to become a (top-level, if newParentId is null) page or a
// sub-page of newParentId, appended at the end of that list. Used by nav
// tree drag-and-drop: dropping a page onto another page nests it underneath;
// dropping a sub-page among top-level pages promotes it back out.
export async function movePageToParent(pageId: string, newParentId: string | null) {
  await requireUserId();
  const supabase = await createClient();

  const { data: pageRow, error: pageError } = await supabase
    .from("sessions")
    .select("project_id")
    .eq("id", pageId)
    .single();
  if (pageError) throw new Error(`movePageToParent (read page): ${pageError.message}`);
  if (!pageRow.project_id) return;

  if (newParentId) {
    // Walk up from the proposed new parent toward the root; if we ever hit
    // pageId itself, newParentId is a descendant of pageId and moving there
    // would create a cycle.
    let current: string | null = newParentId;
    while (current) {
      if (current === pageId) return;
      const { data }: { data: { parent_session_id: string | null } | null } = await supabase
        .from("sessions")
        .select("parent_session_id")
        .eq("id", current)
        .maybeSingle();
      current = data?.parent_session_id ?? null;
    }
  }

  let countQuery = supabase
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .eq("project_id", pageRow.project_id);
  countQuery = newParentId
    ? countQuery.eq("parent_session_id", newParentId)
    : countQuery.is("parent_session_id", null);
  const { count } = await countQuery;

  const { error } = await supabase
    .from("sessions")
    .update({ parent_session_id: newParentId, sort_order: count ?? 0 })
    .eq("id", pageId);
  if (error) throw new Error(`movePageToParent: ${error.message}`);
  refresh();
}
