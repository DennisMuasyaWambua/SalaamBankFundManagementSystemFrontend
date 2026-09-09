import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { SESSION_COOKIE, encodeSession, sessionCookieOptions } from "@/lib/auth/session";
import type { LoginResponse } from "@/lib/types";

export async function POST(request: Request) {
  const payload = await request.json();

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.login, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch {
    return NextResponse.json(
      { message: `Cannot reach the fund management API at ${BACKEND_URL}. Is the Go service running?` },
      { status: 502 },
    );
  }

  if (result.status === 404 || result.status === 405) {
    return NextResponse.json(
      {
        message:
          "Sign-in is not enabled yet — the API has no POST /api/auth/login handler. See README.md for the response contract this screen expects.",
      },
      { status: 501 },
    );
  }

  if (result.status >= 400) {
    return NextResponse.json(
      { message: result.body.trim() || "Invalid email or password" },
      { status: result.status },
    );
  }

  let parsed: LoginResponse;
  try {
    parsed = JSON.parse(result.body) as LoginResponse;
  } catch {
    return NextResponse.json({ message: "Login response was not valid JSON" }, { status: 502 });
  }

  if (!parsed.token || !parsed.user) {
    return NextResponse.json(
      { message: 'Login response must contain { "token": string, "user": User }' },
      { status: 502 },
    );
  }

  const response = NextResponse.json({ user: parsed.user });
  response.cookies.set(
    SESSION_COOKIE,
    encodeSession({ token: parsed.token, user: parsed.user }),
    sessionCookieOptions,
  );
  return response;
}
