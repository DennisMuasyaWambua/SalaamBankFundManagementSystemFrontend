import { Money } from "@/components/currency/currency-switcher";
import { AllocationDonut, type AllocationSegment } from "@/components/ui/charts";
import { formatNumber, formatPercent } from "@/lib/format";
import type { AllocationSlice } from "@/lib/types";

/**
 * One hue per asset class, the same set and order the dashboard's AUM-by-class
 * donut uses, so a class reads the same colour wherever it appears. The set
 * passes the lightness, chroma, colour-vision and normal-vision separation
 * checks on a white surface; the amber slot sits below 3:1 contrast, which the
 * itemised list beside the pie makes good.
 */
const PALETTE = ["#1f6fd0", "#c9781a", "#17a774", "#6d55c4", "#d84a3f", "#e0a300"];
/** Classes past the palette. A hue is never cycled or invented for a seventh. */
const OTHER_COLOR = "#8891a0";
/** Below this, the ledger and what the orders account for are treated as equal. */
const RESIDUAL_TOLERANCE = 0.01;

/**
 * Asset class to hue, assigned in one fixed pass over every class in the book.
 *
 * Keyed on the class, never on its rank within one portfolio: a class holds its
 * colour across every card and onto the detail screen the card opens, which is
 * what makes one pie comparable with the next. The order the hues are handed
 * out in is what each class holds across the whole book, so the palette goes to
 * the classes carrying the money rather than to whichever happens to sort
 * first; ties fall back to the name so the order is never arbitrary.
 */
export function buildClassColors(breakdowns: Record<string, AllocationSlice[]>): Record<string, string> {
  const held = new Map<string, number>();
  for (const slices of Object.values(breakdowns)) {
    for (const slice of slices) {
      held.set(slice.asset_class, (held.get(slice.asset_class) ?? 0) + slice.amount);
    }
  }
  const ordered = [...held.entries()].sort(
    ([leftClass, left], [rightClass, right]) => right - left || leftClass.localeCompare(rightClass),
  );
  // Six classes or fewer and each takes its own hue. Past that the palette's
  // last slot is given up so the tail can share one grey, which also keeps any
  // one pie at six slices or fewer — as many as a reader takes at a glance.
  const named = ordered.length <= PALETTE.length ? PALETTE.length : PALETTE.length - 1;

  const colors: Record<string, string> = {};
  ordered.forEach(([assetClass], index) => {
    colors[assetClass] = index < named ? PALETTE[index] : OTHER_COLOR;
  });
  return colors;
}

export interface AllocationClassRow {
  assetClass: string;
  amount: number;
  /** Share of everything placed across the classes, 0–100. */
  share: number;
  color: string;
}

/** Every class the portfolio holds, largest first, with its share of the whole. */
export function buildAllocationRows(
  slices: AllocationSlice[],
  colors: Record<string, string>,
): AllocationClassRow[] {
  const placed = slices.reduce((total, slice) => total + slice.amount, 0);
  return slices.map((slice) => ({
    assetClass: slice.asset_class,
    amount: slice.amount,
    share: placed > 0 ? (slice.amount / placed) * 100 : 0,
    color: colors[slice.asset_class] ?? OTHER_COLOR,
  }));
}

/**
 * The pie's slices: one per class, with everything on the "other" grey gathered
 * into a single slice so the ring stays at six readable segments. The list
 * beside it still itemises each of those classes and what it holds.
 */
function buildSegments(rows: AllocationClassRow[]): AllocationSegment[] {
  const segments: AllocationSegment[] = [];
  const gathered: AllocationClassRow[] = [];

  for (const row of rows) {
    if (row.color === OTHER_COLOR) {
      gathered.push(row);
      continue;
    }
    segments.push({ label: row.assetClass, percent: row.share, color: row.color });
  }
  if (gathered.length > 0) {
    segments.push({
      label: `Other (${gathered.length} ${gathered.length === 1 ? "class" : "classes"})`,
      percent: gathered.reduce((total, row) => total + row.share, 0),
      color: OTHER_COLOR,
    });
  }
  return segments;
}

/**
 * How a portfolio's money is spread across the asset classes: a pie of the
 * distribution, and beside it what every class holds in shillings and as a
 * share of everything placed.
 *
 * The shares are of what is placed, not of AUM, so the pie reads as a
 * distribution and closes at a whole. Any part of the ledger no approved order
 * accounts for is named under the pie instead, where it cannot be mistaken for
 * a holding.
 */
export function AllocationBreakdown({
  slices,
  aum,
  colors,
  compact,
}: {
  slices: AllocationSlice[];
  aum: number;
  colors: Record<string, string>;
  /** Smaller pie and tighter list, for a card in a grid. */
  compact?: boolean;
}) {
  if (slices.length === 0) {
    return <p className="muted m-0">No approved orders yet — nothing placed in any asset class.</p>;
  }

  const rows = buildAllocationRows(slices, colors);
  const segments = buildSegments(rows);
  const placed = rows.reduce((total, row) => total + row.amount, 0);
  const unplaced = aum - placed;

  return (
    <div>
      <div className={compact ? "flex items-center gap-3" : "flex items-start gap-4"}>
        <AllocationDonut segments={segments} size={compact ? 96 : 150} hole={0} gapPx={2} />
        {/* Capped so a class's name and its figures stay close enough to read
            as one line, however wide the column the breakdown sits in. */}
        <ul className="list-none p-0 m-0 flex flex-col gap-1 text-[11px] flex-1 min-w-0 max-w-sm">
          {rows.map((row) => (
            <li key={row.assetClass} className="flex items-center gap-1.5">
              <i
                aria-hidden
                className="inline-block w-2 h-2 rounded-sm shrink-0"
                style={{ background: row.color }}
              />
              <span className="truncate flex-1">{row.assetClass}</span>
              <span className="tabular-nums whitespace-nowrap" title={`KSh ${formatNumber(row.amount)}`}>
                <Money kes={row.amount} />
              </span>
              <span className="tabular-nums whitespace-nowrap text-muted w-11 text-right">
                {formatPercent(row.share)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="muted mt-2 mb-0">
        <Money kes={placed} /> placed across {rows.length}{" "}
        {rows.length === 1 ? "asset class" : "asset classes"}
        {unplaced > RESIDUAL_TOLERANCE ? (
          <>
            {" · "}
            <Money kes={unplaced} /> not yet placed
          </>
        ) : null}
      </p>
    </div>
  );
}
