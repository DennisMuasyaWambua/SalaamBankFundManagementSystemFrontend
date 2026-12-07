import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  AllocationLineInput,
  AllocationPayload,
  AssetClass,
  AssetClassPayload,
  AssetClassProfitShare,
  AssetClassRegister,
  Fund,
  FundHoldingsReport,
  FundPayload,
  FundValuation,
  FundView,
  FundClassPayload,
  FundClient,
  FundHolding,
  HoldingPayload,
  ImportSummary,
  IPSDocument,
  IPSRulePayload,
  NewPortfolioPayload,
  PortfolioAllocationVersion,
  PortfolioResult,
  PortfolioSummary,
  PortfolioUpdatePayload,
  StartedValuation,
} from "@/lib/types";

/**
 * The investment universe, the policy that bands it, the portfolios placed
 * against it and the funds that hold it.
 *
 * A holding earns a profit rate, never interest: the fund is Shariah
 * compliant, and the field names carry that through from the backend to the
 * holdings report.
 */

/* ---- The firm investment universe ---- */

/**
 * GET /api/asset-classes?include_inactive=
 *
 * Answers with the universe *and* its feasibility, because whether the bands
 * can reach 100% is a property of the set rather than of any one class.
 */
export function listAssetClasses(includeInactive = false) {
  const suffix = includeInactive ? "?include_inactive=true" : "";
  return api.get<AssetClassRegister>(APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.list) + suffix);
}

/** POST /api/asset-classes */
export function createAssetClass(payload: AssetClassPayload) {
  return api.post<AssetClass>(APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.create), payload);
}

/** PATCH /api/asset-classes/{id} */
export function updateAssetClass(classID: string, payload: AssetClassPayload) {
  return api.patch<AssetClass>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.update(classID)),
    payload,
  );
}

/**
 * One class's default client/firm split, from a given month onward — never
 * edited in place, only ever proposed and approved. Pass an asset class name
 * to read just its history, or omit it to read every class's at once.
 */
export function listAssetClassProfitShares(assetClass?: string) {
  const suffix = assetClass ? `?asset_class=${encodeURIComponent(assetClass)}` : "";
  return api.get<AssetClassProfitShare[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.profitShare) + suffix,
  );
}

/** POST /api/asset-classes/profit-share */
export function proposeAssetClassProfitShare(input: {
  asset_class: string;
  client_share_pct: number;
  effective_from: string;
  notes?: string;
}) {
  return api.post<AssetClassProfitShare>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.profitShare),
    input,
  );
}

/** POST /api/asset-classes/profit-share/{id}/approve */
export function approveAssetClassProfitShare(id: string) {
  return api.post<AssetClassProfitShare>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.approveProfitShare(id)),
  );
}

/** POST /api/asset-classes/profit-share/{id}/reject */
export function rejectAssetClassProfitShare(id: string, reason: string) {
  return api.post<AssetClassProfitShare>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.rejectProfitShare(id)),
    { reason },
  );
}

/* ---- The Investment Policy Statement register ---- */

/** GET /api/ips?scope=&portfolio_id= */
export function listIPS(filters: { scope?: string; portfolio_id?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.scope) query.set("scope", filters.scope);
  if (filters.portfolio_id) query.set("portfolio_id", filters.portfolio_id);
  const suffix = query.toString() ? `?${query}` : "";
  return api.get<IPSDocument[]>(APP_ROUTES.proxy(BACKEND_ROUTES.ips.list) + suffix);
}

/** GET /api/ips/{id} */
export function getIPS(ipsID: string) {
  return api.get<IPSDocument>(APP_ROUTES.proxy(BACKEND_ROUTES.ips.detail(ipsID)));
}

/**
 * POST /api/ips (multipart) — files a policy document as a new draft. It
 * starts from the bands of the version it supersedes, so an editor amends
 * what is in force rather than starting blank.
 */
export function uploadIPS(
  file: File,
  fields: {
    scope: "FIRM" | "FUND" | "PORTFOLIO";
    portfolio_id?: string;
    fund_id?: string;
    title: string;
    change_summary?: string;
  },
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("scope", fields.scope);
  form.append("title", fields.title);
  if (fields.portfolio_id) form.append("portfolio_id", fields.portfolio_id);
  if (fields.fund_id) form.append("fund_id", fields.fund_id);
  if (fields.change_summary) form.append("change_summary", fields.change_summary);
  return api.upload<IPSDocument>(APP_ROUTES.proxy(BACKEND_ROUTES.ips.upload), form);
}

/** PUT /api/ips/{id}/rules — the bands, on a draft only. */
export function setIPSRules(ipsID: string, rules: IPSRulePayload[]) {
  return api.put<IPSDocument>(APP_ROUTES.proxy(BACKEND_ROUTES.ips.rules(ipsID)), { rules });
}

/** POST /api/ips/{id}/publish — the uploader may not be the publisher. */
export function publishIPS(ipsID: string, payload: { effective_from?: string; change_summary?: string }) {
  return api.post<IPSDocument>(APP_ROUTES.proxy(BACKEND_ROUTES.ips.publish(ipsID)), payload);
}

export function ipsPreviewURL(ipsID: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.ips.preview(ipsID));
}

export function ipsDownloadURL(ipsID: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.ips.download(ipsID));
}

/* ---- Portfolios ---- */

/**
 * POST /api/portfolios — the creation wizard in one call. The eligibility
 * gate is re-run server-side, so a portfolio the client cannot yet hold comes
 * back pending rather than active.
 */
export function createPortfolio(payload: NewPortfolioPayload) {
  return api.post<PortfolioResult>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.create), payload);
}

/** POST /api/portfolios/{id}/activate — what admits client money. */
export function activatePortfolio(portfolioID: string) {
  return api.post<PortfolioResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.activate(portfolioID)),
  );
}

/**
 * PATCH /api/portfolios/{id} — the descriptive and administrative fields of a
 * portfolio already opened. A blank field is left alone; name a field in
 * `clear` to empty it instead. Currency and placement_amount are refused once
 * an allocation is saved or an order raised.
 */
export function updatePortfolio(portfolioID: string, payload: PortfolioUpdatePayload) {
  return api.patch<PortfolioSummary>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.update(portfolioID)),
    payload,
  );
}

/**
 * DELETE /api/portfolios/{id} — for one raised in error.
 *
 * Refused where the portfolio carries an order, a posting, a place in a fund
 * or a balance: a portfolio with a record is closed, never deleted.
 */
export function deletePortfolio(portfolioID: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.remove(portfolioID)));
}

/** PATCH /api/portfolios/{id}/status */
export function setPortfolioStatus(portfolioID: string, status: string, note?: string) {
  return api.patch<PortfolioResult>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.status(portfolioID)), {
    status,
    note,
  });
}

/**
 * PATCH /api/portfolios/{id}/auto-profit — opts this one portfolio in or out
 * of the daily automatic profit monitor, independent of the firm-wide
 * switch on the Administration screen. Turning it off is the usual move
 * right after a cutover, so its placements can be stepped through by hand
 * (Accrue, then Receive) instead of the monitor racing ahead.
 */
export function setPortfolioAutoProfit(portfolioID: string, enabled: boolean) {
  return api.patch<PortfolioResult>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.autoProfit(portfolioID)), {
    enabled,
  });
}

/** GET /api/portfolios/{id}/allocations */
export function listAllocations(portfolioID: string) {
  return api.get<PortfolioAllocationVersion[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.allocations(portfolioID)),
  );
}

/** POST /api/portfolios/{id}/allocations — a new version, validated on save. */
export function saveAllocation(portfolioID: string, payload: AllocationPayload) {
  return api.post<PortfolioAllocationVersion>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.saveAllocation(portfolioID)),
    payload,
  );
}

/** POST /api/portfolios/{id}/allocations/suggest — targets balanced to 100 %. */
export async function suggestAllocation(portfolioID: string) {
  const answer = await api.post<{ lines: AllocationLineInput[] }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.suggestAllocation(portfolioID)),
  );
  return answer.lines ?? [];
}

/** POST /api/portfolios/{id}/allocations/{versionID}/approve — partial sign-off. */
export function approveAllocation(portfolioID: string, versionID: string) {
  return api.post<PortfolioAllocationVersion>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.approveAllocation(portfolioID, versionID)),
  );
}

export function assignToPortfolio(portfolioID: string, payload: { user_id: number; role: string }) {
  return api.post<{ id: string }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.assignments(portfolioID)),
    payload,
  );
}

export function removeFromPortfolio(portfolioID: string, userID: number) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.unassign(portfolioID, userID)));
}

/* ---- Funds ---- */

/** GET /api/funds?status=&type= */
export function listFunds(filters: { status?: string; type?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.status) query.set("status", filters.status);
  if (filters.type) query.set("type", filters.type);
  const suffix = query.toString() ? `?${query}` : "";
  return api.get<FundView[]>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.list) + suffix);
}

/** GET /api/funds/{id} */
export function getFund(fundID: string) {
  return api.get<FundView>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.detail(fundID)));
}

/**
 * POST /api/funds — its permitted asset classes default to the firm universe,
 * or to the IPS bands where one is named, so it can take holdings at once.
 */
export function createFund(payload: FundPayload) {
  return api.post<Fund>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.create), payload);
}

/** PATCH /api/funds/{id} */
export function updateFund(fundID: string, payload: FundPayload) {
  return api.patch<Fund>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.update(fundID)), payload);
}

/**
 * POST /api/funds/{id}/clients — joining a fund is placing money, so the same
 * eligibility gate applies as to a portfolio.
 */
export function admitClientToFund(
  fundID: string,
  payload: { client_id: string; portfolio_id?: string; units?: number; joined_on?: string; notes?: string },
) {
  return api.post<FundClient>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.admitClient(fundID)), payload);
}

/** DELETE /api/funds/{id}/clients/{participationID}?exited_on= */
export function exitFundParticipation(fundID: string, participationID: string, exitedOn?: string) {
  const suffix = exitedOn ? `?exited_on=${encodeURIComponent(exitedOn)}` : "";
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.exitClient(fundID, participationID)) + suffix,
  );
}

/** PUT /api/funds/{id}/asset-classes — what the fund may hold. */
export function setFundAssetClasses(fundID: string, lines: FundClassPayload[]) {
  return api.put<FundView>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.assetClasses(fundID)), { lines });
}

/** GET /api/funds/{id}/valuations */
export function listFundValuations(fundID: string) {
  return api.get<FundValuation[]>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.valuations(fundID)));
}

/**
 * POST /api/funds/{id}/valuations — opens a draft for a date.
 *
 * carryForward seeds the draft with what the fund already holds. Finalising
 * writes the fund's AUM from the draft's holdings alone, so a draft opened
 * empty and finalised with one new security would drop the rest of the
 * position: carry forward whenever the intent is to add to a fund rather than
 * to restate it from a full custodian extract.
 */
export function startValuation(fundID: string, valuationDate: string, carryForward = false) {
  return api.post<StartedValuation>(APP_ROUTES.proxy(BACKEND_ROUTES.funds.valuations(fundID)), {
    valuation_date: valuationDate,
    carry_forward: carryForward,
  });
}

/** POST /api/funds/{id}/valuations/{valuationID}/holdings */
export function addHolding(fundID: string, valuationID: string, payload: HoldingPayload) {
  return api.post<FundHolding>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdings(fundID, valuationID)),
    payload,
  );
}

/**
 * POST /api/funds/{id}/valuations/{valuationID}/holdings/bulk — a statement
 * keyed row by row. Every line is checked before any is written, so a refused
 * line leaves nothing half-recorded; the summary names the lines it refused.
 */
export function addHoldings(fundID: string, valuationID: string, lines: HoldingPayload[]) {
  return api.post<ImportSummary>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdingsBulk(fundID, valuationID)),
    { lines },
  );
}

export function deleteHolding(fundID: string, valuationID: string, holdingID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.deleteHolding(fundID, valuationID, holdingID)),
  );
}

/**
 * POST /api/funds/{id}/valuations/{valuationID}/holdings/import (multipart) —
 * a custodian extract. A dry run validates every row and writes nothing.
 */
export function importHoldings(fundID: string, valuationID: string, file: File, dryRun = true) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("dry_run", dryRun ? "true" : "false");
  return api.upload<ImportSummary>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.importHoldings(fundID, valuationID)),
    form,
  );
}

/** POST /api/funds/{id}/valuations/{valuationID}/finalise — a final valuation is never edited. */
export function finaliseValuation(fundID: string, valuationID: string, unsettled = 0) {
  return api.post<FundHoldingsReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.finalise(fundID, valuationID)),
    { unsettled_creations_liquidations: unsettled },
  );
}

/** GET /api/funds/{id}/holdings?valuation_date= */
export function getFundHoldings(fundID: string, valuationDate?: string) {
  const suffix = valuationDate ? `?valuation_date=${encodeURIComponent(valuationDate)}` : "";
  return api.get<FundHoldingsReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdingsReport(fundID)) + suffix,
  );
}

export function fundHoldingsCSVURL(fundID: string, valuationDate?: string) {
  const suffix = valuationDate ? `?valuation_date=${encodeURIComponent(valuationDate)}` : "";
  return APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdingsCSV(fundID)) + suffix;
}

/**
 * The report as a workbook: the same region, class and security grouping with
 * its subtotals, written as numbers rather than text so the sheet can be
 * summed and charted.
 */
export function fundHoldingsExcelURL(fundID: string, valuationDate?: string) {
  const suffix = valuationDate ? `?valuation_date=${encodeURIComponent(valuationDate)}` : "";
  return APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdingsExcel(fundID)) + suffix;
}

/**
 * The report as a PDF, on the firm's letterhead and laid out the way the
 * custodian statement prints: the same figures as the workbook, from the same
 * report, so the two cannot disagree.
 */
export function fundHoldingsPDFURL(fundID: string, valuationDate?: string) {
  const suffix = valuationDate ? `?valuation_date=${encodeURIComponent(valuationDate)}` : "";
  return APP_ROUTES.proxy(BACKEND_ROUTES.funds.holdingsPDF(fundID)) + suffix;
}
