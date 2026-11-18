import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  CMACalendarRebuildResult,
  CMAReport,
  CMAReportView,
  CMAReturnLine,
  CMAReturnsCalendar,
  CMAReturnType,
} from "@/lib/types";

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

/* ---- The returns calendar -----------------------------------------------
   Licensing Regulations 2025 reg 40. Capital Adequacy's own status tracks
   the CMAReport above automatically; the other five return types move
   through start/submit/sign-off below. */

/** GET /api/reports/cma/calendar/return-types */
export function listCMAReturnTypes() {
  return api.get<CMAReturnType[]>(APP_ROUTES.proxy(BACKEND_ROUTES.cma.returnTypes));
}

/** GET /api/reports/cma/calendar */
export function fetchCMAReturnsCalendar(filters: {
  from?: string;
  to?: string;
  returnTypeCode?: string;
  includeSubmitted?: boolean;
} = {}) {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.returnTypeCode) query.set("return_type_code", filters.returnTypeCode);
  if (filters.includeSubmitted) query.set("include_submitted", "true");
  return api.get<CMAReturnsCalendar>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.calendar(query.toString())),
  );
}

/** POST /api/reports/cma/calendar/rebuild — generates every obligation due
 *  to exist and links Capital Adequacy's to whatever report now covers its
 *  period. Writes a schedule and nothing else; safe to run as often as is
 *  useful. */
export function rebuildCMAReturnsCalendar() {
  return api.post<CMACalendarRebuildResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.rebuildCalendar),
    {},
  );
}

/** POST /api/reports/cma/calendar/{id}/owner */
export function setCMAReturnOwner(obligationID: string, ownerUserID: number) {
  return api.post<CMAReturnLine>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.setReturnOwner(obligationID)),
    { owner_user_id: ownerUserID },
  );
}

/** POST /api/reports/cma/calendar/{id}/start — moves a non-Capital-Adequacy
 *  obligation off NOT_STARTED. Capital Adequacy's own status follows its
 *  report instead. */
export function startCMAReturn(obligationID: string) {
  return api.post<CMAReturnLine>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.startReturn(obligationID)),
    {},
  );
}

/** POST /api/reports/cma/calendar/{id}/submit — records that a return has
 *  gone out. The advice, not something this system observed. */
export function submitCMAReturn(
  obligationID: string,
  payload: { submitted_on: string; reference?: string; note?: string },
) {
  return api.post<CMAReturnLine>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.submitReturn(obligationID)),
    payload,
  );
}

/** POST /api/reports/cma/calendar/{id}/sign-off — the one signature the
 *  five return types besides Capital Adequacy get. Whoever submitted a
 *  return cannot also sign it off. */
export function signOffCMAReturn(obligationID: string) {
  return api.post<CMAReturnLine>(
    APP_ROUTES.proxy(BACKEND_ROUTES.cma.signOffReturn(obligationID)),
    {},
  );
}
