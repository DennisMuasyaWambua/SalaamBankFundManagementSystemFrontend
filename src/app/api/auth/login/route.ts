import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { isLoginResponse, sessionResponse } from "@/lib/auth/session-response";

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

  if (result.status >= 400) {
    return NextResponse.json(
      { message: extractMessage(result.body) ?? "Invalid email or password" },
      { status: result.status },
    );
  }

  const parsed = safeParse(result.body);
  if (!isLoginResponse(parsed)) {
    return NextResponse.json({ message: "Unexpected login response" }, { status: 502 });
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
