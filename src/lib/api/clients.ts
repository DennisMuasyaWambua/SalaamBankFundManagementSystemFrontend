import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { ClientProfile, CreateClientPayload } from "@/lib/types";

/** ListClientsHandler is still a stub, so an empty body is treated as no rows. */
export async function listClients(): Promise<ClientProfile[]> {
  const data = await api.get<ClientProfile[] | { clients?: ClientProfile[] } | undefined>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.list),
  );
  if (!data) return [];
  return Array.isArray(data) ? data : (data.clients ?? []);
}

export function createClient(payload: CreateClientPayload) {
  return api.post<{ message: string }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.clients.create),
    payload,
  );
}
