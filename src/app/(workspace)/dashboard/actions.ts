"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cloneSessionStructure } from "@/lib/canvas/clone-session";

async function requireUserId() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return user.id;
}

// Used by the dedicated "Add a new project" screen, where the client is
// picked from a dropdown of existing clients (already has an id) rather than
// typed as free text.
export async function createProjectWithClientId(formData: FormData) {
  const ownerId = await requireUserId();
  const clientId = String(formData.get("client_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!clientId || !title) return;

  const supabase = await createClient();
  const { count } = await supabase
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId);

  const { data: project, error } = await supabase
    .from("projects")
    .insert({ owner_id: ownerId, client_id: clientId, title, sort_order: count ?? 0 })
    .select("id")
    .single();
  if (error) throw new Error(`createProjectWithClientId: ${error.message}`);

  revalidatePath("/dashboard", "layout");
  redirect(`/projects/${project.id}/setup`);
}

// Single entry point for "New session": blank (no source_session_id — still
// prefills the project's default named variations from the setup screen) or
// cloned from a template / any other session (cross-project duplication is
// allowed by design).
export async function createSession(formData: FormData) {
  const ownerId = await requireUserId();
  const projectId = String(formData.get("project_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const sourceSessionId = String(formData.get("source_session_id") ?? "");
  if (!projectId || !title) return;

  const supabase = await createClient();

  if (sourceSessionId) {
    const { data: source, error: sourceError } = await supabase
      .from("sessions")
      .select("id, above_fold_cap")
      .eq("id", sourceSessionId)
      .single();
    if (sourceError) throw new Error(`createSession (read source): ${sourceError.message}`);

    const { data: session, error: insertError } = await supabase
      .from("sessions")
      .insert({
        owner_id: ownerId,
        project_id: projectId,
        title,
        above_fold_cap: source.above_fold_cap,
      })
      .select("id")
      .single();
    if (insertError) throw new Error(`createSession (insert): ${insertError.message}`);

    await cloneSessionStructure(supabase, sourceSessionId, session.id);
    revalidatePath("/dashboard", "layout");
    redirect(`/pages/${session.id}`);
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("default_variation_names")
    .eq("id", projectId)
    .single();
  if (projectError) throw new Error(`createSession (read project): ${projectError.message}`);

  const { data: session, error: insertError } = await supabase
    .from("sessions")
    .insert({ owner_id: ownerId, project_id: projectId, title })
    .select("id")
    .single();
  if (insertError) throw new Error(`createSession (insert blank): ${insertError.message}`);

  const names = project?.default_variation_names ?? [];
  if (names.length) {
    const { error: variationsError } = await supabase.from("variations").insert(
      names.map((name, i) => ({ session_id: session.id, name, sort_order: i }))
    );
    if (variationsError) throw new Error(`createSession (variations): ${variationsError.message}`);
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/pages/${session.id}`);
}

// Same shape as createSession (blank or cloned from a template/other page),
// but nests the new page under parentPageId instead of adding it as a
// top-level page of the project.
export async function createSubPage(formData: FormData) {
  const ownerId = await requireUserId();
  const parentPageId = String(formData.get("parent_page_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const sourceSessionId = String(formData.get("source_session_id") ?? "");
  if (!parentPageId || !title) return;

  const supabase = await createClient();

  const { data: parent, error: parentError } = await supabase
    .from("sessions")
    .select("project_id, above_fold_cap")
    .eq("id", parentPageId)
    .single();
  if (parentError) throw new Error(`createSubPage (read parent): ${parentError.message}`);

  const { count } = await supabase
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .eq("parent_session_id", parentPageId);

  const { data: session, error: insertError } = await supabase
    .from("sessions")
    .insert({
      owner_id: ownerId,
      project_id: parent.project_id,
      parent_session_id: parentPageId,
      title,
      above_fold_cap: parent.above_fold_cap,
      sort_order: count ?? 0,
    })
    .select("id")
    .single();
  if (insertError) throw new Error(`createSubPage (insert): ${insertError.message}`);

  if (sourceSessionId) {
    await cloneSessionStructure(supabase, sourceSessionId, session.id);
  } else if (parent.project_id) {
    const { data: project } = await supabase
      .from("projects")
      .select("default_variation_names")
      .eq("id", parent.project_id)
      .single();
    const names = project?.default_variation_names ?? [];
    if (names.length) {
      const { error: variationsError } = await supabase.from("variations").insert(
        names.map((name, i) => ({ session_id: session.id, name, sort_order: i }))
      );
      if (variationsError) throw new Error(`createSubPage (variations): ${variationsError.message}`);
    }
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/pages/${session.id}`);
}

export async function saveAsTemplate(formData: FormData) {
  const ownerId = await requireUserId();
  const sourceSessionId = String(formData.get("source_session_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!sourceSessionId || !title) return;

  const supabase = await createClient();
  const { data: template, error } = await supabase
    .from("sessions")
    .insert({
      owner_id: ownerId,
      project_id: null,
      is_template: true,
      title,
    })
    .select("id")
    .single();
  if (error) throw new Error(`saveAsTemplate: ${error.message}`);

  await cloneSessionStructure(supabase, sourceSessionId, template.id);

  revalidatePath("/templates");
  redirect("/templates");
}
