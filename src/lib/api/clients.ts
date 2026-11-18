import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ClientBankAccount,
  ClientFormPayload,
  ClientKyc,
  ClientProfile,
  KycAlert,
  KycDocumentChecklist,
  KycDocumentType,
  KycMonitorRow,
  KycSweepSummary,
  OnboardingDecision,
  OrderDocument,
  RiskDecision,
} from "@/lib/types";

/** POST /api/clients — the whole onboarding form in one call. */
export function createClient(payload: ClientFormPayload & { client_type: ClientFormPayload["client_type"] }) {
  return api.post<ClientProfile>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.create), payload);
}

/** PATCH /api/clients/{id} — same shape; fields left out keep their value. */
export function updateClient(clientID: string, payload: ClientFormPayload) {
  return api.patch<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.update(clientID)),
    payload,
  );
}

/**
 * DELETE /api/clients/{id} — only a client that never came to anything: not
 * approved, no portfolio, no compliance or financial record, no verified
 * document. Everything else is refused; suspend or reject it instead.
 */
export function deleteClient(clientID: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.update(clientID)));
}

/* ---- The onboarding process ---- */

/**
 * POST /api/clients/{id}/onboarding/submit — the onboarding clerk hands a
 * captured file to the risk desk. Refused while the documents are incomplete,
 * which is what keeps the file with the clerk until it is ready. Submitting
 * scores the client's AML assessment and notifies the risk officer.
 */
export function submitClientOnboarding(clientID: string) {
  return api.post<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.onboardingSubmit(clientID)),
    {},
  );
}

/**
 * POST /api/clients/{id}/onboarding/risk-decision — the risk officer's
 * verdict on the AML/CFT/CPF score in front of them. Approving hands the file
 * to legal and notifies them; rejecting ends the onboarding.
 */
export function decideClientRisk(
  clientID: string,
  payload: { decision: RiskDecision; note?: string },
) {
  return api.post<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.onboardingRiskDecision(clientID)),
    payload,
  );
}

/**
 * POST /api/clients/{id}/onboarding/decision — legal's decision: approve the
 * file, send it back to be put right, or decline the client. Legal's approval
 * is the move that puts the client on the books.
 */
export function decideClientOnboarding(
  clientID: string,
  payload: { decision: OnboardingDecision; note?: string },
) {
  return api.post<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.onboardingDecision(clientID)),
    payload,
  );
}

/**
 * POST /api/clients/{id}/onboarding/agreement — finance records the executed
 * client agreement and the customer mandate against an approved file.
 */
export function recordClientAgreement(
  clientID: string,
  payload: {
    agreement_reference: string;
    agreement_signatory: string;
    agreement_executed_on: string;
    mandate_reference: string;
    mandate_recorded_on?: string;
  },
) {
  return api.post<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.onboardingAgreement(clientID)),
    payload,
  );
}

/** GET /api/clients/{id}/agreement-documents — the signed copies on file. */
export function listAgreementDocuments(clientID: string) {
  return api.get<OrderDocument[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.agreementDocuments(clientID)),
  );
}

/**
 * POST /api/clients/{id}/agreement-documents — files a scanned copy of the
 * signed client agreement or the customer mandate.
 */
export function uploadAgreementDocument(
  clientID: string,
  file: File,
  category: "Client Agreement" | "Customer Mandate",
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("category", category);
  return api.upload<OrderDocument>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.agreementDocuments(clientID)),
    form,
  );
}

/** DELETE /api/clients/{id}/agreement-documents/{documentID} */
export function deleteAgreementDocument(clientID: string, documentID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.agreementDocument(clientID, documentID)),
  );
}

/**
 * POST /api/clients/{id}/onboarding/activate — finance puts an approved
 * client with an executed agreement on the books. The one move that makes a
 * client ACTIVE.
 */
export function activateClientOnboarding(clientID: string) {
  return api.post<ClientProfile>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.onboardingActivate(clientID)),
    {},
  );
}

export function addBankAccount(
  clientID: string,
  payload: {
    bank_name: string;
    account_name: string;
    account_number: string;
    swift_bic_code?: string;
    is_primary?: boolean;
  },
) {
  return api.post<ClientBankAccount>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.bankAccounts(clientID)),
    payload,
  );
}

/** GET /api/clients/{id}/documents — the Part D checklist with the copy on file. */
export function listKycDocuments(clientID: string) {
  return api.get<KycDocumentChecklist[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.documents(clientID)),
  );
}

/**
 * POST /api/clients/{id}/documents (multipart) — files a copy of a checklist
 * document. `description` names the director for a director's ID, or says
 * what an "Other" document is.
 */
export function uploadKycDocument(
  clientID: string,
  file: File,
  fields: { document_type: KycDocumentType; description?: string; expires_at?: string },
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("document_type", fields.document_type);
  if (fields.description) form.append("description", fields.description);
  if (fields.expires_at) form.append("expires_at", fields.expires_at);
  return api.upload<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.documents(clientID)),
    form,
  );
}

/** POST /api/clients/{id}/documents (JSON) — records a copy held elsewhere, by link. */
export function addDocument(
  clientID: string,
  payload: { document_type: KycDocumentType; description?: string; document_url?: string },
) {
  return api.post<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.documents(clientID)),
    payload,
  );
}

/** PATCH /api/clients/{id}/documents/{checklistID} — correct expiry ("none" clears) or description. */
export function updateKycDocument(
  clientID: string,
  checklistID: string,
  payload: { description?: string; expires_at?: string },
) {
  return api.patch<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.document(clientID, checklistID)),
    payload,
  );
}

/** DELETE /api/clients/{id}/documents/{checklistID} — refused once verified. */
export function deleteKycDocument(clientID: string, checklistID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.document(clientID, checklistID)),
  );
}

/** GET /api/clients/{id}/kyc — the file scored against the checklist, with open alerts. */
export function getClientKyc(clientID: string) {
  return api.get<ClientKyc>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.kyc(clientID)));
}

/** GET /api/kyc/monitor */
export function getKycMonitor(filters: { source?: string; status?: string } = {}) {
  const query = new URLSearchParams();
  if (filters.source) query.set("source", filters.source);
  if (filters.status) query.set("status", filters.status);
  const suffix = query.toString() ? `?${query}` : "";
  return api.get<KycMonitorRow[]>(APP_ROUTES.proxy(BACKEND_ROUTES.kyc.monitor) + suffix);
}

/** GET /api/kyc/alerts */
export function listKycAlerts(filters: { client_id?: string; include_resolved?: boolean } = {}) {
  const query = new URLSearchParams();
  if (filters.client_id) query.set("client_id", filters.client_id);
  if (filters.include_resolved) query.set("include_resolved", "true");
  const suffix = query.toString() ? `?${query}` : "";
  return api.get<KycAlert[]>(APP_ROUTES.proxy(BACKEND_ROUTES.kyc.alerts) + suffix);
}

/** POST /api/kyc/alerts/run — run the daily sweep now. */
export function runKycSweep() {
  return api.post<KycSweepSummary>(APP_ROUTES.proxy(BACKEND_ROUTES.kyc.runSweep));
}

export function verifyDocument(clientID: string, checklistID: string) {
  return api.post<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.verifyDocument(clientID, checklistID)),
  );
}
