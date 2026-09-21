import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ClientBankAccount,
  ClientFormPayload,
  ClientProfile,
  KycDocumentChecklist,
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

export function addDocument(
  clientID: string,
  payload: { document_type: string; document_url?: string },
) {
  return api.post<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.documents(clientID)),
    payload,
  );
}

export function verifyDocument(clientID: string, checklistID: string) {
  return api.post<KycDocumentChecklist>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.verifyDocument(clientID, checklistID)),
  );
}
