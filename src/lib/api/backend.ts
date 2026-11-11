import "server-only";

/** Server-side caller for the Go service. Never imported by client components. */
const env = process.env.NODE_ENV ?? "development";
console.log(`environment running in: ${env}`);

export const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8080";


export interface BackendResponse {
  status: number;
  body: string;
  contentType: string;
  contentDisposition: string | null;
}

export async function callBackend(
  path: string,
  init: { method: string; body?: string; token?: string },
): Promise<BackendResponse> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;

  const response = await fetch(`${BACKEND_URL}${path}`, {
    method: init.method,
    headers,
    body: init.body,
    cache: "no-store",
  });

  return {
    status: response.status,
    body: await response.text(),
    contentType: response.headers.get("content-type") ?? "application/json",
    contentDisposition: response.headers.get("content-disposition"),
  };
}

export class BackendUnavailableError extends Error {
  constructor(cause: unknown) {
    super(`Cannot reach the fund management API at ${BACKEND_URL}`);
    this.name = "BackendUnavailableError";
    this.cause = cause;
  }
}
