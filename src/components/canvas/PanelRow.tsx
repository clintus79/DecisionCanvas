import type { ReactNode } from "react";

export function PanelRow({
  title,
  number,
  sub,
  children,
}: {
  title: ReactNode;
  number?: string | null;
  sub?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`py-2.5 ${sub ? "ml-0.5 border-l-2 border-line-soft pl-5" : ""}`}
    >
      <div className="mb-1 text-xs font-semibold text-ink">
        {number ? <span>{number}. </span> : null}
        {title}
      </div>
      {children}
    </div>
  );
}
