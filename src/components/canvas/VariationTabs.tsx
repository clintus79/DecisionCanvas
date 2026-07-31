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
    <div className="flex gap-2">
      {variations.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => onChange(v.id)}
          className={`rounded-full border-[1.5px] px-6 py-2 text-xs font-bold ${
            v.id === activeId
              ? "border-ink bg-ink text-white"
              : "border-line text-[#6b6a82] hover:border-ink hover:text-ink"
          }`}
        >
          {v.name}
        </button>
      ))}
    </div>
  );
}
