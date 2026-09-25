import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  Eligibility,
  FinancialFiguresPayload,
  FinancialCheck,
  FinancialQueueRow,
  FinancialRiskView,
  KycException,
  LimitUpdatePayload,
  PublishRiskAppetitePayload,
  RiskAppetiteLimit,
  RiskAppetiteVersion,
  RiskAppetiteView,
  RiskLimitStatus,
  RiskMeasurement,
  ScreeningFindingsPayload,
  ScreeningQueueRow,
  ScreeningRecord,
  ScreeningView,
} from "@/lib/types";

/**
 * The two risk assessments and the register that sets their thresholds.
 *
 * Compliance risk is screened in the provider portal and recorded here, so
 * every call below writes down what a person found rather than calling a
 * screening API. Financial risk is prepared by the Accountant and reviewed by
 * the Finance Manager — two people, enforced on identity, not permission.
 */

/* ---- The Board risk appetite register ---- */

/** GET /api/risk-appetite?version=current|draft|<id> */
export function getRiskAppetite(selector: "current" | "draft" | string = "current") {
  const suffix = selector === "current" ? "" : `?version=${encodeURIComponent(selector)}`;
  return api.get<RiskAppetiteView>(APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.current) + suffix);
}

/** GET /api/risk-appetite/versions */
export function listRiskAppetiteVersions() {
  return api.get<RiskAppetiteVersion[]>(APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.versions));
}

/** GET /api/risk-appetite/dashboard — every limit with where it stands. */
export function getRiskAppetiteDashboard() {
  return api.get<RiskLimitStatus[]>(APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.dashboard));
}

/**
 * POST /api/risk-appetite/draft — opens an editable copy of the published
 * version. The published figures the gates read are never edited in place.
 */
export function startRiskAppetiteDraft() {
  return api.post<RiskAppetiteView>(APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.startDraft));
}

/** PATCH /api/risk-appetite/limits/{id} — one limit of the open draft. */
export function updateRiskLimit(limitID: string, payload: LimitUpdatePayload) {
  return api.patch<RiskAppetiteLimit>(
    APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.updateLimit(limitID)),
    payload,
  );
}

/** POST /api/risk-appetite/versions/{id}/publish — needs the Board minute. */
export function publishRiskAppetite(versionID: string, payload: PublishRiskAppetitePayload) {
  return api.post<RiskAppetiteView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.publish(versionID)),
    payload,
  );
}

/** POST /api/risk-appetite/measurements — record where a limit stands today. */
export function recordMeasurement(payload: {
  limit_code: string;
  as_of?: string;
  measured_value: number;
  note?: string;
}) {
  return api.post<RiskMeasurement>(
    APP_ROUTES.proxy(BACKEND_ROUTES.riskAppetite.recordMeasurement),
    payload,
  );
}

/* ---- Compliance risk ---- */

/** GET /api/risk/compliance-queue?state= */
export function getComplianceQueue(state?: string) {
  const suffix = state ? `?state=${encodeURIComponent(state)}` : "";
  return api.get<ScreeningQueueRow[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.risk.complianceQueue) + suffix,
  );
}

/** GET /api/clients/{id}/screenings */
export function listClientScreenings(clientID: string) {
  return api.get<ScreeningRecord[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.screenings.forClient(clientID)),
  );
}

/**
 * POST /api/clients/{id}/screenings — opens a record and returns the subject
 * sheet: the entity and every director, with what to key into the portal.
 */
export function startScreening(clientID: string) {
  return api.post<ScreeningView>(APP_ROUTES.proxy(BACKEND_ROUTES.screenings.start(clientID)));
}

/** GET /api/screenings/{id} */
export function getScreening(screeningID: string) {
  return api.get<ScreeningView>(APP_ROUTES.proxy(BACKEND_ROUTES.screenings.detail(screeningID)));
}

/** PUT /api/screenings/{id}/findings — what the portal returned. */
export function recordScreeningFindings(screeningID: string, payload: ScreeningFindingsPayload) {
  return api.put<ScreeningView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.screenings.findings(screeningID)),
    payload,
  );
}

/** POST /api/screenings/{id}/complete — refused until the PDF is attached. */
export function completeScreening(screeningID: string) {
  return api.post<ScreeningView>(APP_ROUTES.proxy(BACKEND_ROUTES.screenings.complete(screeningID)));
}

/** POST /api/screenings/{id}/decision — clear, escalate or decline. */
export function decideScreening(
  screeningID: string,
  payload: { decision: "CLEARED" | "ESCALATED" | "DECLINED"; note?: string },
) {
  return api.post<ScreeningView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.screenings.decision(screeningID)),
    payload,
  );
}

/** POST /api/screenings/{id}/evidence (multipart) — the portal report or a capture. */
export function uploadScreeningEvidence(
  screeningID: string,
  file: File,
  kind: "REPORT" | "SCREENSHOT" = "REPORT",
  description?: string,
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("kind", kind);
  if (description) form.append("description", description);
  return api.upload<{ id: string; file_name: string }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.screenings.evidence(screeningID)),
    form,
  );
}

/**
 * POST /api/financial-risk/{id}/checks/{key}/evidence (multipart) — the copy
 * behind one checklist item: the audited accounts, the tax certificate, the
 * bank statements. Submitting refuses a critical item marked PASS with
 * nothing attached, so this is what clears that.
 */
export function uploadFinancialEvidence(assessmentID: string, key: string, file: File) {
  const form = new FormData();
  form.append("file", file, file.name);
  return api.upload<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.checkEvidence(assessmentID, key)),
    form,
  );
}

/** DELETE the copy filed against one checklist item, for one attached in error. */
export function removeFinancialEvidence(assessmentID: string, key: string) {
  return api.delete<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.checkEvidence(assessmentID, key)),
  );
}

export function financialEvidenceURL(assessmentID: string, key: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.checkEvidence(assessmentID, key));
}

export function screeningEvidenceURL(screeningID: string, evidenceID: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.screenings.evidenceDownload(screeningID, evidenceID));
}

/* ---- Financial risk ---- */

/** GET /api/risk/financial-queue?state= */
export function getFinancialQueue(state?: string) {
  const suffix = state ? `?state=${encodeURIComponent(state)}` : "";
  return api.get<FinancialQueueRow[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.risk.financialQueue) + suffix,
  );
}

/** GET /api/clients/{id}/financial-risk */
export function listClientFinancialRisk(clientID: string) {
  return api.get<FinancialRiskView[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.forClient(clientID)),
  );
}

/** POST /api/clients/{id}/financial-risk — opens a draft for a period. */
export function startFinancialRisk(
  clientID: string,
  payload: {
    period_from?: string;
    period_to?: string;
    placement_amount_ref?: number;
    currency?: string;
  },
) {
  return api.post<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.start(clientID)),
    payload,
  );
}

/** GET /api/financial-risk/{id} */
export function getFinancialRisk(assessmentID: string) {
  return api.get<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.detail(assessmentID)),
  );
}

/**
 * PUT /api/financial-risk/{id}/figures — the figures from the accounts. The
 * ratios, the auto-marked checks and the result are recomputed from them.
 */
export function updateFinancialFigures(assessmentID: string, payload: FinancialFiguresPayload) {
  return api.put<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.figures(assessmentID)),
    payload,
  );
}

/** PUT /api/financial-risk/{id}/checks — the items answered by hand. */
export function updateFinancialChecks(assessmentID: string, checks: Partial<FinancialCheck>[]) {
  return api.put<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.checks(assessmentID)),
    { checks },
  );
}

/** POST /api/financial-risk/{id}/submit — sends it to the Finance Manager. */
export function submitFinancialRisk(assessmentID: string) {
  return api.post<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.submit(assessmentID)),
  );
}

/** POST /api/financial-risk/{id}/review — refused for the preparer. */
export function reviewFinancialRisk(
  assessmentID: string,
  payload: { decision: "APPROVE" | "REJECT"; note?: string },
) {
  return api.post<FinancialRiskView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.financialRisk.review(assessmentID)),
    payload,
  );
}

/* ---- The gate and its override ---- */

/** GET /api/clients/{id}/eligibility?placement= */
export function getEligibility(clientID: string, placement?: number) {
  return api.get<Eligibility>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.eligibility(clientID, placement)),
  );
}

/** GET /api/kyc-exceptions?client_id=&status= */
export function listKycExceptions(filters: { client_id?: string; status?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.client_id) query.set("client_id", filters.client_id);
  if (filters.status) query.set("status", filters.status);
  const suffix = query.toString() ? `?${query}` : "";
  return api.get<KycException[]>(APP_ROUTES.proxy(BACKEND_ROUTES.kycExceptions.list) + suffix);
}

/**
 * POST /api/clients/{id}/kyc-exceptions — a time-boxed override for a new
 * client below the threshold. A historical client needs none.
 */
export function requestKycException(
  clientID: string,
  payload: { justification: string; risk_accepted: boolean },
) {
  return api.post<KycException>(
    APP_ROUTES.proxy(BACKEND_ROUTES.kycExceptions.request(clientID)),
    payload,
  );
}

export function approveKycException(exceptionID: string, note?: string) {
  return api.post<KycException>(APP_ROUTES.proxy(BACKEND_ROUTES.kycExceptions.approve(exceptionID)), {
    note,
  });
}

export function rejectKycException(exceptionID: string, reason: string) {
  return api.post<KycException>(APP_ROUTES.proxy(BACKEND_ROUTES.kycExceptions.reject(exceptionID)), {
    reason,
  });
}

/** The CEO or Finance Manager acknowledges what Compliance approved. */
export function acknowledgeKycException(exceptionID: string) {
  return api.post<KycException>(
    APP_ROUTES.proxy(BACKEND_ROUTES.kycExceptions.acknowledge(exceptionID)),
  );
}
