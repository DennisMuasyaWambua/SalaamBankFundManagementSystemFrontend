import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getSession } from "@/lib/auth/session";
import { isLoginResponse, sessionResponse } from "@/lib/auth/session-response";

// Changing the password retires every token minted before it — including the
// one in this browser's cookie. The Go service returns a fresh session, which
// we write back so the current tab stays signed in; other sessions are dropped.
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }

  const payload = await request.json();

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.changePassword, {
      method: "POST",
      body: JSON.stringify(payload),
      token: session.token,
    });
  } catch {
    return NextResponse.json(
      { message: `Cannot reach the fund management API at ${BACKEND_URL}. Is the Go service running?` },
      { status: 502 },
    );
  }

  if (result.status >= 400) {
    return NextResponse.json(
      { message: extractMessage(result.body) ?? "Could not change your password" },
      { status: result.status },
    );
  }

  const parsed = safeParse(result.body);
  if (!isLoginResponse(parsed)) {
    return NextResponse.json({ message: "Unexpected change-password response" }, { status: 502 });
  }

  return sessionResponse(parsed);
}

function safeParse(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function extractMessage(body: string): string | null {
  const parsed = safeParse(body) as { message?: string } | null;
  return parsed?.message ?? (body.trim() || null);
}
