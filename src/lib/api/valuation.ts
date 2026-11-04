import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  FeeAccrualRunReport,
  FeeAccrualState,
  MandateFeeTerms,
  PortfolioValuation,
  ValuationRunReport,
} from "@/lib/types";

/**
 * Per-portfolio valuation, and the fees a NAV is struck after.
 *
 * Distinct from `runValuation` in operations.ts, which totals the firm's own
 * book and checks the controls that gate a sign-off. This is the client's own
 * mandate: one NAV per portfolio per date, with every input it was worked out
 * from stored on the valuation so the figure can be reproduced to the cent
 * next year.
 *
 * Three rules here are the server's. A valuation is never edited — a re-run
 * supersedes, so the figure a statement was printed from stays readable.
 * Running a NAV and signing it off are separate acts, and the server refuses
 * a sign-off by whoever ran it. And a run that posts its revaluation journal
 * needs a named second signature, because that journal moves the book.
 */

/* ---- Valuation --------------------------------------------------------- */

/** GET /api/valuations?portfolio_id=&as_of=&include_superseded= */
export function listValuations(params?: {
  portfolioId?: string;
  asOf?: string;
  includeSuperseded?: boolean;
}) {
  const query = new URLSearchParams();
  if (params?.portfolioId) query.set("portfolio_id", params.portfolioId);
  if (params?.asOf) query.set("as_of", params.asOf);
  if (params?.includeSuperseded) query.set("include_superseded", "true");
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<PortfolioValuation[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.valuations.list) + suffix,
  );
}

/** GET /api/valuations/{id} — the header and every line it was worked out
 *  from, including the price row each holding was struck on. */
export function getValuation(id: string) {
  return api.get<PortfolioValuation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.valuations.detail(id)),
  );
}

/** GET /api/portfolios/{id}/valuation?as_of= — what a statement should read. */
export function getLatestValuation(portfolioId: string, asOf?: string) {
  const suffix = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return api.get<PortfolioValuation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.valuations.forPortfolio(portfolioId)) + suffix,
  );
}

export interface ValuationRunPayload {
  as_of: string;
  portfolio_ids?: string[];
  /** Dry by default. A run that writes the revaluation journal needs a checker. */
  dry_run?: boolean;
  checker_user_id?: number;
}

/** POST /api/valuations/run
 *
 *  A dry run reports the NAV and writes nothing, which is how a figure is
 *  looked at before anybody posts against it. A committed run supersedes
 *  whatever was on file for the date and posts the movement — the delta
 *  between what the book already carries and what this valuation says, never
 *  the whole gain again. */
export function runPortfolioValuation(payload: ValuationRunPayload) {
  return api.post<ValuationRunReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.valuations.run),
    payload,
  );
}

/** POST /api/valuations/{id}/finalise — the figure of record. Refused for
 *  whoever ran it, and refused while any holding is priced outside its
 *  class's window. */
export function finaliseValuation(id: string) {
  return api.post<PortfolioValuation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.valuations.finalise(id)),
    {},
  );
}

/* ---- Fees -------------------------------------------------------------- */

/** GET /api/fees/terms?scope=&portfolio_id=&fund_id= */
export function listFeeTerms(params?: {
  scope?: string;
  portfolioId?: string;
  fundId?: string;
}) {
  const query = new URLSearchParams();
  if (params?.scope) query.set("scope", params.scope);
  if (params?.portfolioId) query.set("portfolio_id", params.portfolioId);
  if (params?.fundId) query.set("fund_id", params.fundId);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<MandateFeeTerms[]>(APP_ROUTES.proxy(BACKEND_ROUTES.fees.terms) + suffix);
}

export interface FeeTermsPayload {
  scope: string;
  portfolio_id?: string;
  fund_id?: string;
  fee_type: string;
  fee_base: string;
  annual_rate_bps?: number;
  day_count_convention: string;
  accrual_frequency?: string;
  invoice_frequency?: string;
  effective_from: string;
  notes?: string;
  tiers?: { lower_bound: string; upper_bound?: string; rate_bps: number }[];
}

/** POST /api/fees/terms — opens a new schedule and closes the one it
 *  replaces. Never an edit: a fee charged last month was charged under the
 *  terms in force then, and amending the row would restate it. */
export function setFeeTerms(payload: FeeTermsPayload) {
  return api.post<MandateFeeTerms>(APP_ROUTES.proxy(BACKEND_ROUTES.fees.terms), payload);
}

/** GET /api/portfolios/{id}/fee-terms?on=&fee_type= — which schedule applied
 *  on a date, after the portfolio-then-fund-then-firm resolution. */
export function getFeeTermsInForce(
  portfolioId: string,
  params?: { on?: string; feeType?: string },
) {
  const query = new URLSearchParams();
  if (params?.on) query.set("on", params.on);
  if (params?.feeType) query.set("fee_type", params.feeType);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<MandateFeeTerms>(
    APP_ROUTES.proxy(BACKEND_ROUTES.fees.inForce(portfolioId)) + suffix,
  );
}

/** GET /api/fees/accruals?portfolio_id= — what is sitting on the fee payable
 *  and why. */
export function listFeeAccrualState(portfolioId?: string) {
  const suffix = portfolioId ? `?portfolio_id=${encodeURIComponent(portfolioId)}` : "";
  return api.get<FeeAccrualState[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.fees.accruals) + suffix,
  );
}

export interface FeeAccrualRunPayload {
  as_of: string;
  portfolio_ids?: string[];
  fee_type?: string;
  /** Nothing is posted unless this is set. */
  commit?: boolean;
  checker_user_id?: number;
}

/** POST /api/fees/accruals/run
 *
 *  Walks the days to the date given, resolving the schedule in force on each
 *  — a rate that changes on the first of the month does not touch the last
 *  day of the previous one. What gets posted is the delta of the rounded
 *  cumulative, so a repeat run on the same day posts nothing. */
export function runFeeAccrual(payload: FeeAccrualRunPayload) {
  return api.post<FeeAccrualRunReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.fees.runAccrual),
    payload,
  );
}
