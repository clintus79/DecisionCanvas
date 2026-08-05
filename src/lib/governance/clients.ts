import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// Routes a client rename through the governed rename_client_governed()
// database function (see supabase/migrations/20260805000000_*.sql) instead
// of a direct .update() - the mutation and its audit_events row are written
// in one transaction, atomically, server-side. Access control is unchanged:
// the function runs security invoker, so it's still subject to clients'
// existing owner-scoped RLS policy exactly as a direct update always was.
export async function renameClientGoverned(
  supabase: SupabaseClient<Database>,
  clientId: string,
  name: string
) {
  const { data, error } = await supabase.rpc("rename_client_governed", {
    p_client_id: clientId,
    p_name: name,
  });
  if (error) throw new Error(`renameClientGoverned: ${error.message}`);
  return data;
}

// Same atomicity/audit wrapper pattern as renameClientGoverned - see
// supabase/migrations/20260805020000_governed_archive_restore.sql. Archive
// cascades to the client's non-archived projects and pages (matching the
// pre-existing direct-.update() behaviour exactly); restore only clears the
// client's own archived_at, never cascading back down.
export async function archiveClientGoverned(
  supabase: SupabaseClient<Database>,
  clientId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("archive_client_governed", {
    p_client_id: clientId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`archiveClientGoverned: ${error.message}`);
  return data;
}

export async function restoreClientGoverned(
  supabase: SupabaseClient<Database>,
  clientId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("restore_client_governed", {
    p_client_id: clientId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`restoreClientGoverned: ${error.message}`);
  return data;
}
