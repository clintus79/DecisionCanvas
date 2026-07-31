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

export async function createProject(formData: FormData) {
  const ownerId = await requireUserId();
  const clientName = String(formData.get("client_name") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  if (!clientName || !title) return;

  const supabase = await createClient();
  const { error } = await supabase
    .from("projects")
    .insert({ owner_id: ownerId, client_name: clientName, title });
  if (error) throw new Error(`createProject: ${error.message}`);

  revalidatePath("/dashboard");
}

// Cascades at the DB level (sessions/zones/decisions/variations all cascade
// from projects via FK ON DELETE CASCADE) - RLS's "owner full access" policy
// already scopes this to the caller's own projects.
export async function deleteProject(projectId: string) {
  await requireUserId();
  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", projectId);
  if (error) throw new Error(`deleteProject: ${error.message}`);
  revalidatePath("/dashboard");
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
    redirect(`/sessions/${session.id}`);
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

  redirect(`/sessions/${session.id}`);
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
