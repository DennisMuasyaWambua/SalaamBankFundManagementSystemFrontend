import { AllocationDonut, type AllocationSegment } from "@/components/ui/charts";
import { formatKsh, formatPercent } from "@/lib/format";
import type { AllocationSlice } from "@/lib/types";

/**
 * One hue per asset class, the same set and order the dashboard's AUM-by-class
 * donut uses, so a class reads the same colour wherever it appears. Past six
 * classes the tail folds into one "Other" slice rather than take a seventh hue.
 */
const PALETTE = ["#1f6fd0", "#c9781a", "#17a774", "#6d55c4", "#d84a3f", "#e0a300"];
const OTHER_COLOR = "#8891a0";
const OTHER_LABEL = "Other";

export interface AllocationLegendRow {
  key: string;
  label: string;
  amount: number;
  percent: number;
  color: string;
}

/** Slices with a colour assigned and, past the palette, folded into "Other". */
export function buildAllocationLegend(slices: AllocationSlice[], aum: number): AllocationLegendRow[] {
  const shareOf = (slice: AllocationSlice) =>
    slice.percent ?? (aum > 0 ? (slice.amount / aum) * 100 : 0);

  const legend = slices.slice(0, PALETTE.length).map((slice, index) => ({
    key: slice.asset_class,
    label: slice.asset_class,
    amount: slice.amount,
    percent: shareOf(slice),
    color: PALETTE[index],
  }));

  const tail = slices.slice(PALETTE.length);
  if (tail.length > 0) {
    legend.push({
      key: OTHER_LABEL,
      label: `${OTHER_LABEL} (${tail.length} more)`,
      amount: tail.reduce((sum, slice) => sum + slice.amount, 0),
      percent: tail.reduce((sum, slice) => sum + shareOf(slice), 0),
      color: OTHER_COLOR,
    });
  }
  return legend;
}

/**
 * A portfolio's asset-class mix: a donut plus the amount and share each class
 * carries. Amounts come from approved orders, so a portfolio with none placed
 * yet shows the empty state rather than an empty ring.
 */
export function AllocationBreakdown({
  slices,
  aum,
  compact,
}: {
  slices: AllocationSlice[];
  aum: number;
  /** Smaller ring and tighter legend, for a card in a grid. */
  compact?: boolean;
}) {
  const legend = buildAllocationLegend(slices, aum);

  if (legend.length === 0) {
    return (
      <p className="muted m-0">No approved orders yet — nothing placed in any asset class.</p>
    );
  }

  const segments: AllocationSegment[] = legend.map((row) => ({
    label: row.label,
    percent: row.percent,
    color: row.color,
  }));

  return (
    <div className={compact ? "flex items-center gap-3" : "flex items-start gap-4"}>
      <AllocationDonut
        segments={segments}
        size={compact ? 96 : 155}
        centerLabel={`${legend.length} class${legend.length === 1 ? "" : "es"}`}
      />
      <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[11px] flex-1 min-w-0">
        {legend.map((row) => (
          <li key={row.key} className="flex items-center gap-1.5">
            <i
              aria-hidden
              className="inline-block w-2 h-2 rounded-sm shrink-0"
              style={{ background: row.color }}
            />
            <span className="truncate flex-1">{row.label}</span>
            <span className="tabular-nums whitespace-nowrap">{formatKsh(row.amount)}</span>
            <span className="tabular-nums whitespace-nowrap text-muted w-12 text-right">
              {formatPercent(row.percent)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
