import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  Benchmark,
  BenchmarkLevel,
  DatedRate,
  Price,
  PriceExceptionReport,
  PriceFeedLayout,
  PriceIngestReport,
  PriceOverrideRequest,
  PriceStalenessRule,
  PriceView,
} from "@/lib/types";

/**
 * The price master.
 *
 * Three rules here are the server's and cannot be worked around from the
 * browser. A price is never overwritten — a correction supersedes it, and the
 * old figure stays on file so a valuation signed off last month can still show
 * what it was struck on. A price set by hand needs a second person, and the
 * requester is refused if they try to approve their own. And how old a price
 * may be before a valuation cannot use it is per asset class, held as data,
 * because a sukuk three days without a trade is normal and an equity three
 * days stale is not.
 *
 * Prices cross the wire as decimal strings, like money: a JSON number is a
 * float the moment the browser parses it.
 */

/* ---- Reading ----------------------------------------------------------- */

/** GET /api/securities/{id}/prices — the whole chain, superseded rows
 *  included, because what was corrected and when is the point of keeping
 *  them. */
export function listPrices(
  securityId: string,
  params?: { from?: string; to?: string },
) {
  const query = new URLSearchParams();
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<Price[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.forSecurity(securityId)) + suffix,
  );
}

/** GET /api/securities/{id}/price — the figure a valuation would use on a
 *  date, with its age in business days and whether that is inside the window
 *  for its asset class. */
export function getPriceAsAt(
  securityId: string,
  params?: { asOf?: string; type?: string },
) {
  const query = new URLSearchParams();
  if (params?.asOf) query.set("as_of", params.asOf);
  if (params?.type) query.set("type", params.type);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<PriceView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.asAt(securityId)) + suffix,
  );
}

/** GET /api/prices/exceptions — every holding the book cannot value on an
 *  acceptable price. Read off actual positions, so an instrument nobody holds
 *  having no price is not an exception. */
export function getPriceExceptions(asOf?: string) {
  const suffix = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return api.get<PriceExceptionReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.exceptions) + suffix,
  );
}

/* ---- Loading ----------------------------------------------------------- */

export interface PricePayload {
  security_id?: string;
  security_code?: string;
  price_date: string;
  price_type?: string;
  price: string;
  currency?: string;
  source: string;
  source_reference?: string;
}

/** POST /api/prices — one price or a load. Reports per row rather than
 *  failing wholesale: one bad line should not reject the other nine hundred.
 *
 *  MANUAL_OVERRIDE is refused here. Setting a price by hand is the override
 *  path, which needs a second person. */
export function ingestPrices(payload: PricePayload | { prices: PricePayload[] }) {
  return api.post<PriceIngestReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.ingest),
    payload,
  );
}

export interface FeedLoadPayload {
  layout: string;
  /** The file's text. Comma or tab delimited, with a header row. */
  content: string;
  /** Needed when the file's rows carry no date of their own. */
  price_date?: string;
  /** Where it came from, for the audit trail: a filename, a download, an email. */
  reference?: string;
  source?: string;
}

/** POST /api/prices/feed — a delimited file from the NSE, the CBK or the
 *  custodian. Parsing is all-or-nothing, so a file whose columns have moved
 *  is rejected whole rather than loaded as whatever sat in that position. */
export function loadPriceFeed(payload: FeedLoadPayload) {
  return api.post<PriceIngestReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.feed),
    payload,
  );
}

/** POST /api/prices/feed?preview=true — what a file holds, stored nowhere.
 *  How a loader checks a file before committing it. */
export function previewPriceFeed(payload: FeedLoadPayload) {
  return api.post<{ rows: number; prices: PricePayload[] }>(
    `${APP_ROUTES.proxy(BACKEND_ROUTES.prices.feed)}?preview=true`,
    payload,
  );
}

/** GET /api/prices/feed-layouts */
export function listPriceFeedLayouts() {
  return api.get<PriceFeedLayout[]>(APP_ROUTES.proxy(BACKEND_ROUTES.prices.feedLayouts));
}

/* ---- Overrides --------------------------------------------------------- */

/** GET /api/prices/overrides — those awaiting a decision first. */
export function listPriceOverrides(state?: string) {
  const suffix = state ? `?state=${encodeURIComponent(state)}` : "";
  return api.get<PriceOverrideRequest[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.overrides) + suffix,
  );
}

export interface PriceOverridePayload {
  security_id: string;
  price_date: string;
  price_type?: string;
  proposed_price: string;
  reason_code: string;
  /** At least twenty characters: this is the record behind any valuation
   *  struck on the figure, and "looked wrong" answers nothing a year later. */
  reason: string;
  evidence_document_id?: string;
}

/** POST /api/prices/overrides — records the request. Nothing is priced until
 *  a second person agrees. */
export function requestPriceOverride(payload: PriceOverridePayload) {
  return api.post<PriceOverrideRequest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.overrides),
    payload,
  );
}

/** POST /api/prices/overrides/{id}/approve — returns the price the approval
 *  created. Refused for the requester, whatever grants they hold. */
export function approvePriceOverride(id: string, note?: string) {
  return api.post<Price>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.approveOverride(id)),
    { note: note ?? "" },
  );
}

/** POST /api/prices/overrides/{id}/reject — the note is required, because a
 *  refusal the requester cannot act on is a dead end. */
export function rejectPriceOverride(id: string, note: string) {
  return api.post<PriceOverrideRequest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.rejectOverride(id)),
    { note },
  );
}

/* ---- Staleness windows ------------------------------------------------- */

/** GET /api/prices/staleness-rules */
export function listStalenessRules() {
  return api.get<PriceStalenessRule[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.stalenessRules),
  );
}

/** PUT /api/prices/staleness-rules/{assetClass} — held under the approving
 *  grant, not the loading one: widening a window is how a stale book stops
 *  looking stale, so it is an audited decision. */
export function setStalenessRule(
  assetClass: string,
  payload: {
    max_age_business_days: number;
    severity: string;
    carry_forward_allowed: boolean;
    notes?: string;
  },
) {
  return api.put<PriceStalenessRule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.prices.setStalenessRule(assetClass)),
    payload,
  );
}

/* ---- Benchmarks -------------------------------------------------------- */

/** GET /api/benchmarks */
export function listBenchmarks(includeInactive = false) {
  const suffix = includeInactive ? "?include_inactive=true" : "";
  return api.get<Benchmark[]>(APP_ROUTES.proxy(BACKEND_ROUTES.benchmarks.list) + suffix);
}

/** POST /api/benchmarks */
export function createBenchmark(payload: {
  code: string;
  name: string;
  currency?: string;
  notes?: string;
}) {
  return api.post<Benchmark>(APP_ROUTES.proxy(BACKEND_ROUTES.benchmarks.create), payload);
}

/** DELETE /api/benchmarks/{id} — retires the index and keeps its levels,
 *  which still explain a comparison made last year. */
export function deactivateBenchmark(id: string) {
  return api.delete<{ status: string }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.benchmarks.deactivate(id)),
  );
}

/** GET /api/benchmarks/{id}/levels — oldest first, the order a return is
 *  computed in. */
export function listBenchmarkLevels(
  id: string,
  params?: { from?: string; to?: string },
) {
  const query = new URLSearchParams();
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<BenchmarkLevel[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.benchmarks.levels(id)) + suffix,
  );
}

/** POST /api/benchmarks/{id}/levels */
export function ingestBenchmarkLevels(
  id: string,
  levels: { level_date: string; level: string; source?: string }[],
) {
  return api.post<{ levels: number }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.benchmarks.levels(id)),
    { levels },
  );
}

/* ---- The dated rate ---------------------------------------------------- */

/** GET /api/fx/rate — the rate a valuation on a past date converts at. */
export function getRateAsAt(currency: string, asOf?: string) {
  const query = new URLSearchParams({ currency });
  if (asOf) query.set("as_of", asOf);
  return api.get<DatedRate>(
    `${APP_ROUTES.proxy(BACKEND_ROUTES.fx.rateAsAt)}?${query.toString()}`,
  );
}
