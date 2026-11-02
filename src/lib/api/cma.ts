import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { CMAReport, CMAReportView } from "@/lib/types";

/**
 * The CMA Risk-Based Capital Adequacy return: SIBK's own corporate financial
 * statements and the capital-adequacy checks the regulator reads off them.
 * Finance opens a period, the system states every figure on it, and the
 * approver — never the preparer — signs it off; either can then export it in
 * the firm's own template layout. No figure on the return is editable: there
 * is deliberately no update endpoint to call.
 */

/** GET /api/reports/cma */
export function listCMAReports() {
  return api.get<CMAReport[]>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.list));
}

/** GET /api/reports/cma/{id} — the figures and, where one exists, the prior period's own. */
export function getCMAReport(id: string) {
  return api.get<CMAReportView>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.detail(id)));
}

/** POST /api/reports/cma — opens a draft. Every figure on it is stated by
 *  the system: the ledger for what it can source, 0 for what it cannot,
 *  paid-up capital from the limits register, and the retained-earnings
 *  opening balance from what the period before it closed at. The preparer is
 *  the Finance Manager by definition, so there is nothing to send but the
 *  period: the server ignores any prepared_by_title it is given. */
export function createCMAReport(payload: { period_end: string }) {
  return api.post<CMAReport>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.create), payload);
}

/** POST /api/reports/cma/{id}/approve — the preparer may not approve their own draft. */
export function approveCMAReport(
  id: string,
  payload: { approved_by_name?: string; approved_by_title?: string },
) {
  return api.post<CMAReport>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.approve(id)), payload);
}

/** POST /api/reports/cma/{id}/reopen — returns an approved period to draft
 *  so a mistake can be corrected before it is resubmitted. */
export function reopenCMAReport(id: string) {
  return api.post<CMAReport>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.reopen(id)), {});
}

export function cmaReportExportURL(id: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.cma.export(id));
}
