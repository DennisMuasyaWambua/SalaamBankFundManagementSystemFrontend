import type { ReactNode } from "react";

export interface AllocationSegment {
  label: string;
  /** Share of the whole the donut represents, 0–100. */
  percent: number;
  color: string;
}

/** The unfilled part of a donut whose segments do not reach 100%. */
const TRACK_COLOR = "#edf1f3";

/**
 * Conic-gradient donut, as used on the prototype dashboard.
 *
 * Segments are laid end to end from 12 o'clock. Whatever they leave short of
 * 100% is drawn in the track colour rather than stretched to fit, so a book
 * whose orders do not account for every shilling shows the gap; anything past
 * 100% is clipped, since a ring cannot hold more than a whole.
 */
export function AllocationDonut({
  segments,
  centerLabel,
  size = 155,
}: {
  segments: AllocationSegment[];
  /** A node, not a string: the dashboard renders it in the display currency. */
  centerLabel: ReactNode;
  /** Diameter in px; the hole and the centre label's type scale with it. */
  size?: number;
}) {
  const stops: string[] = [];
  let from = 0;
  for (const segment of segments) {
    const to = Math.min(from + Math.max(segment.percent, 0), 100);
    if (to > from) stops.push(`${segment.color} ${from}% ${to}%`);
    from = to;
  }
  if (from < 100) stops.push(`${TRACK_COLOR} ${from}% 100%`);

  const hole = Math.round(size * 0.226);
  const fontSize = Math.max(10, Math.round(size * 0.097));

  return (
    <div
      className="relative rounded-full shrink-0"
      style={{ width: size, height: size, background: `conic-gradient(${stops.join(",")})` }}
      role="img"
      aria-label={segments.map((s) => `${s.label} ${s.percent.toFixed(1)}%`).join(", ")}
    >
      <div
        className="absolute bg-white rounded-full flex items-center justify-center font-bold text-center px-1"
        style={{ inset: hole, fontSize }}
      >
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
