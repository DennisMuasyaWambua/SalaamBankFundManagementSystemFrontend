import "server-only";
import { callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import type { Session, User } from "@/lib/types";
import { getSession, slimUser } from "./session";

/**
 * The cookie holds the role and permissions as they were at sign-in. The Go
 * service never embeds them in the token and re-reads the role on every
 * request, so an administrator's role change takes effect there at once — the
 * UI has to ask /auth/me to see the same picture, otherwise a new joiner who
 * has just been promoted keeps an empty sidebar until their cookie expires.
 *
 * Returns null when the service no longer accepts the token, and falls back
 * to the cookie snapshot when the service cannot be reached, so the shell
 * still renders and the page can show its own connectivity error.
 */
export async function getLiveSession(): Promise<Session | null> {
  const session = await getSession();
  if (!session) return null;

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.me, { method: "GET", token: session.token });
  } catch {
    return session;
  }

  if (result.status === 401) return null;
  if (result.status >= 400) return session;

  let parsed: { user?: User; permissions?: string[] } | null;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    return session;
  }
  if (!parsed?.user) return session;

  return {
    token: session.token,
    user: slimUser(parsed.user),
    permissions: parsed.permissions ?? [],
  };
}
