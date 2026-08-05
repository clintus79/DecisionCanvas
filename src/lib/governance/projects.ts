import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// See src/lib/governance/clients.ts's archiveClientGoverned for the
// pattern this mirrors. Archive cascades to the project's non-archived
// pages (matching the pre-existing direct-.update() behaviour exactly);
// restore only clears the project's own archived_at.
export async function archiveProjectGoverned(
  supabase: SupabaseClient<Database>,
  projectId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("archive_project_governed", {
    p_project_id: projectId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`archiveProjectGoverned: ${error.message}`);
  return data;
}

export async function restoreProjectGoverned(
  supabase: SupabaseClient<Database>,
  projectId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("restore_project_governed", {
    p_project_id: projectId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`restoreProjectGoverned: ${error.message}`);
  return data;
}
