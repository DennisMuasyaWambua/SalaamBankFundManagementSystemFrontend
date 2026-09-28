import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

// ASSUMPTION — flagged for review: this guesses at the backend's base URL and
// how the session token is stored. Once I see src/lib/api/server.ts (which
// getFromBackend presumably lives in), this should be rewritten to reuse
// exactly the same base URL and auth-header logic that file already has,
// rather than duplicating a guess here.
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8080";

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  // ASSUMPTION: the bearer token is stored in a cookie named "token" or
  // "session". Adjust this to match however your login flow actually stores
  // it (see Session in types.ts — token, expires_at, user, permissions).
  const token = cookieStore.get("token")?.value ?? cookieStore.get("session")?.value;

  if (!token) {
    return NextResponse.json({ message: "Not signed in" }, { status: 401 });
  }

  const body = await request.text();

  const backendRes = await fetch(`${BACKEND_URL}/api/reports/portfolios/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body,
  });

  const data = await backendRes.text();
  return new NextResponse(data, {
    status: backendRes.status,
    headers: { "Content-Type": backendRes.headers.get("Content-Type") ?? "application/json" },
  });
}