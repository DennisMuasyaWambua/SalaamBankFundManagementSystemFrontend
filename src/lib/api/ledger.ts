import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ClientCashFlow,
  DerivedPosition,
  ExpectedIncomeCalendar,
  ExpectedIncomeForecastResult,
  IncomeEventType,
  LedgerCashPosition,
  LedgerTrialBalance,
  PortfolioCashAccount,
} from "@/lib/types";

/**
 * The client-portfolio ledger, and the two registers that hang off it.
 *
 * Positions and cash are derived from posted entries on every read, so
 * nothing here is a balance anybody has to keep in step with anything else.
 * Money crosses the wire as decimal strings: a JSON number is a float the
 * moment a browser parses it, and 4,339,125.00 is not a figure to hand to a
 * float.
 */

/* ---- Derived figures --------------------------------------------------- */

/** GET /api/ledger/portfolios/{id}/positions
 *
 *  `basis` is TRADE_DATE (what is held — a trade agreed today is held today)
 *  or SETTLEMENT_DATE (what has actually moved, which is the custodian's own
 *  view). The two genuinely differ for any unsettled trade. */
export function getPositions(
  portfolioID: string,
  params?: { asOf?: string; basis?: string },
) {
  const query = new URLSearchParams();
  if (params?.asOf) query.set("as_of", params.asOf);
  if (params?.basis) query.set("basis", params.basis);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<DerivedPosition[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.ledger.positions(portfolioID)) + suffix,
  );
}

/** GET /api/ledger/portfolios/{id}/cash — settled apart from pending,
 *  because money that has not moved is not money that can be spent. */
export function getLedgerCash(
  portfolioID: string,
  params?: { asOf?: string; basis?: string },
) {
  const query = new URLSearchParams();
  if (params?.asOf) query.set("as_of", params.asOf);
  if (params?.basis) query.set("basis", params.basis);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<LedgerCashPosition[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.ledger.cash(portfolioID)) + suffix,
  );
}

/** GET /api/ledger/trial-balance — the one figure that has to be zero
 *  whatever has been posted. Per portfolio, or across the whole book. */
export function getTrialBalance(params?: { portfolioID?: string; asOf?: string }) {
  const query = new URLSearchParams();
  if (params?.portfolioID) query.set("portfolio_id", params.portfolioID);
  if (params?.asOf) query.set("as_of", params.asOf);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<LedgerTrialBalance>(
    APP_ROUTES.proxy(BACKEND_ROUTES.ledger.trialBalance) + suffix,
  );
}

/* ---- Client cash flows ------------------------------------------------- */

/** GET /api/client-cash-flows */
export function listCashFlows(params?: {
  portfolioID?: string;
  clientID?: string;
  direction?: string;
  amlOutcome?: string;
}) {
  const query = new URLSearchParams();
  if (params?.portfolioID) query.set("portfolio_id", params.portfolioID);
  if (params?.clientID) query.set("client_id", params.clientID);
  if (params?.direction) query.set("direction", params.direction);
  if (params?.amlOutcome) query.set("aml_outcome", params.amlOutcome);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<ClientCashFlow[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashFlows.list) + suffix,
  );
}

/** POST /api/client-cash-flows
 *
 *  Writes the reg 26 compliance record and raises the ledger entry together;
 *  the money itself still needs a checker. `cash_account_id` may be left off,
 *  in which case the portfolio's primary trust account for the currency is
 *  used — but a portfolio with no trust account on its register is refused
 *  outright rather than having money recorded against nothing. */
export function recordCashFlow(payload: {
  portfolio_id: string;
  direction: string;
  currency?: string;
  amount: string;
  value_date: string;
  cash_account_id?: string;
  bank_reference?: string;
  source_of_funds_category: string;
  source_of_funds_description: string;
  source_document_id?: string;
  narration?: string;
}) {
  return api.post<ClientCashFlow>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashFlows.create),
    payload,
  );
}

/** GET /api/client-cash-flows/{id} */
export function getCashFlow(id: string) {
  return api.get<ClientCashFlow>(APP_ROUTES.proxy(BACKEND_ROUTES.cashFlows.detail(id)));
}

/* ---- Trust accounts ---------------------------------------------------- */

/** GET /api/portfolios/{id}/cash-accounts */
export function listCashAccounts(portfolioID: string) {
  return api.get<PortfolioCashAccount[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashAccounts.forPortfolio(portfolioID)),
  );
}

/** POST /api/portfolios/{id}/cash-accounts — a TRUST account is segregated
 *  by definition, and the first account for a currency becomes the primary
 *  one whether or not it was asked for. */
export function createCashAccount(
  portfolioID: string,
  payload: {
    currency?: string;
    account_kind?: string;
    bank_name: string;
    account_name: string;
    account_number: string;
    swift_bic_code?: string;
    custodian_id?: string;
    is_primary?: boolean;
    opened_on: string;
    notes?: string;
  },
) {
  return api.post<PortfolioCashAccount>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashAccounts.create(portfolioID)),
    payload,
  );
}

/** PATCH /api/cash-accounts/{id}
 *
 *  The account number is not amendable: a number typed wrong is a different
 *  account, closed and replaced, so the movements that named the wrong one
 *  still point at what they were told at the time. */
export function updateCashAccount(
  id: string,
  payload: {
    bank_name?: string;
    account_name?: string;
    swift_bic_code?: string;
    custodian_id?: string;
    notes?: string;
    is_primary?: boolean;
    closed_on?: string;
  },
) {
  return api.patch<PortfolioCashAccount>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashAccounts.update(id)),
    payload,
  );
}

/** GET /api/cash-accounts/{id}/number
 *
 *  The only route to the full account number. Its own permission, and every
 *  read is written to the audit trail against whoever made it — so call it
 *  when somebody asks to see the number, never to populate a list. */
export function revealCashAccountNumber(id: string) {
  return api.get<{ account_number: string }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cashAccounts.revealNumber(id)),
  );
}

/* ---- Expected income ---------------------------------------------------
   When the book's profit is next due. Derived from each placement's own
   schedule by the backend, so this calendar and a placement's own schedule
   cannot disagree — see services/expected_income.go. */

/** GET /api/ledger/expected-income */
export function fetchExpectedIncome(filters: {
  from?: string;
  to?: string;
  eventType?: IncomeEventType;
  assetClass?: string;
  portfolioID?: string;
  includeSettled?: boolean;
} = {}) {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.eventType) query.set("event_type", filters.eventType);
  if (filters.assetClass) query.set("asset_class", filters.assetClass);
  if (filters.portfolioID) query.set("portfolio_id", filters.portfolioID);
  if (filters.includeSettled) query.set("include_settled", "true");
  return api.get<ExpectedIncomeCalendar>(
    APP_ROUTES.proxy(BACKEND_ROUTES.ledger.expectedIncome(query.toString())),
  );
}

/** POST /api/ledger/expected-income/rebuild
 *
 *  Re-derives the forecast from every open placement. Writes a forecast and
 *  nothing else — no money moves — and a row anyone has already confirmed or
 *  matched is left alone, so this is safe to run as often as it is useful. */
export function rebuildExpectedIncome(asOf?: string) {
  return api.post<ExpectedIncomeForecastResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.ledger.rebuildExpectedIncome),
    asOf ? { as_of: asOf } : {},
  );
}
