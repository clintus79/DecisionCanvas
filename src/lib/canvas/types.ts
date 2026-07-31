import type {
  DecisionOption,
  ExampleContentBlock,
  ZoneTagValue,
} from "@/lib/supabase/types";

export type CanvasZone = {
  id: string;
  key: string;
  title: string;
  description: string;
  zoneType: "builtin" | "custom";
  sortOrder: number;
  templateSortOrder: number;
  isCore: boolean;
  allowedTags: ZoneTagValue[];
  exampleContent: ExampleContentBlock[];
  tag: ZoneTagValue | null;
  variationIds: string[]; // empty = visible in all variations
};

export type CanvasDecision = {
  id: string;
  key: string;
  label: string;
  parentZoneKey: string | null;
  options: DecisionOption[];
  value: string | null;
  sortOrder: number;
};

export type CanvasVariation = {
  id: string;
  name: string;
  sortOrder: number;
};

export type CanvasSession = {
  id: string;
  title: string;
  aboveFoldCap: number;
  sharingEnabled: boolean;
  shareToken: string;
};
