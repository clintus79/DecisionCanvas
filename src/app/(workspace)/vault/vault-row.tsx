"use client";

export function VaultRow({
  title,
  meta,
  onRestore,
  onDelete,
}: {
  title: string;
  meta: string;
  onRestore: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-line bg-white px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm text-ink">{title}</p>
        <p className="truncate text-[10px] text-muted-text">{meta}</p>
      </div>
      <div className="flex flex-shrink-0 gap-2">
        <button
          type="button"
          onClick={() => onRestore()}
          className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-ink hover:border-dupe hover:text-dupe"
        >
          Restore
        </button>
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`Permanently delete "${title}"? This cannot be undone.`)) {
              onDelete();
            }
          }}
          className="rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-cut hover:border-cut hover:bg-cut-bg"
        >
          Delete
        </button>
      </div>
    </li>
  );
}
