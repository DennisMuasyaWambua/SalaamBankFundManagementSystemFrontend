import type { ReactNode } from "react";

export interface AllocationSegment {
  label: string;
  percent: number;
  color: string;
}

/** Conic-gradient donut, as used on the prototype dashboard. */
export function AllocationDonut({
  segments,
  centerLabel,
}: {
  segments: AllocationSegment[];
  /** A node, not a string: the dashboard renders it in the display currency. */
  centerLabel: ReactNode;
}) {
  const stops = segments
    .map((segment, index) => {
      const from = segments
        .slice(0, index)
        .reduce((total, previous) => total + previous.percent, 0);
      return `${segment.color} ${from}% ${from + segment.percent}%`;
    })
    .join(",");

  return (
    <div
      className="relative w-[155px] h-[155px] rounded-full shrink-0"
      style={{ background: `conic-gradient(${stops})` }}
      role="img"
      aria-label={segments.map((s) => `${s.label} ${s.percent}%`).join(", ")}
    >
      <div className="absolute inset-[35px] bg-white rounded-full flex items-center justify-center text-[15px] font-bold">
        {centerLabel}
      </div>
    </div>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="progress">
      <i style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
    </div>
  );
}

export function AllocationLegend({ segments }: { segments: AllocationSegment[] }) {
  return (
    <div className="flex-1 min-w-[220px]">
      {segments.map((segment) => (
        <div key={segment.label}>
          <div className="flex justify-between my-2 text-[11px]">
            <span>{segment.label}</span>
            <b>{segment.percent.toFixed(1)}%</b>
          </div>
          <ProgressBar value={segment.percent} />
        </div>
      ))}
    </div>
  );
}
