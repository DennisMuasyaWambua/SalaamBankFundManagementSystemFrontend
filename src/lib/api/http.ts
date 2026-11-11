/** Browser-side fetch wrapper. Talks only to this app's own route handlers. */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers:
      init?.body instanceof FormData
        ? init.headers
        : {
            "Content-Type": "application/json",
            ...init?.headers,
          },
  });

  const raw = await response.text();

  if (!response.ok) {
    const env = process.env.NODE_ENV ?? "development";
    console.log(`environment running in: ${env}`);
    console.log(`Backend URL: ${process.env.BACKEND_URL}`);
    throw new ApiError(extractMessage(raw) ?? response.statusText, response.status);
  }

  // Several Go handlers are still stubs that return an empty body on 200.
  if (!raw.trim()) return undefined as T;

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new ApiError("Backend returned a malformed response", response.status);
  }
}

function extractMessage(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { message?: string; error?: string };
    return parsed.message ?? parsed.error ?? trimmed;
  } catch {
    // http.Error writes plain text.
    return trimmed;
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  /** Multipart upload; the browser supplies the content type and boundary. */
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: "POST", body: form }),
};
