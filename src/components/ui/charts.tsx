import type { ReactNode } from "react";

export interface AllocationSegment {
  label: string;
  /** Share of the whole the donut represents, 0–100. */
  percent: number;
  color: string;
}

/** The unfilled part of a donut whose segments do not reach 100%. */
const TRACK_COLOR = "#edf1f3";
/** The card surface, shown through the hairline between two segments. */
const SURFACE_COLOR = "#ffffff";

/**
 * Conic-gradient donut — or, with `hole` at 0, a pie.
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
  hole = 0.226,
  gapPx = 0,
}: {
  segments: AllocationSegment[];
  /** A node, not a string: the dashboard renders it in the display currency. */
  centerLabel?: ReactNode;
  /** Diameter in px; the hole and the centre label's type scale with it. */
  size?: number;
  /** Hole diameter as a fraction of `size`; 0 draws a full pie. */
  hole?: number;
  /**
   * Hairline of surface colour closing each segment, so two neighbouring hues
   * read as two slices rather than one band. Given in px at the rim.
   */
  gapPx?: number;
}) {
  // The gap is an arc, so a px width at the rim is that fraction of the
  // circumference: 100 × gap / πd.
  const gapPercent =
    gapPx > 0 && segments.length > 1 ? (gapPx * 100) / (Math.PI * size) : 0;

  const stops: string[] = [];
  let from = 0;
  for (const segment of segments) {
    const to = Math.min(from + Math.max(segment.percent, 0), 100);
    if (to > from) {
      // The gap is taken out of the segment's own trailing edge rather than
      // added to it, so the slices still account for exactly the whole.
      const edge = Math.max(to - gapPercent, from);
      stops.push(`${segment.color} ${from}% ${edge}%`);
      if (edge < to) stops.push(`${SURFACE_COLOR} ${edge}% ${to}%`);
    }
    from = to;
  }
  if (from < 100) stops.push(`${TRACK_COLOR} ${from}% 100%`);

  const holePx = Math.round(size * hole);
  const fontSize = Math.max(10, Math.round(size * 0.097));

  return (
    <div
      className="relative rounded-full shrink-0"
      style={{ width: size, height: size, background: `conic-gradient(${stops.join(",")})` }}
      role="img"
      aria-label={segments.map((s) => `${s.label} ${s.percent.toFixed(1)}%`).join(", ")}
    >
      {holePx > 0 ? (
        <div
          className="absolute bg-white rounded-full flex items-center justify-center font-bold text-center px-1"
          style={{ inset: holePx, fontSize }}
        >
          {centerLabel}
        </div>
      ) : null}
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
