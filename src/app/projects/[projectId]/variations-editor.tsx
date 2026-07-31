"use client";

import { useState } from "react";
import { updateProjectVariations } from "./actions";

export function VariationsEditor({
  projectId,
  initialNames,
}: {
  projectId: string;
  initialNames: string[];
}) {
  const [names, setNames] = useState<string[]>(
    initialNames.length ? initialNames : [""]
  );

  return (
    <form action={updateProjectVariations} className="flex flex-col gap-3">
      <input type="hidden" name="project_id" value={projectId} />

      <div className="flex flex-col gap-2">
        {names.map((name, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="text"
              name="variation_name"
              value={name}
              placeholder="e.g. SDA"
              onChange={(e) => {
                const next = [...names];
                next[i] = e.target.value;
                setNames(next);
              }}
              className="flex-1 rounded-md border border-line px-2.5 py-1.5 text-sm text-ink outline-none focus:border-ink"
            />
            <button
              type="button"
              onClick={() => setNames(names.filter((_, idx) => idx !== i))}
              className="rounded-md border border-line px-2 py-1.5 text-xs text-[#6b6a82] hover:border-cut hover:text-cut"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setNames([...names, ""])}
          className="rounded-md border-[1.5px] border-dashed border-line px-3 py-1.5 text-xs font-semibold text-[#6b6a82] hover:border-dupe hover:text-dupe"
        >
          + Add variation
        </button>
        <button
          type="submit"
          className="rounded-md bg-ink px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-white"
        >
          Save
        </button>
      </div>
      <p className="text-xs text-[#9694b0]">
        These prefill new sessions created under this project — each session
        keeps its own editable copy afterwards (a zone can still be scoped to
        one or more of these once a session&apos;s canvas is built out).
      </p>
    </form>
  );
}
