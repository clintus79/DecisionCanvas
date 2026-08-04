"use client";

import { useState } from "react";
import { enterClientWorkspace } from "@/app/(workspace)/client-scope-actions";

export type ClientCardData = {
  id: string;
  name: string;
  logoUrl: string | null;
  projectCount: number;
  pageCount: number;
  createdAt: string;
};

type SortMode = "recent" | "name";

export function ClientGrid({ clients }: { clients: ClientCardData[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("recent");

  const filtered = clients
    .filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-text">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='eg. "Smeg"'
            className="w-full rounded-md border border-line py-2 pl-9 pr-3 text-sm text-ink outline-none focus:border-ink"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortMode)}
          aria-label="Sort clients"
          className="rounded-md border border-line px-2.5 py-2 text-sm text-ink outline-none focus:border-ink"
        >
          <option value="recent">Most recent</option>
          <option value="name">Name (A–Z)</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-muted-text">No clients match &quot;{query}&quot;.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {filtered.map((client) => (
            <button
              key={client.id}
              type="button"
              onClick={() => enterClientWorkspace(client.id)}
              className="flex flex-col gap-4 rounded-xl border-[1.5px] border-ink bg-panel p-5 text-left hover:border-dupe"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-line-soft text-sm font-bold text-ink">
                  {client.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={client.logoUrl} alt={client.name} className="h-9 w-9 object-cover" />
                  ) : (
                    client.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="truncate text-base font-bold text-ink">{client.name}</span>
              </div>
              <div className="flex gap-3">
                <div className="flex-1 rounded-lg bg-paper p-3 text-center">
                  <p className="text-lg font-bold text-dupe">{client.projectCount}</p>
                  <p className="text-[10px] text-muted-text">
                    {client.projectCount === 1 ? "Project" : "Projects"}
                  </p>
                </div>
                <div className="flex-1 rounded-lg bg-paper p-3 text-center">
                  <p className="text-lg font-bold text-dupe">{client.pageCount}</p>
                  <p className="text-[10px] text-muted-text">
                    {client.pageCount === 1 ? "Page" : "Pages"}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
