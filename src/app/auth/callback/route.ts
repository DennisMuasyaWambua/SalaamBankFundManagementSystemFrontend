import { NextResponse, type NextRequest } from "next/server";
import { callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { applySessionCookie, isLoginResponse } from "@/lib/auth/session-response";

/**
 * Landing point for the Microsoft round-trip. The Go callback redirects here with
 * a single-use handoff code, which this server redeems for a bearer token over
 * a back channel — so the token never appears in a URL or in client JavaScript.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    return redirectToLogin(request, "Sign-in did not complete");
  }

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.oauthExchange, {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  } catch {
    return redirectToLogin(request, "Cannot reach the fund management API");
  }

  if (result.status >= 400) {
    return redirectToLogin(request, extractMessage(result.body) ?? "Sign-in could not be completed");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.body);
  } catch {
    return redirectToLogin(request, "Unexpected sign-in response");
  }

  if (!isLoginResponse(parsed)) {
    return redirectToLogin(request, "Unexpected sign-in response");
  }

  return applySessionCookie(
    NextResponse.redirect(new URL("/dashboard", request.url)),
    parsed,
  );
}

function redirectToLogin(request: NextRequest, message: string) {
  const target = new URL("/login", request.url);
  target.searchParams.set("error", message);
  return NextResponse.redirect(target);
}

function extractMessage(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { message?: string };
    return parsed.message ?? null;
  } catch {
    return body.trim() || null;
  }
}
