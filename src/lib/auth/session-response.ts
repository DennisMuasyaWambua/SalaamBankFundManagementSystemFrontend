import "server-only";
import { NextResponse } from "next/server";
import type { LoginResponse } from "@/lib/types";
import { SESSION_COOKIE, encodeSession, sessionCookieOptions, slimUser } from "./session";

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
