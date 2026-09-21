import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ClientBankAccount,
  ClientFormPayload,
  ClientProfile,
  KycDocumentChecklist,
  KycDocumentType,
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
  fields: { document_type: KycDocumentType; description?: string },
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("document_type", fields.document_type);
  if (fields.description) form.append("description", fields.description);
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

/** DELETE /api/clients/{id}/documents/{checklistID} — refused once verified. */
export function deleteKycDocument(clientID: string, checklistID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.document(clientID, checklistID)),
  );
}

export function verifyDocument(clientID: string, checklistID: string) {
  return api.post<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.verifyDocument(clientID, checklistID)),
  );
}
