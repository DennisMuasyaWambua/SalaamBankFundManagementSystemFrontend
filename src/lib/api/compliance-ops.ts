import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  BankStatement,
  DayClosePreflight,
  DayCloseGateResult,
  DayLock,
  DayReopenRequest,
  MandateBreach,
  MandateEvaluation,
  MandateRule,
  MandateSweepReport,
  Reconciliation,
  ReconciliationBreak,
  SuitabilityOutcome,
  SuitabilityRule,
} from "@/lib/types";

/**
 * The day close, the trust reconciliation and the mandate rules — the three
 * controls that decide whether a day's figures are final.
 *
 * They are one module because they are one question. A day can be locked only
 * when the book proves out against the bank, every rule failure has been
 * looked at, and every portfolio has been valued on prices nobody has to
 * apologise for. Each of the three is a gate on the others.
 *
 * Four rules here are the server's and cannot be worked around from the
 * browser. A locked day refuses a backdated write — enforced by a database
 * trigger, not only by the service. Reopening one needs an approved request,
 * and the approval is consumed, so a second reopening costs a fresh one. A
 * trust reconciliation cannot be signed off by whoever prepared it. And
 * closing a break or reviewing a breach needs a written explanation.
 */

/* ---- The day close ----------------------------------------------------- */

/** GET /api/day-close?from=&to= — the lock calendar, newest first. */
export function getDayCloseCalendar(params?: { from?: string; to?: string }) {
  const query = new URLSearchParams();
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<DayLock[]>(APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.calendar) + suffix);
}

/** GET /api/day-close/{date} — one date's state. A date never closed reads as
 *  open rather than missing. */
export function getDayLock(date: string) {
  return api.get<DayLock>(APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.detail(date)));
}

/** GET /api/day-close/{date}/attempts — every gate result for the date, the
 *  newest attempt first. The failures are the record of the day having been
 *  closed properly. */
export function getDayCloseAttempts(date: string) {
  return api.get<DayCloseGateResult[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.attempts(date)),
  );
}

/** POST /api/day-close/{date}/preflight — every gate with its pass or fail,
 *  its count and its reason. Records the attempt, never the lock, so it is
 *  safe to run as often as anybody likes. */
export function runDayClosePreflight(date: string) {
  return api.post<DayClosePreflight>(
    APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.preflight(date)),
    {},
  );
}

/** POST /api/day-close/{date}/lock — 409 with the list of what is outstanding
 *  when a hard gate fails. */
export function lockDay(date: string) {
  return api.post<DayLock>(APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.lock(date)), {});
}

/** GET /api/day-close/reopen-requests?state= */
export function listDayReopenRequests(state?: string) {
  const suffix = state ? `?state=${encodeURIComponent(state)}` : "";
  return api.get<DayReopenRequest[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.reopenRequests) + suffix,
  );
}

/** POST /api/day-close/{date}/reopen-requests — records somebody asking. The
 *  day stays locked until a different person agrees. */
export function requestDayReopen(date: string, reason: string) {
  return api.post<DayReopenRequest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.requestReopen(date)),
    { reason },
  );
}

/** POST /api/day-close/reopen-requests/{id}/decide */
export function decideDayReopen(id: string, approve: boolean, note?: string) {
  return api.post<DayReopenRequest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.decideReopen(id)),
    { approve, note: note ?? "" },
  );
}

/** POST /api/day-close/{date}/reopen — consumes the approval, so a second
 *  reopening of the same day costs a fresh one. */
export function reopenDay(date: string, requestId: string) {
  return api.post<DayLock>(APP_ROUTES.proxy(BACKEND_ROUTES.dayClose.reopen(date)), {
    request_id: requestId,
  });
}

/* ---- Reconciliation ---------------------------------------------------- */

/** GET /api/reconciliation?type=&scope_ref=&as_of= */
export function listReconciliations(params?: {
  type?: string;
  scopeRef?: string;
  asOf?: string;
}) {
  const query = new URLSearchParams();
  if (params?.type) query.set("type", params.type);
  if (params?.scopeRef) query.set("scope_ref", params.scopeRef);
  if (params?.asOf) query.set("as_of", params.asOf);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<Reconciliation[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.list) + suffix,
  );
}

/** GET /api/reconciliation/{id} — with its breaks. */
export function getReconciliation(id: string) {
  return api.get<Reconciliation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.detail(id)),
  );
}

/** GET /api/reconciliation/statements?cash_account_id= */
export function listBankStatements(cashAccountId?: string) {
  const suffix = cashAccountId
    ? `?cash_account_id=${encodeURIComponent(cashAccountId)}`
    : "";
  return api.get<BankStatement[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.statements) + suffix,
  );
}

export interface StatementPayload {
  cash_account_id: string;
  statement_date: string;
  opening_balance: string;
  closing_balance: string;
  currency?: string;
  source?: string;
  lines: {
    line_no?: number;
    value_date: string;
    description: string;
    reference?: string;
    /** Signed, as the bank states it. */
    amount: string;
  }[];
}

/** POST /api/reconciliation/statements
 *
 *  Refused where the lines do not carry the statement from its opening
 *  balance to its closing one: a statement that does not add up was
 *  transcribed wrongly, and reconciling against it would produce breaks that
 *  are artefacts of the transcription. */
export function loadBankStatement(payload: StatementPayload) {
  return api.post<BankStatement>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.statements),
    payload,
  );
}

/** POST /api/reconciliation/cash/run — matches the statement against the
 *  ledger and opens a break for everything that does not agree. */
export function runCashReconciliation(cashAccountId: string, asOf: string) {
  return api.post<Reconciliation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.runCash),
    { cash_account_id: cashAccountId, as_of: asOf },
  );
}

/** POST /api/reconciliation/{id}/sign-off — refused to the preparer, and
 *  refused while a break is still open. */
export function signOffReconciliation(id: string) {
  return api.post<Reconciliation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.signOff(id)),
    {},
  );
}

/** GET /api/reconciliation/breaks?status=&reconciliation_id=
 *
 *  `status=OPEN_ANY` is the worklist: everything open or being investigated,
 *  oldest first. */
export function listBreaks(params?: { status?: string; reconciliationId?: string }) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.reconciliationId) query.set("reconciliation_id", params.reconciliationId);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<ReconciliationBreak[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.breaks) + suffix,
  );
}

/** POST /api/reconciliation/breaks/{id}/assign — a break with no owner is a
 *  break nobody is working. */
export function assignBreak(id: string, ownerUserId: number, status?: string) {
  return api.post<ReconciliationBreak>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.assignBreak(id)),
    { owner_user_id: ownerUserId, status: status ?? "INVESTIGATING" },
  );
}

/** POST /api/reconciliation/breaks/{id}/resolve — the note is required: a
 *  break closed as "fixed" explains nothing next year. */
export function resolveBreak(id: string, status: string, note: string) {
  return api.post<ReconciliationBreak>(
    APP_ROUTES.proxy(BACKEND_ROUTES.reconciliation.resolveBreak(id)),
    { status, note },
  );
}

/* ---- Mandate rules ----------------------------------------------------- */

/** GET /api/mandate-rules?scope=&portfolio_id=&include_expired= */
export function listMandateRules(params?: {
  scope?: string;
  portfolioId?: string;
  includeExpired?: boolean;
}) {
  const query = new URLSearchParams();
  if (params?.scope) query.set("scope", params.scope);
  if (params?.portfolioId) query.set("portfolio_id", params.portfolioId);
  if (params?.includeExpired) query.set("include_expired", "true");
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<MandateRule[]>(APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.list) + suffix);
}

export interface MandateRulePayload {
  scope: string;
  portfolio_id?: string;
  fund_id?: string;
  rule_type: string;
  measure: string;
  scope_key?: string;
  operator: string;
  threshold_min?: string;
  threshold_max?: string;
  limit_code?: string;
  severity?: string;
  applies_pre_trade?: boolean;
  applies_post_trade?: boolean;
  source_clause?: string;
  notes?: string;
  effective_from: string;
}

/** POST /api/mandate-rules — opens a rule and closes the one it replaces.
 *  Never an edit: a trade allowed last month was allowed under the rules in
 *  force then. */
export function setMandateRule(payload: MandateRulePayload) {
  return api.post<MandateRule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.create),
    payload,
  );
}

/** GET /api/portfolios/{id}/mandate?as_of= — every rule in force measured
 *  against what the portfolio actually holds. Raises nothing. */
export function evaluateMandate(portfolioId: string, asOf?: string) {
  const suffix = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return api.get<MandateEvaluation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.evaluate(portfolioId)) + suffix,
  );
}

/** POST /api/mandate-rules/sweep — run after the day's trading and after the
 *  valuation, because a percentage of NAV needs the NAV. One breach per rule,
 *  portfolio and date, so a repeat run raises nothing new. */
export function runMandateSweep(asOf: string, portfolioIds?: string[]) {
  return api.post<MandateSweepReport>(
    APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.sweep),
    { as_of: asOf, portfolio_ids: portfolioIds },
  );
}

/** GET /api/mandate-rules/breaches?status=&portfolio_id= */
export function listMandateBreaches(params?: { status?: string; portfolioId?: string }) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.portfolioId) query.set("portfolio_id", params.portfolioId);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<MandateBreach[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.breaches) + suffix,
  );
}

/** POST /api/mandate-rules/breaches/{id}/review — the judgement the day close
 *  waits for: corrected, or accepted with a reason. */
export function reviewMandateBreach(id: string, status: string, note: string) {
  return api.post<MandateBreach>(
    APP_ROUTES.proxy(BACKEND_ROUTES.mandateRules.reviewBreach(id)),
    { status, note },
  );
}

/* ---- The suitability matrix --------------------------------------------
   What a client of a given risk tolerance may be sold at all. Read by every
   pre-trade check (services/pre_trade.go), which is what actually enforces
   a cell — this is only where the rules are kept. */

/** GET /api/compliance/suitability-matrix */
export function listSuitabilityMatrix() {
  return api.get<SuitabilityRule[]>(APP_ROUTES.proxy(BACKEND_ROUTES.suitability.matrix));
}

/** PUT /api/compliance/suitability-matrix/{riskTolerance}/{instrumentType}
 *
 *  Audited with the old and new outcome: widening a cell from BLOCK to PASS
 *  is how an unsuitable instrument starts reaching clients it should not, so
 *  the change is recorded as a decision rather than a setting. */
export function setSuitabilityCell(
  riskTolerance: string,
  instrumentType: string,
  payload: { outcome: SuitabilityOutcome; notes?: string },
) {
  return api.put<SuitabilityRule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.suitability.cell(riskTolerance, instrumentType)),
    payload,
  );
}
