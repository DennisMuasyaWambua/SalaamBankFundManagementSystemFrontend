/**
 * What an order may be raised in is no longer a list kept here. The service
 * serves one capture spec per class (GET /api/orders/capture-spec), built
 * from the asset-class register itself, so the vocabulary the capture form
 * offers and the vocabulary the investment universe reports against are the
 * same one. A class the register does not carry is still offered where the
 * firm genuinely deals in it, flagged on the form as unreported.
 */

/**
 * A register class's own URL slug, derived from its code rather than its
 * name: the code cannot be changed once a class exists, so the class's
 * detail page keeps the same address across a rename — unlike the name,
 * which is exactly what the register lets a user change.
 */
export function slugForAssetClassCode(code: string): string {
  return code.trim().toLowerCase().replace(/_/g, "-");
}
