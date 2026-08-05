"use client";

import type { ZoneTagValue } from "@/lib/supabase/types";
import { TAG_BORDER_CLASS, TAG_TEXT_CLASS } from "@/lib/canvas/tag-colors";

export type SelectRowOption = {
  value: string;
  label: string;
  colorToken: ZoneTagValue;
  isCutEquivalent?: boolean;
};

function StaticReadout({
  current,
  colorClasses,
  className,
}: {
  current: SelectRowOption | null;
  colorClasses: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-md border px-2.5 py-1.5 text-xs ${colorClasses} ${
        current ? "" : "text-muted-text"
      } ${className ?? ""}`}
    >
      {current?.label ?? "Not yet decided"}
    </div>
  );
}

export function SelectRow({
  value,
  options,
  onChange,
  onReset,
  disabled,
  readOnly,
  ariaLabel,
}: {
  value: string | null;
  options: SelectRowOption[];
  onChange: (value: string) => void;
  onReset: () => void;
  disabled?: boolean;
  readOnly?: boolean;
  // Programmatic label for the placement/decision <select> — this row's
  // surrounding zone/decision title (e.g. "Trust signals" or "Reviews &
  // star rating"), since the control has no visible <label> of its own.
  ariaLabel: string;
}) {
  const current = options.find((o) => o.value === value) ?? null;
  const cutOption = options.find((o) => o.isCutEquivalent);
  const isCut = current?.isCutEquivalent === true;

  const colorClasses = current
    ? `${TAG_BORDER_CLASS[current.colorToken]} ${TAG_TEXT_CLASS[current.colorToken]}`
    : "border-line text-ink";

  if (readOnly) {
    return <StaticReadout current={current} colorClasses={colorClasses} />;
  }

  return (
    <>
      {/* Printed export shows the plain decided value, not live controls. */}
      <StaticReadout current={current} colorClasses={colorClasses} className="hidden print:block" />

      <div className="flex items-center gap-1.5 print:hidden">
        <select
          value={value ?? ""}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.value)}
          className={`flex-1 rounded-md border bg-white px-2.5 py-1.5 text-xs outline-none disabled:cursor-not-allowed disabled:opacity-30 ${colorClasses} ${isCut ? "opacity-45" : ""}`}
        >
          <option value="" disabled>
            Choose...
          </option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {cutOption ? (
          <button
            type="button"
            title="Cut"
            aria-label="Cut"
            disabled={disabled}
            onClick={() => onChange(isCut ? "" : cutOption.value)}
            className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border text-muted-text hover:border-cut hover:text-cut disabled:cursor-not-allowed disabled:opacity-30 ${
              isCut ? "border-cut bg-cut-bg text-cut" : "border-line"
            }`}
          >
            <ScissorsIcon />
          </button>
        ) : null}

        <button
          type="button"
          title="Reset to default"
          aria-label="Reset to default"
          disabled={disabled}
          onClick={onReset}
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-line text-muted-text hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ResetIcon />
        </button>
      </div>
    </>
  );
}

function ScissorsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="20" y1="4" x2="8.12" y2="15.88" />
      <line x1="14.47" y1="14.48" x2="20" y2="20" />
      <line x1="8.12" y1="8.12" x2="12" y2="12" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <polyline points="1 4 1 10 7 10" />
      <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
    </svg>
  );
}
