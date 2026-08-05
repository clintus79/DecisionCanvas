import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// See src/lib/governance/clients.ts's archiveClientGoverned for the
// pattern this mirrors. Archive cascades one level to the page's immediate
// non-archived sub-pages (matching the pre-existing direct-.update()
// behaviour exactly - not a recursive descendant walk); restore only
// clears the page's own archived_at.
export async function archivePageGoverned(
  supabase: SupabaseClient<Database>,
  pageId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("archive_page_governed", {
    p_page_id: pageId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`archivePageGoverned: ${error.message}`);
  return data;
}

export async function restorePageGoverned(
  supabase: SupabaseClient<Database>,
  pageId: string,
  correlationId?: string | null
) {
  const { data, error } = await supabase.rpc("restore_page_governed", {
    p_page_id: pageId,
    p_correlation_id: correlationId ?? null,
  });
  if (error) throw new Error(`restorePageGoverned: ${error.message}`);
  return data;
}
