import type { CanvasVariation } from "@/lib/canvas/types";

export function VariationTabs({
  variations,
  activeId,
  onChange,
}: {
  variations: CanvasVariation[];
  activeId: string | null;
  onChange: (id: string) => void;
}) {
  if (variations.length === 0) return null;

  return (
    <div className="flex gap-1.5">
      {variations.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => onChange(v.id)}
          className={`rounded-full border px-3.5 py-1 text-[11px] font-semibold ${
            v.id === activeId
              ? "border-ink bg-ink text-white"
              : "border-line text-muted-text hover:border-ink hover:text-ink"
          }`}
        >
          {v.name}
        </button>
      ))}
    </div>
  );
}
