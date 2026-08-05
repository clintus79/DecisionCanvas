import type { ZoneTagValue } from "@/lib/supabase/types";

// Mirrors the prototype's --above/--above-bg/--lower/--lower-bg/--dupe/
// --dupe-bg/--cut/--cut-bg convention (see src/app/globals.css).
export const TAG_LABELS: Record<ZoneTagValue, string> = {
  above: "Above the fold",
  lower: "Lower priority",
  dupe: "Guided selling handles this",
  cut: "Cut",
};

export const TAG_TEXT_CLASS: Record<ZoneTagValue, string> = {
  above: "text-above",
  lower: "text-lower",
  dupe: "text-dupe",
  cut: "text-cut",
};

export const TAG_BORDER_CLASS: Record<ZoneTagValue, string> = {
  above: "border-above",
  lower: "border-lower",
  dupe: "border-dupe",
  cut: "border-cut",
};

export const TAG_BG_CLASS: Record<ZoneTagValue, string> = {
  above: "bg-above-bg",
  lower: "bg-lower-bg",
  dupe: "bg-dupe-bg",
  cut: "bg-cut-bg",
};

export function tagPillClasses(tag: ZoneTagValue | null) {
  if (!tag) return "border-line text-muted-text bg-white";
  return `${TAG_BORDER_CLASS[tag]} ${TAG_TEXT_CLASS[tag]} ${TAG_BG_CLASS[tag]}`;
}
