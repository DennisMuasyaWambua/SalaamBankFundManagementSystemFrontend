/**
 * The arithmetic behind a holdings line, shared by everywhere one is keyed in.
 *
 * Three of the money columns follow from the figures rather than from
 * judgement, and how they follow depends on how the instrument is quoted. A
 * deposit, sukuk or cash balance is quoted per 100 of nominal: its market
 * value is the nominal at that price, its book value is the nominal itself,
 * and the difference between the two is profit it has earned and not yet been
 * paid. Where the statement quotes no price at all — as it does for a
 * settlement account or a certificate of deposit — what it is worth is what
 * was put in plus what it has earned. A unit trust, equity or property holding is quoted per unit: its
 * market value is units at the price and its book value is units at average
 * cost, so the same difference there is an unrealised gain rather than profit
 * — which is why those instruments carry no accrued profit at all.
 *
 * The backend derives the same three the same way, so a line keyed here and a
 * line posted straight to the API agree.
 */

export interface InstrumentRule {
  code: string;
  label: string;
  /** Quoted per 100 of nominal, earns a profit rate, and accrues profit. */
  perHundred: boolean;
  rateRequired: boolean;
}

export const INSTRUMENTS: InstrumentRule[] = [
  { code: "FD", label: "Wakala fixed deposit", perHundred: true, rateRequired: true },
  { code: "CA", label: "Cash and call", perHundred: true, rateRequired: false },
  { code: "SK", label: "Sukuk", perHundred: true, rateRequired: true },
  { code: "UT", label: "Unit trust", perHundred: false, rateRequired: false },
  { code: "EQ", label: "Equity", perHundred: false, rateRequired: false },
  { code: "PR", label: "Property", perHundred: false, rateRequired: false },
];

export const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

export function instrumentRule(code: string): InstrumentRule {
  return INSTRUMENTS.find((row) => row.code === code) ?? INSTRUMENTS[0];
}

/** Reads a typed figure, tolerating the thousands separators people paste. */
export function amount(value: string): number {
  const parsed = Number(value.replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** What one line holds as it is being typed. Every figure is text: a
 *  half-typed number is still a number the operator is in the middle of. */
export interface HoldingLine {
  id: string;
  clientID: string;
  securityCode: string;
  securityName: string;
  instrument: string;
  assetClassCode: string;
  custodian: string;
  region: string;
  maturity: string;
  profitRate: string;
  holding: string;
  marketPrice: string;
  averageCost: string;
  currency: string;
  exchangeRate: string;
  /** Blank means "follow the figures"; anything typed is an override. */
  marketValue: string;
  bookValue: string;
  accruedProfit: string;
  /**
   * The share of the fund the statement prints against this line, keyed as
   * given. Unlike the three above it is not an override of a computation: a
   * line's computed share only means anything once every line is in, so while
   * a statement is half-typed the stated figure is the only true one.
   */
  statedPct: string;
}

export function emptyLine(id: string, defaults: Partial<HoldingLine> = {}): HoldingLine {
  return {
    id,
    clientID: "",
    securityCode: "",
    securityName: "",
    instrument: "FD",
    assetClassCode: "",
    custodian: "",
    region: "DOMESTIC",
    maturity: "",
    profitRate: "",
    holding: "",
    marketPrice: "",
    averageCost: "",
    currency: "USD",
    exchangeRate: "1",
    marketValue: "",
    bookValue: "",
    accruedProfit: "",
    statedPct: "",
    ...defaults,
  };
}

/** The money columns of one line: what the figures imply, and what stands. */
export interface LineFigures {
  impliedMarket: number;
  impliedBook: number;
  impliedAccrued: number;
  market: number;
  book: number;
  accrued: number;
  /** In the fund's own currency, which is what the report totals. */
  marketBase: number;
  overridden: boolean;
}

export function figuresFor(line: HoldingLine): LineFigures {
  const { perHundred } = instrumentRule(line.instrument);
  const units = amount(line.holding);
  const price = amount(line.marketPrice);
  const cost = amount(line.averageCost);
  const rate = amount(line.exchangeRate) || 1;

  const priced =
    units !== 0 && price !== 0 ? round2(perHundred ? (units * price) / 100 : units * price) : 0;
  const impliedBook = perHundred ? round2(units) : cost !== 0 ? round2(units * cost) : 0;

  // A settlement account or certificate of deposit is not priced at all — the
  // statement leaves that column empty and states the profit earned instead.
  // What it is worth is then what was put in plus what it has earned.
  const stated = amount(line.accruedProfit);
  const impliedMarket =
    priced !== 0 ? priced : perHundred && impliedBook !== 0 ? round2(impliedBook + stated) : 0;

  // Only where there is a market value to compare against: without one the
  // difference would be the whole book value, read as a loss.
  const impliedAccrued =
    perHundred && impliedMarket !== 0 ? round2(impliedMarket - impliedBook) : 0;

  const market = line.marketValue === "" ? impliedMarket : amount(line.marketValue);
  const book = line.bookValue === "" ? impliedBook : amount(line.bookValue);
  const accrued = perHundred
    ? line.accruedProfit === ""
      ? impliedAccrued
      : amount(line.accruedProfit)
    : 0;

  const overridden =
    (line.marketValue !== "" && Math.abs(market - impliedMarket) > 0.005) ||
    (line.bookValue !== "" && Math.abs(book - impliedBook) > 0.005) ||
    (line.accruedProfit !== "" && Math.abs(accrued - impliedAccrued) > 0.005);

  return {
    impliedMarket,
    impliedBook,
    impliedAccrued,
    market,
    book,
    accrued,
    marketBase: round2(market * rate),
    overridden,
  };
}

/**
 * Each line's share of the whole and of its own asset class.
 *
 * These are the report's "% Mkt Val" and "% by class" columns, and they are
 * worked out the way the report works them out: a share of the whole fund,
 * and a share of the class *within its region*. A single line cannot know
 * either — they need every line — which is why they can be shown while a
 * whole statement is being keyed and not while one holding is added to a
 * valuation that already exists.
 */
export function sharesFor(lines: HoldingLine[]): Map<string, { ofTotal: number; ofClass: number }> {
  const base = new Map<string, number>();
  let total = 0;
  const byClass = new Map<string, number>();

  // The report groups region, then class, so a class held both domestically
  // and globally is two blocks with a subtotal each. Grouping on the class
  // alone here would show a share the report then disagrees with.
  const groupOf = (line: HoldingLine) => `${line.region}/${line.assetClassCode}`;

  for (const line of lines) {
    const value = figuresFor(line).marketBase;
    base.set(line.id, value);
    total += value;
    byClass.set(groupOf(line), (byClass.get(groupOf(line)) ?? 0) + value);
  }

  const shares = new Map<string, { ofTotal: number; ofClass: number }>();
  for (const line of lines) {
    const value = base.get(line.id) ?? 0;
    const classTotal = byClass.get(groupOf(line)) ?? 0;
    shares.set(line.id, {
      ofTotal: total > 0 ? round2((value / total) * 100) : 0,
      ofClass: classTotal > 0 ? round2((value / classTotal) * 100) : 0,
    });
  }
  return shares;
}

/**
 * Where a stated share and the computed one disagree by more than rounding.
 * Only meaningful once every line is in — until then the computed share is
 * measured against a total that is still growing.
 */
export function statedShareGap(line: HoldingLine, computed: number): number | null {
  if (line.statedPct.trim() === "") return null;
  const gap = amount(line.statedPct) - computed;
  return Math.abs(gap) > 0.05 ? round2(gap) : null;
}

/** What is wrong with a line, in the words the API would use. */
export function lineProblem(line: HoldingLine): string | null {
  const rule = instrumentRule(line.instrument);
  if (!line.securityCode.trim()) return "needs a security code";
  if (!line.securityName.trim()) return "needs a security name";
  if (!line.assetClassCode) return "needs an asset class";
  if (rule.rateRequired && amount(line.profitRate) === 0) {
    return `is a ${rule.label.toLowerCase()} and needs the profit rate it earns`;
  }
  if (amount(line.holding) === 0) return "needs a holding";
  const stated = amount(line.statedPct);
  if (line.statedPct.trim() !== "" && (stated < 0 || stated > 100)) {
    return "has a share of the fund outside 0 to 100 percent";
  }
  return null;
}

/** True once an operator has put anything on a line worth keeping. */
export function lineTouched(line: HoldingLine): boolean {
  return Boolean(
    line.securityCode.trim() ||
      line.securityName.trim() ||
      amount(line.holding) ||
      amount(line.marketPrice),
  );
}
