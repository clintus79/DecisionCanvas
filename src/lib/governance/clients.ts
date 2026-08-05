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
