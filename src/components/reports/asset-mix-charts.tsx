"use client";

// A cycling palette for asset classes. Gold and teal match the app's
// existing accents (see mini-donut.tsx); the rest are picked to sit
// comfortably alongside them. Grey is last by convention, for "Uninvested
// cash" on a partial allocation.
export const ASSET_MIX_PALETTE = [
  "#B8862F", // gold
  "#1F3B36", // deep teal
  "#6B7FD7", // soft blue
  "#C2542F", // rust
  "#5FA8A0", // seafoam
  "#8A6FBF", // violet
  "#A3A3A3", // grey
];

interface Slice {
  label: string;
  value: number;
  color: string;
}

const TRACK = "#E4E1D8";

interface AssetMixPieProps {
  slices: Slice[];
  size?: number;
}

/**
 * A multi-slice donut built the same way as MiniDonut — stacked circles with
 * stroke-dasharray — generalised from two slices to any number.
 */
export function AssetMixPie({ slices, size = 140 }: AssetMixPieProps) {
  const radius = size / 2 - 10;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  if (total <= 0) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="No allocation data yet">
        <circle cx={center} cy={center} r={radius} fill="none" stroke={TRACK} strokeWidth={16} strokeDasharray="3 6" />
      </svg>
    );
  }

  let cumulative = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Asset class mix">
      {slices.map((slice) => {
        const length = (slice.value / total) * circumference;
        const offset = -((cumulative / total) * circumference);
        cumulative += slice.value;
        return (
          <circle
            key={slice.label}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth={16}
            strokeDasharray={`${length} ${circumference - length}`}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${center} ${center})`}
          />
        );
      })}
    </svg>
  );
}

interface AssetMixBarProps {
  slices: Slice[];
}

/** A simple horizontal bar per asset class, scaled to the largest value. */
export function AssetMixBar({ slices }: AssetMixBarProps) {
  const max = Math.max(...slices.map((slice) => slice.value), 1);
  return (
    <div className="flex flex-col justify-center gap-2.5">
      {slices.map((slice) => (
        <div key={slice.label} className="flex items-center gap-2 text-[12px]">
          {/* The label takes the width its name needs: an asset class clipped
              to an ellipsis is not something a filed report may do. */}
          <span className="min-w-28 shrink-0">{slice.label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-bg">
            <div
              className="h-full rounded-full"
              style={{ width: `${(slice.value / max) * 100}%`, backgroundColor: slice.color }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}