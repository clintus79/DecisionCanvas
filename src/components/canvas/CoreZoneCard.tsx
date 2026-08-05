import type { CanvasDecision, CanvasZone } from "@/lib/canvas/types";
import type { ExampleContentBlock } from "@/lib/supabase/types";
import { ExampleContent, PLACEHOLDER_FILL } from "./ExampleContent";
import { TAG_BORDER_CLASS, TAG_TEXT_CLASS } from "@/lib/canvas/tag-colors";

// Zone 1's layout is fixed by design ("Fixed - Zone 1" - never reordered,
// never duplicated), and structurally unlike every other zone: a two-column
// gallery+purchase split, with the core micro-decisions (Buy Now, Shipping
// placement, Stock urgency) shown as read-only status pills inline in the
// wireframe - not just in the side panel. That's different enough from the
// generic single-column zone renderer that it gets its own component rather
// than bending ZoneCard/ExampleContent to fit one special case.
function replaceBlocksOfType(
  full: ExampleContentBlock[],
  type: ExampleContentBlock["type"],
  next: ExampleContentBlock[]
): ExampleContentBlock[] {
  let i = 0;
  return full.map((b) => (b.type === type ? next[i++] : b));
}

function DecisionPill({ decision }: { decision?: CanvasDecision }) {
  const opt = decision?.options.find((o) => o.value === decision.value);
  const colorToken = opt?.color_token;
  return (
    <span
      className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
        colorToken
          ? `${TAG_BORDER_CLASS[colorToken]} ${TAG_TEXT_CLASS[colorToken]}`
          : "border-line text-muted-text"
      }`}
    >
      {opt ? opt.label : "Undecided"}
    </span>
  );
}

export function CoreZoneCard({
  zone,
  coreDecisions,
  editMode,
  onTitleChange,
  onExampleContentChange,
  commentCount,
  onOpenComments,
}: {
  zone: CanvasZone;
  coreDecisions: CanvasDecision[];
  editMode?: boolean;
  onTitleChange?: (title: string) => void;
  onExampleContentChange?: (blocks: ExampleContentBlock[]) => void;
  commentCount?: number;
  onOpenComments?: () => void;
}) {
  const textBlocks = zone.exampleContent.filter(
    (b): b is Extract<ExampleContentBlock, { type: "text" }> => b.type === "text"
  );
  const badgeBlocks = zone.exampleContent.filter(
    (b): b is Extract<ExampleContentBlock, { type: "badge" }> => b.type === "badge"
  );
  const shipMetaBlocks = zone.exampleContent.filter(
    (b): b is Extract<ExampleContentBlock, { type: "ship-meta-row" }> =>
      b.type === "ship-meta-row"
  );

  const buynow = coreDecisions.find((d) => d.key === "buynow");
  const shipplace = coreDecisions.find((d) => d.key === "shipplace");
  const urgency = coreDecisions.find((d) => d.key === "urgency");

  function updateSlice(type: ExampleContentBlock["type"], next: ExampleContentBlock[]) {
    onExampleContentChange?.(replaceBlocksOfType(zone.exampleContent, type, next));
  }

  return (
    <div className="relative border-b-[1.5px] border-dashed border-line bg-panel p-8">
      <div className="absolute right-3.5 top-3.5 flex items-center gap-1.5 print:hidden">
        {onOpenComments ? (
          <button
            type="button"
            onClick={onOpenComments}
            title="Comments"
            aria-label="Comments"
            className="relative flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-muted-text hover:border-dupe hover:text-dupe"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
            {commentCount ? (
              <span className="absolute -right-1.5 -top-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-dupe text-[8px] font-bold text-white">
                {commentCount}
              </span>
            ) : null}
          </button>
        ) : null}
        <div className="rounded-full border border-line px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-muted-text">
          Fixed - Zone 1
        </div>
      </div>

      <div className="mb-2 text-xs uppercase tracking-wide text-muted-text">Zone 1</div>
      {editMode && onTitleChange ? (
        <input
          type="text"
          value={zone.title}
          onChange={(e) => onTitleChange(e.target.value)}
          className="mb-3 w-full max-w-md rounded border border-dashed border-dupe bg-white px-1 py-0.5 text-lg font-semibold outline-none focus:border-solid"
        />
      ) : (
        <div className="mb-3 text-lg font-semibold">{zone.title}</div>
      )}

      <div className="grid grid-cols-2 gap-5">
        <div className="grid grid-cols-[44px_1fr] items-start gap-2.5">
          <div className="flex flex-col gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`aspect-square ${PLACEHOLDER_FILL}`} />
            ))}
          </div>
          <div className={`aspect-square ${PLACEHOLDER_FILL}`} />
        </div>

        <div className="flex flex-col">
          <ExampleContent
            blocks={textBlocks}
            editMode={editMode}
            onChange={(next) => updateSlice("text", next)}
          />

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <ExampleContent
              blocks={badgeBlocks}
              editMode={editMode}
              onChange={(next) => updateSlice("badge", next)}
            />
            <DecisionPill decision={urgency} />
          </div>

          <div className="fake-cta mt-3 inline-block w-[150px] rounded-md bg-ink px-4 py-2 text-center text-[11px] tracking-wide text-white">
            Add to cart
          </div>

          <div className="mt-2 flex items-center gap-2">
            <div
              className={`inline-block w-[150px] rounded-md border-[1.5px] border-ink px-4 py-2 text-center text-[11px] tracking-wide text-ink ${
                buynow?.value === "cut" ? "line-through opacity-35" : ""
              }`}
            >
              Buy now
            </div>
            <DecisionPill decision={buynow} />
          </div>

          <div className="mt-3.5 border-t border-line-soft pt-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-text">
                Shipping &amp; returns placement
              </span>
              <DecisionPill decision={shipplace} />
            </div>
            <div className={shipplace?.value === "practical" ? "opacity-35" : ""}>
              <ExampleContent
                blocks={shipMetaBlocks}
                editMode={editMode}
                onChange={(next) => updateSlice("ship-meta-row", next)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
