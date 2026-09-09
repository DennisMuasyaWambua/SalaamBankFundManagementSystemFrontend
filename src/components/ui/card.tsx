import type { ReactNode } from "react";

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between mb-3.5">
          {title ? <h3 className="card-title !mb-0">{title}</h3> : <span />}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "neutral" | "positive" | "negative";
}) {
  const valueTone =
    tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : "";
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className={`value ${valueTone}`}>{value}</div>
      {hint ? <div className="muted">{hint}</div> : null}
    </div>
  );
}

export function Grid({
  cols,
  children,
  className = "",
}: {
  cols: 2 | 3 | 4 | 6;
  children: ReactNode;
  className?: string;
}) {
  const template = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-2 lg:grid-cols-3",
    4: "sm:grid-cols-2 lg:grid-cols-4",
    6: "sm:grid-cols-3 xl:grid-cols-6",
  }[cols];
  return <div className={`grid gap-3.5 grid-cols-1 ${template} ${className}`}>{children}</div>;
}

/** The prototype's 1.35fr / 1fr split used on the dashboard. */
export function SplitGrid({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`grid gap-3.5 grid-cols-1 lg:grid-cols-[1.35fr_1fr] ${className}`}>
      {children}
    </div>
  );
}
