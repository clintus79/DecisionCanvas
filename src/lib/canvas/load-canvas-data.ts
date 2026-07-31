import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { CanvasDecision, CanvasSession, CanvasVariation, CanvasZone } from "@/lib/canvas/types";

export async function loadCanvasData(
  supabase: SupabaseClient<Database>,
  sessionId: string
): Promise<{
  session: CanvasSession | null;
  zones: CanvasZone[];
  decisions: CanvasDecision[];
  variations: CanvasVariation[];
}> {
  const [
    { data: sessionRow, error: sessionError },
    { data: zonesRaw, error: zonesError },
    { data: decisionsRaw, error: decisionsError },
    { data: variationsRaw, error: variationsError },
  ] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, title, above_fold_cap, sharing_enabled, share_token")
      .eq("id", sessionId)
      .maybeSingle(),
    supabase
      .from("zones")
      .select(
        "id, key, title, description, zone_type, sort_order, template_sort_order, is_core, allowed_tags, example_content, zone_tags(tag), zone_variation_scope(variation_id)"
      )
      .eq("session_id", sessionId)
      .order("sort_order"),
    supabase
      .from("decisions")
      .select("id, key, label, parent_zone_key, options, value, sort_order")
      .eq("session_id", sessionId)
      .order("sort_order"),
    supabase
      .from("variations")
      .select("id, name, sort_order")
      .eq("session_id", sessionId)
      .order("sort_order"),
  ]);

  if (sessionError) throw new Error(`session: ${sessionError.message}`);
  if (zonesError) throw new Error(`session zones: ${zonesError.message}`);
  if (decisionsError) throw new Error(`session decisions: ${decisionsError.message}`);
  if (variationsError) throw new Error(`session variations: ${variationsError.message}`);

  const zones: CanvasZone[] = (zonesRaw ?? []).map((z) => ({
    id: z.id,
    key: z.key,
    title: z.title,
    description: z.description,
    zoneType: z.zone_type,
    sortOrder: z.sort_order,
    templateSortOrder: z.template_sort_order,
    isCore: z.is_core,
    allowedTags: z.allowed_tags,
    exampleContent: z.example_content,
    tag: z.zone_tags?.tag ?? null,
    variationIds: (z.zone_variation_scope ?? []).map((s) => s.variation_id),
  }));

  const decisions: CanvasDecision[] = (decisionsRaw ?? []).map((d) => ({
    id: d.id,
    key: d.key,
    label: d.label,
    parentZoneKey: d.parent_zone_key,
    options: d.options,
    value: d.value,
    sortOrder: d.sort_order,
  }));

  const variations: CanvasVariation[] = (variationsRaw ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    sortOrder: v.sort_order,
  }));

  return {
    session: sessionRow
      ? {
          id: sessionRow.id,
          title: sessionRow.title,
          aboveFoldCap: sessionRow.above_fold_cap,
          sharingEnabled: sessionRow.sharing_enabled,
          shareToken: sessionRow.share_token,
        }
      : null,
    zones,
    decisions,
    variations,
  };
}
