/**
 * The asset classes an order can be raised in — the vocabulary the order
 * capture form offers, since that is what actually lands in
 * `orders.asset_class`.
 *
 * This is deliberately not the same list as the asset-class register
 * (`/asset-classes`, the Board-approved bands a portfolio's allocation is
 * checked against): the two are matched by exact name, so a register class
 * only ever shows an amount placed once its own name is set to read exactly
 * like one of these. "Fixed Deposit" was reconciled this way — the register
 * class it names is WAKALA_FD. "Private Financing" has no register class at
 * all yet, so an order raised under it would never be counted anywhere in
 * the investment universe until one is added with that exact name. The
 * investment universe's own navigation and per-class drill-down read the
 * register directly (see slugForAssetClassCode below) rather than this list —
 * this one stays only for the order capture form itself.
 */
export const ASSET_CLASSES = ["Sukuk", "Fixed Deposit", "Property", "Special Fund", "Private Financing"];

/**
 * A register class's own URL slug, derived from its code rather than its
 * name: the code cannot be changed once a class exists, so the class's
 * detail page keeps the same address across a rename — unlike the name,
 * which is exactly what the register lets a user change.
 */
export function slugForAssetClassCode(code: string): string {
  return code.trim().toLowerCase().replace(/_/g, "-");
}
