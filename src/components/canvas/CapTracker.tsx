export function CapTracker({
  count,
  cap,
  onCapChange,
}: {
  count: number;
  cap: number;
  onCapChange?: (cap: number) => void;
}) {
  const over = count > cap;
  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg border-[1.5px] px-3.5 py-2 text-xs font-semibold ${
        over ? "border-cut bg-cut-bg" : "border-line bg-white"
      }`}
    >
      <span>Above the fold</span>
      <span className={`flex items-center gap-1 ${over ? "font-bold text-cut" : "text-muted-text"}`}>
        {count} /
        {onCapChange ? (
          <input
            type="number"
            min={0}
            value={cap}
            title="Above-the-fold cap for this session"
            aria-label="Above-the-fold cap for this session"
            onChange={(e) => {
              const next = Number(e.target.value);
              if (Number.isFinite(next) && next >= 0) onCapChange(next);
            }}
            className="w-10 rounded border border-line bg-white px-1 py-0.5 text-center text-xs outline-none focus:border-ink print:hidden"
          />
        ) : (
          <span>{cap}</span>
        )}
        <span className="hidden print:inline">{cap}</span>
      </span>
      {over ? (
        <span
          className="font-bold text-cut"
          title="Too many zones above the fold. Force the room to pick."
        >
          ⚠ Over cap
        </span>
      ) : null}
    </div>
  );
}
