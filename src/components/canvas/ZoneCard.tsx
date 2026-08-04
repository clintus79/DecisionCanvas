import type { DragEvent } from "react";
import type { CanvasZone } from "@/lib/canvas/types";
import type { ExampleContentBlock } from "@/lib/supabase/types";
import { ExampleContent } from "./ExampleContent";
import { tagPillClasses, TAG_LABELS } from "@/lib/canvas/tag-colors";
import { TAG_BG_CLASS } from "@/lib/canvas/tag-colors";

export function ZoneCard({
  zone,
  displayNumber,
  draggable,
  isDragging,
  onDragStart,
  onDragOver,
  onDragEnd,
  editMode,
  onTitleChange,
  onDescriptionChange,
  onExampleContentChange,
  hiddenOnScreen,
  commentCount,
  onOpenComments,
}: {
  zone: CanvasZone;
  displayNumber: number | null;
  draggable?: boolean;
  isDragging?: boolean;
  onDragStart?: (e: DragEvent) => void;
  onDragOver?: (e: DragEvent) => void;
  onDragEnd?: (e: DragEvent) => void;
  editMode?: boolean;
  onTitleChange?: (title: string) => void;
  onDescriptionChange?: (description: string) => void;
  onExampleContentChange?: (blocks: ExampleContentBlock[]) => void;
  /** True when this zone is only being rendered for the print export
   * because it's scoped to a variation other than the one active on
   * screen — shows a note in the PDF, invisible in the live app. */
  hiddenOnScreen?: boolean;
  commentCount?: number;
  onOpenComments?: () => void;
}) {
  const bgClass = zone.tag ? TAG_BG_CLASS[zone.tag] : "bg-panel";

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      className={`relative border-b-[1.5px] border-dashed border-line p-8 last:border-b-0 ${bgClass} ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${draggable ? "pl-16" : ""} ${isDragging ? "opacity-40" : ""}`}
    >
      {hiddenOnScreen ? (
        <div className="mb-3 hidden rounded border border-cut px-2 py-1 text-[11px] font-bold text-cut print:block">
          Not shown on screen - included here as it applies to a different
          variation only.
        </div>
      ) : null}

      {draggable ? (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="absolute left-4 top-4 h-4.5 w-4.5 text-line print:hidden"
        >
          <circle cx="8" cy="5" r="1.6" />
          <circle cx="16" cy="5" r="1.6" />
          <circle cx="8" cy="12" r="1.6" />
          <circle cx="16" cy="12" r="1.6" />
          <circle cx="8" cy="19" r="1.6" />
          <circle cx="16" cy="19" r="1.6" />
        </svg>
      ) : null}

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
        <div
          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${tagPillClasses(
            zone.isCore ? null : zone.tag
          )}`}
        >
          {zone.isCore ? "Fixed - Zone 1" : zone.tag ? TAG_LABELS[zone.tag] : "Untagged"}
        </div>
      </div>

      <div className="mb-2 text-xs uppercase tracking-wide text-muted-text">
        {zone.isCore ? "Zone 1" : `Zone ${displayNumber}`}
      </div>

      {editMode && onTitleChange ? (
        <input
          type="text"
          value={zone.title}
          onChange={(e) => onTitleChange(e.target.value)}
          className="mb-1 w-full max-w-md rounded border border-dashed border-dupe bg-white px-1 py-0.5 text-lg font-semibold outline-none focus:border-solid"
        />
      ) : (
        <div className="mb-1 text-lg font-semibold">{zone.title}</div>
      )}

      {editMode && onDescriptionChange ? (
        <textarea
          value={zone.description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          rows={2}
          className="mb-3 w-full max-w-xl rounded border border-dashed border-dupe bg-white px-1 py-0.5 text-sm leading-relaxed outline-none focus:border-solid"
        />
      ) : zone.description ? (
        <div className="mb-3 max-w-xl text-sm leading-relaxed text-[#5d5a88]">
          {zone.description}
        </div>
      ) : null}

      <ExampleContent
        blocks={zone.exampleContent}
        editMode={editMode}
        onChange={onExampleContentChange}
      />
    </div>
  );
}
