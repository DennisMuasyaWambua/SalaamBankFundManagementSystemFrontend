import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { CMAReport, CMAReportLine, CMAReportView } from "@/lib/types";

/**
 * The CMA Risk-Based Capital Adequacy return: SIBK's own corporate financial
 * statements and the capital-adequacy checks the regulator reads off them.
 * Finance drafts a period, edits its lines, and the approver — never the
 * preparer — signs it off; either can then export it in the firm's own
 * template layout.
 */

/** GET /api/reports/cma */
export function listCMAReports() {
  return api.get<CMAReport[]>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.list));
}

/** GET /api/reports/cma/{id} — the figures and, where one exists, the prior period's own. */
export function getCMAReport(id: string) {
  return api.get<CMAReportView>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.detail(id)));
}

/** POST /api/reports/cma — opens a draft, carrying forward share capital and
 *  retained earnings from the period before it. */
export function createCMAReport(payload: {
  period_end: string;
  share_capital?: number;
  prepared_by_title?: string;
}) {
  return api.post<CMAReport>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.create), payload);
}

export interface CMAReportLineInput {
  section: CMAReportLine["section"];
  label: string;
  amount: number;
}

/** PUT /api/reports/cma/{id} — refused once the report is approved. */
export function updateCMAReport(
  id: string,
  payload: {
    share_capital?: number;
    opening_retained_earnings?: number;
    lines?: CMAReportLineInput[];
  },
) {
  return api.put<CMAReport>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.update(id)), payload);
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
