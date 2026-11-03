import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  BusinessCalendar,
  Issuer,
  Security,
  SettlementCycle,
  SettlementRule,
} from "@/lib/types";

/**
 * The security master, the issuer register and the business calendar.
 *
 * The master is what every later phase reads: a price belongs to a security,
 * an accrual needs its terms, issuer concentration needs its issuer, and the
 * Licensing Regs 2025 reg 39 related-party cap is measured off the issuer
 * flag. Until this existed, `Order.InstrumentID` was free text and none of
 * those had anything to hang off — docs/GAP_ANALYSIS.md §3.1.
 *
 * Two rules are the server's and cannot be worked around from here: an
 * instrument is not tradeable until the firm approves it into the universe,
 * and whoever added it cannot be the one who approves it.
 */

/* ---- Securities -------------------------------------------------------- */

/** GET /api/securities */
export function listSecurities(params?: {
  status?: string;
  assetClass?: string;
  issuerId?: string;
  search?: string;
  tradeableOnly?: boolean;
}) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.assetClass) query.set("asset_class", params.assetClass);
  if (params?.issuerId) query.set("issuer_id", params.issuerId);
  if (params?.search) query.set("q", params.search);
  if (params?.tradeableOnly) query.set("tradeable", "true");
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<Security[]>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.list) + suffix);
}

/** GET /api/securities/{id} */
export function getSecurity(id: string) {
  return api.get<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.detail(id)));
}

export interface SecurityPayload {
  code: string;
  isin?: string;
  name: string;
  issuer_id: string;
  asset_class_code: string;
  instrument_type: string;
  market_code?: string;
  currency: string;
  face_value?: number | null;
  profit_rate_pct?: number | null;
  distribution_frequency?: number | null;
  first_distribution_date?: string;
  maturity_date?: string;
  day_count_convention?: string;
  withholding_rate_pct?: number;
  price_quotation?: string;
  ifrs_classification?: string;
  shariah_status?: string;
  shariah_note?: string;
}

/** POST /api/securities — opens PENDING however complete the submission is.
 *  An instrument that arrived approved because its paperwork was tidy would
 *  make the approval rule decorative. */
export function createSecurity(payload: SecurityPayload) {
  return api.post<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.create), payload);
}

/** PATCH /api/securities/{id} — amending the terms of an approved instrument
 *  returns it for approval: the approval on file was given for the old terms. */
export function updateSecurity(id: string, payload: SecurityPayload) {
  return api.patch<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.update(id)), payload);
}

/** POST /api/securities/{id}/approve — refused for whoever added it. */
export function approveSecurity(id: string, note?: string) {
  return api.post<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.approve(id)), { note });
}

/** POST /api/securities/{id}/suspend — stops new trades; holdings untouched. */
export function suspendSecurity(id: string, note: string) {
  return api.post<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.suspend(id)), { note });
}

/** POST /api/securities/{id}/retire — matured, redeemed or sold down. Never
 *  deleted: a past holding, price and trade all name it. */
export function retireSecurity(id: string, note: string) {
  return api.post<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.retire(id)), { note });
}

/** POST /api/securities/{id}/shariah — the Shariah desk's own gate, which
 *  excluding immediately suspends trading without retiring the instrument. */
export function setShariahStatus(id: string, status: string, note?: string) {
  return api.post<Security>(APP_ROUTES.proxy(BACKEND_ROUTES.securities.shariah(id)), {
    status,
    note,
  });
}

/* ---- Issuers ----------------------------------------------------------- */

/** GET /api/issuers */
export function listIssuers() {
  return api.get<Issuer[]>(APP_ROUTES.proxy(BACKEND_ROUTES.issuers.list));
}

/** POST /api/issuers — a related-party flag needs a note saying how, because
 *  reg 39's 10% cap is measured off it. */
export function createIssuer(payload: {
  name: string;
  lei?: string;
  country_code?: string;
  sector?: string;
  is_related_party?: boolean;
  related_party_note?: string;
}) {
  return api.post<Issuer>(APP_ROUTES.proxy(BACKEND_ROUTES.issuers.create), payload);
}

/** PATCH /api/issuers/{id} — the related-party flag is audited with its old
 *  and new value either way it moves. */
export function updateIssuer(
  id: string,
  payload: {
    name?: string;
    lei?: string;
    country_code?: string;
    sector?: string;
    is_related_party?: boolean;
    related_party_note?: string;
    active?: boolean;
  },
) {
  return api.patch<Issuer>(APP_ROUTES.proxy(BACKEND_ROUTES.issuers.update(id)), payload);
}

/* ---- Business calendar ------------------------------------------------- */

/** GET /api/calendars/{code} */
export function getBusinessCalendar(code = "KE") {
  return api.get<BusinessCalendar>(APP_ROUTES.proxy(BACKEND_ROUTES.calendars.detail(code)));
}

/** POST /api/calendars/{code}/holidays — the Eids are declared by sighting
 *  and the gazette can land after the day it declares, so a past date is
 *  accepted and audited as having moved settlement dates. */
export function addHoliday(
  code: string,
  payload: { holiday_date: string; description: string; gazetted?: boolean },
) {
  return api.post<BusinessCalendar>(
    APP_ROUTES.proxy(BACKEND_ROUTES.calendars.holidays(code)),
    payload,
  );
}

/** DELETE /api/calendars/{code}/holidays/{date} */
export function removeHoliday(code: string, date: string) {
  return api.delete<BusinessCalendar>(
    APP_ROUTES.proxy(BACKEND_ROUTES.calendars.removeHoliday(code, date)),
  );
}

/** POST /api/settlement-rules — a new cycle supersedes rather than edits, so
 *  a trade dated before the change still produces the date it settled on. */
export function setSettlementRule(payload: {
  asset_class_code: string;
  market_code?: string;
  settlement_days: number;
  calendar_code?: string;
  effective_from?: string;
  notes?: string;
}) {
  return api.post<SettlementRule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.calendars.settlementRules),
    payload,
  );
}

/** GET /api/settlement-date — the business-day walk, done once on the server
 *  so no client reimplements it. */
export function getSettlementDate(params: {
  assetClass: string;
  market?: string;
  tradeDate?: string;
}) {
  const query = new URLSearchParams({ asset_class: params.assetClass });
  if (params.market) query.set("market", params.market);
  if (params.tradeDate) query.set("trade_date", params.tradeDate);
  return api.get<SettlementCycle>(
    `${APP_ROUTES.proxy(BACKEND_ROUTES.calendars.settlementDate)}?${query.toString()}`,
  );
}
