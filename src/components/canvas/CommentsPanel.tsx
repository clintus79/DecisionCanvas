"use client";

import { useEffect, useRef } from "react";
import type { CanvasZone } from "@/lib/canvas/types";

export type ZoneComment = {
  id: string;
  zoneId: string;
  authorName: string;
  body: string;
  resolved: boolean;
  createdAt: string;
};

export function CommentsPanel({
  zones,
  zoneNumberMap,
  comments,
  drafts,
  onDraftChange,
  onPost,
  onToggleResolved,
  onDelete,
  scrollToZoneKey,
}: {
  zones: CanvasZone[];
  zoneNumberMap: Map<string, number | null>;
  comments: ZoneComment[];
  drafts: Record<string, string>;
  onDraftChange: (zoneId: string, value: string) => void;
  onPost: (zoneId: string) => void;
  onToggleResolved: (comment: ZoneComment) => void;
  onDelete: (commentId: string) => void;
  scrollToZoneKey: string | null;
}) {
  const threadRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (scrollToZoneKey) {
      threadRefs.current[scrollToZoneKey]?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [scrollToZoneKey]);

  const orderedZones = [...zones].sort((a, b) => {
    if (a.isCore) return -1;
    if (b.isCore) return 1;
    return a.sortOrder - b.sortOrder;
  });

  return (
    <div className="flex flex-col gap-4 p-4">
      {orderedZones.map((zone) => {
        const zoneComments = comments.filter((c) => c.zoneId === zone.id);
        const num = zoneNumberMap.get(zone.key);
        return (
          <div
            key={zone.id}
            ref={(el) => {
              threadRefs.current[zone.key] = el;
            }}
            className="rounded-lg border border-line-soft p-3"
          >
            <div className="mb-2 text-xs font-semibold text-ink">
              {zone.isCore ? "Zone 1" : num ? `Zone ${num}` : ""} · {zone.title}
            </div>

            {zoneComments.length === 0 ? (
              <p className="mb-2 text-xs text-muted-text">No comments yet.</p>
            ) : (
              <ul className="mb-2 flex flex-col gap-2">
                {zoneComments.map((c) => (
                  <li
                    key={c.id}
                    className={`rounded-md bg-paper p-2 text-xs ${c.resolved ? "opacity-50" : ""}`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-semibold text-ink">{c.authorName}</span>
                      <span className="text-[10px] text-muted-text">
                        {new Date(c.createdAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="mb-1.5 whitespace-pre-wrap text-[#5d5a88]">{c.body}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleResolved(c)}
                        className="text-[10px] font-semibold text-dupe hover:underline"
                      >
                        {c.resolved ? "Unresolve" : "Resolve"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(c.id)}
                        className="text-[10px] font-semibold text-cut hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex gap-1.5">
              <input
                type="text"
                value={drafts[zone.id] ?? ""}
                onChange={(e) => onDraftChange(zone.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onPost(zone.id);
                }}
                placeholder="Add a comment..."
                className="flex-1 rounded-md border border-line px-2 py-1.5 text-xs outline-none focus:border-ink"
              />
              <button
                type="button"
                onClick={() => onPost(zone.id)}
                className="rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-white"
              >
                Post
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
