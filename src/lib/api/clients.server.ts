import "server-only";
import { BACKEND_URL, callBackend } from "./backend";
import { BACKEND_ROUTES } from "./endpoints";
import { getSession } from "@/lib/auth/session";
import type { ClientProfile } from "@/lib/types";

export interface ClientsResult {
  clients: ClientProfile[];
  error: string | null;
}

/** Server-side read for the clients screen. Errors are returned, not thrown,
 *  so a backend that is still in progress degrades to an explanatory panel. */
export async function fetchClients(): Promise<ClientsResult> {
  const session = await getSession();
  if (!session) return { clients: [], error: "Not authenticated" };

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.clients.list, {
      method: "GET",
      token: session.token,
    });
  } catch {
    return { clients: [], error: `Cannot reach the fund management API at ${BACKEND_URL}` };
  }

  if (result.status >= 400) {
    return {
      clients: [],
      error: result.body.trim() || `${BACKEND_ROUTES.clients.list} returned ${result.status}`,
    };
  }

  // ListClientsHandler is still a stub and returns an empty body.
  if (!result.body.trim()) return { clients: [], error: null };

  try {
    const parsed = JSON.parse(result.body) as ClientProfile[] | { clients?: ClientProfile[] };
    return {
      clients: Array.isArray(parsed) ? parsed : (parsed.clients ?? []),
      error: null,
    };
  } catch {
    return { clients: [], error: "Client list response was not valid JSON" };
  }
}
