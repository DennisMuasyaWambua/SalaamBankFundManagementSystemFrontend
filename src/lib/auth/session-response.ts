import "server-only";
import { NextResponse } from "next/server";
import type { LoginResponse, User } from "@/lib/types";
import { SESSION_COOKIE, encodeSession, sessionCookieOptions } from "./session";

/**
 * The API returns the role with every permission object and its timestamps
 * inlined. Cookies are capped at ~4KB and a browser drops an oversized one
 * silently, so only the fields the UI reads are carried in the session; the
 * permission names travel separately as plain strings.
 */
function slimUser(user: User): User {
  return {
    id: user.id,
    role_id: user.role_id,
    role: user.role ? { id: user.role.id, name: user.role.name } : undefined,
    name: user.name,
    email: user.email,
    provider: user.provider,
  };
}

/** Attaches the httpOnly session cookie to a response. */
export function applySessionCookie(response: NextResponse, parsed: LoginResponse): NextResponse {
  response.cookies.set(
    SESSION_COOKIE,
    encodeSession({
      token: parsed.token,
      user: slimUser(parsed.user),
      permissions: parsed.permissions ?? [],
    }),
    sessionCookieOptions,
  );
  return response;
}

/** JSON response that also signs the browser in. */
export function sessionResponse(parsed: LoginResponse, status = 200): NextResponse {
  return applySessionCookie(
    NextResponse.json({ user: parsed.user, permissions: parsed.permissions ?? [] }, { status }),
    parsed,
  );
}

/** Validates the token/user pair the Go service is contracted to return. */
export function isLoginResponse(value: unknown): value is LoginResponse {
  const candidate = value as LoginResponse | null;
  return Boolean(candidate?.token && candidate?.user);
}
