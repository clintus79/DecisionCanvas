import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

/**
 * Clones a session's structure (variations, zones, decisions) into another
 * already-created session. Does NOT copy zone_tags or decisions.value —
 * "duplicate" and "save as template" both mean "reuse the framework", not
 * "reuse this workshop's answers" (mirrors reset-session semantics, which
 * restores structure without values). zones.key is preserved verbatim so
 * decisions.parent_zone_key (a key string, not a row id) keeps working
 * unmodified in the destination session.
 */
export async function cloneSessionStructure(
  supabase: SupabaseClient<Database>,
  sourceSessionId: string,
  destSessionId: string
) {
  const [{ data: variations }, { data: zones }, { data: decisions }] =
    await Promise.all([
      supabase
        .from("variations")
        .select("id, name, sort_order")
        .eq("session_id", sourceSessionId)
        .order("sort_order"),
      supabase
        .from("zones")
        .select(
          "id, key, title, description, zone_type, sort_order, is_core, allowed_tags, example_content, zone_variation_scope(variation_id)"
        )
        .eq("session_id", sourceSessionId)
        .order("sort_order"),
      supabase
        .from("decisions")
        .select("key, label, parent_zone_key, options, sort_order")
        .eq("session_id", sourceSessionId)
        .order("sort_order"),
    ]);

  const variationIdMap = new Map<string, string>();
  for (const v of variations ?? []) {
    const { data: inserted } = await supabase
      .from("variations")
      .insert({ session_id: destSessionId, name: v.name, sort_order: v.sort_order })
      .select("id")
      .single();
    if (inserted) variationIdMap.set(v.id, inserted.id);
  }

  const zoneIdMap = new Map<string, string>();
  for (const z of zones ?? []) {
    const { data: inserted } = await supabase
      .from("zones")
      .insert({
        session_id: destSessionId,
        key: z.key,
        title: z.title,
        description: z.description,
        zone_type: z.zone_type,
        sort_order: z.sort_order,
        template_sort_order: z.sort_order,
        is_core: z.is_core,
        allowed_tags: z.allowed_tags,
        example_content: z.example_content,
      })
      .select("id")
      .single();
    if (inserted) zoneIdMap.set(z.id, inserted.id);
  }

  const scopeRows = (zones ?? []).flatMap((z) =>
    (z.zone_variation_scope ?? [])
      .map((scope) => {
        const newZoneId = zoneIdMap.get(z.id);
        const newVariationId = variationIdMap.get(scope.variation_id);
        if (!newZoneId || !newVariationId) return null;
        return { zone_id: newZoneId, variation_id: newVariationId };
      })
      .filter((row): row is { zone_id: string; variation_id: string } => row !== null)
  );
  if (scopeRows.length) {
    await supabase.from("zone_variation_scope").insert(scopeRows);
  }

  if (decisions?.length) {
    await supabase.from("decisions").insert(
      decisions.map((d) => ({
        session_id: destSessionId,
        key: d.key,
        label: d.label,
        parent_zone_key: d.parent_zone_key,
        options: d.options,
        sort_order: d.sort_order,
      }))
    );
  }
}
