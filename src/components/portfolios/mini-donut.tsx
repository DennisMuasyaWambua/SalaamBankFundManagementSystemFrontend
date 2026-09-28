"use client";

interface MiniDonutProps {
  /** Fixed deposits as a share of the split, 0–100. Pass null when the
   * portfolio has no recorded allocation yet, and the ring renders as an
   * empty dashed track instead of guessing a number. */
  fixedDepositPct: number | null;
  size?: number;
}

const TRACK = "#E4E1D8";
const FIXED = "#B8862F"; // gold — matches the app's existing accent
const OTHER = "#1F3B36"; // deep teal — matches the nav ground colour

export function MiniDonut({ fixedDepositPct, size = 56 }: MiniDonutProps) {
  const radius = size / 2 - 4;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  if (fixedDepositPct === null) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="No allocation data yet"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={TRACK}
          strokeWidth={7}
          strokeDasharray="3 5"
        />
      </svg>
    );
  }

  const fixedLength = (fixedDepositPct / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`${fixedDepositPct}% fixed deposits, ${100 - fixedDepositPct}% other assets`}
    >
      <circle cx={center} cy={center} r={radius} fill="none" stroke={OTHER} strokeWidth={7} />
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke={FIXED}
        strokeWidth={7}
        strokeDasharray={`${fixedLength} ${circumference - fixedLength}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${center} ${center})`}
      />
    </svg>
  );
}
