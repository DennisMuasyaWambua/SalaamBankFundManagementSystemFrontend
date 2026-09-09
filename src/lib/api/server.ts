import "server-only";
import { BACKEND_URL, callBackend } from "./backend";
import { getSession } from "@/lib/auth/session";

export interface Result<T> {
  data: T | null;
  error: string | null;
  /** True when the caller's role lacks the permission the route demands. */
  forbidden: boolean;
}

/**
 * Server-side read used by pages. Failures are returned rather than thrown, so
 * a screen can render an explanatory panel instead of an error boundary — a
 * 403 in particular is a normal outcome under role-based access.
 */
export async function getFromBackend<T>(path: string): Promise<Result<T>> {
  const session = await getSession();
  if (!session) {
    return { data: null, error: "Not authenticated", forbidden: false };
  }

  let result;
  try {
    result = await callBackend(path, { method: "GET", token: session.token });
  } catch {
    return {
      data: null,
      error: `Cannot reach the fund management API at ${BACKEND_URL}`,
      forbidden: false,
    };
  }

  if (result.status === 403) {
    return {
      data: null,
      error: extractMessage(result.body) ?? "Your role does not grant access to this screen",
      forbidden: true,
    };
  }

  if (result.status >= 400) {
    return {
      data: null,
      error: extractMessage(result.body) ?? `Request failed with ${result.status}`,
      forbidden: false,
    };
  }

  if (!result.body.trim()) {
    return { data: null, error: null, forbidden: false };
  }

  try {
    return { data: JSON.parse(result.body) as T, error: null, forbidden: false };
  } catch {
    return { data: null, error: "Backend returned a malformed response", forbidden: false };
  }
}

function extractMessage(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { message?: string };
    return parsed.message ?? trimmed;
  } catch {
    return trimmed;
  }
}
