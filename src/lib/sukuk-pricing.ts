/**
 * The clean/dirty conversion a sukuk ticket needs live, as it is typed —
 * the same arithmetic the backend works the full pricing sheet out with
 * (see computeSukukBreakdown in the service), kept here so the desk sees
 * the other basis's price without a round trip to the server on every
 * keystroke.
 *
 * Clean-quoted paper: clean value = face × price ÷ 100; dirty = clean +
 * accrued. Dirty-quoted paper: dirty = face × price ÷ 100; clean = dirty −
 * accrued. Either way, only one price is ever entered — the other is this.
 */

export interface SukukPricingInput {
  /** Face value. */
  face: number;
  /** The coupon rate %, from the order's shared rate field. */
  rate: number;
  /** The price entered, as % of nominal, under `pricingBasis`. */
  price: number;
  pricingBasis: string;
  dayCountBasis: string;
  lastCouponDate: string;
  tradeDate: string;
  /** A counterparty-quoted accrued figure, overriding the day-count calc. */
  accruedOverride?: number;
}

export interface SukukCounterpartPrice {
  /** Whichever basis was NOT entered — what this computes. */
  basis: "Clean Price" | "Dirty Price";
  pricePct: number;
  accrued: number;
  days: number;
}

/**
 * The other basis's price, or null wherever the inputs do not yet pin it
 * down — mirroring the prototype's own gating: a face value, a price, a
 * coupon rate and both dates are needed before accrued profit, and so the
 * counterpart price, means anything.
 */
export function computeCounterpartPrice(input: SukukPricingInput): SukukCounterpartPrice | null {
  const { face, rate, price, pricingBasis, dayCountBasis, lastCouponDate, tradeDate, accruedOverride } = input;
  if (!(face > 0 && rate > 0 && price > 0 && lastCouponDate && tradeDate)) return null;

  const basis = dayCountBasis || "Actual/360";
  const yearBasis = basis === "Actual/365" ? 365 : 360;
  const days = daysBetween(lastCouponDate, tradeDate, basis);

  const accrued =
    accruedOverride && accruedOverride > 0
      ? round2(accruedOverride)
      : round2(((face * rate) / 100) * (days / yearBasis));

  const enteredIsDirty = pricingBasis === "Dirty Price";
  const enteredValue = round2((face * price) / 100);
  const counterpartValue = round2(enteredIsDirty ? enteredValue - accrued : enteredValue + accrued);
  const counterpartPct = face !== 0 ? (counterpartValue / face) * 100 : 0;

  return {
    basis: enteredIsDirty ? "Clean Price" : "Dirty Price",
    pricePct: round3(counterpartPct),
    accrued,
    days,
  };
}

/**
 * Days accrued between a last coupon and the trade date, on the basis the
 * paper was quoted under: 30/360 treats every month as 30 days; Actual/360
 * and Actual/365 both count real calendar days — the "360"/"365" in either
 * name is the year-length the rate is annualised over, not the day count
 * itself.
 */
function daysBetween(lastCoupon: string, trade: string, basis: string): number {
  const a = new Date(`${lastCoupon}T00:00:00Z`);
  const b = new Date(`${trade}T00:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;

  if (basis === "30/360") {
    const d1 = Math.min(a.getUTCDate(), 30);
    let d2 = b.getUTCDate();
    if (d2 === 31 && d1 >= 30) d2 = 30;
    const years = b.getUTCFullYear() - a.getUTCFullYear();
    const months = b.getUTCMonth() - a.getUTCMonth();
    return years * 360 + months * 30 + (d2 - d1);
  }
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** round2's counterpart for a sukuk's own price: bond-market convention
 *  quotes it to three decimals, not the two cents of a currency amount. */
function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
