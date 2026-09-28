/**
 * The asset classes an order can be raised in — the same vocabulary the
 * order capture form offers, since that is what actually lands in
 * `orders.asset_class` and so is what the investment universe's per-class
 * drill-down can group by.
 *
 * This is deliberately not the same list as the asset-class register
 * (`/asset-classes`, the Board-approved bands a portfolio's allocation is
 * checked against) — that register's names ("Wakala fixed deposits") do not
 * match what an order is actually tagged with, and reconciling the two is a
 * separate piece of work from showing what has actually been placed.
 */
export interface AssetClassOption {
  slug: string;
  label: string;
}

export const ASSET_CLASS_OPTIONS: AssetClassOption[] = [
  { slug: "sukuk", label: "Sukuk" },
  { slug: "fixed-deposit", label: "Fixed Deposit" },
  { slug: "property", label: "Property" },
  { slug: "special-fund", label: "Special Fund" },
  { slug: "private-financing", label: "Private Financing" },
];

export const ASSET_CLASSES = ASSET_CLASS_OPTIONS.map((option) => option.label);

export function assetClassLabelForSlug(slug: string): string | undefined {
  return ASSET_CLASS_OPTIONS.find((option) => option.slug === slug)?.label;
}
