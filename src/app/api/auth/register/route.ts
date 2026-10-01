import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { isLoginResponse, sessionResponse } from "@/lib/auth/session-response";

export async function POST(request: Request) {
  const payload = await request.json();

  let result;
 try {
  result = await callBackend(BACKEND_ROUTES.auth.register, {
    method: "POST",
    body: JSON.stringify(payload),
  });
} catch (err) {
  console.error("REGISTRATION PROXY ERROR:", err);
  return NextResponse.json(
    { message: `Cannot reach the fund management API at ${BACKEND_URL}. Is the Go service running?` },
    { status: 502 },
  );
}

  if (result.status >= 400) {
    return NextResponse.json(
      { message: extractMessage(result.body) ?? "Registration failed" },
      { status: result.status },
    );
  }

  // Registration returns a session, so a new joiner lands straight in the app.
  const parsed = safeParse(result.body);
  if (!isLoginResponse(parsed)) {
    return NextResponse.json({ message: "Account created" }, { status: 201 });
  }

  return sessionResponse(parsed, 201);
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
