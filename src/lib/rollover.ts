import type { AssetClassPlacement } from "@/lib/types";

/**
 * A placement that has been rolled over stays listed wherever it was listed
 * before — the investment universe and the fixed-deposit register both — and
 * is marked as rolled over rather than taken away. Removing the row made a
 * deposit look as though it had never been placed, which is not what a
 * rollover does to it: it matured, and its money moved on into a successor
 * that names it back.
 *
 * What the row must never do is carry its amount into a total. The successor
 * is in the same list and holds that money, so counting both would state the
 * class twice over. Every figure on those screens is therefore struck on the
 * open rows alone — see isRolledOver's callers.
 */
export const ALL_STATES = "";
export const OPEN_ONLY = "OPEN";
export const ROLLED_ONLY = "ROLLED_OVER";
export type PlacementState = typeof ALL_STATES | typeof OPEN_ONLY | typeof ROLLED_ONLY;

/** Whether a row is a matured leg rather than an open position. */
export function isRolledOver(row: AssetClassPlacement): boolean {
  return row.status === ROLLED_ONLY || Boolean(row.rolled_into_order_number);
}

/** Matches a row against the state filter; every row passes ALL_STATES. */
export function matchesState(row: AssetClassPlacement, state: PlacementState): boolean {
  return state === ALL_STATES || (state === ROLLED_ONLY) === isRolledOver(row);
}

/**
 * Every placement a class made, open or since rolled over, most recent
 * first — so a matured leg and what it became read next to each other
 * rather than in tables at opposite ends of the page.
 */
export function placementUniverse(
  placements: AssetClassPlacement[],
  rolledOver: AssetClassPlacement[] | undefined,
): AssetClassPlacement[] {
  return [...placements, ...(rolledOver ?? [])].sort((a, b) =>
    (b.placement_date ?? "").localeCompare(a.placement_date ?? ""),
  );
}
