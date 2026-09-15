import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";

// The Go service always answers 200 with the same message, so this simply
// relays it. No session is involved: the reset link is emailed out of band.
export async function POST(request: Request) {
  const payload = await request.json();

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.forgotPassword, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch {
    return NextResponse.json(
      { message: `Cannot reach the fund management API at ${BACKEND_URL}. Is the Go service running?` },
      { status: 502 },
    );
  }

  return new NextResponse(result.body || null, {
    status: result.status,
    headers: { "Content-Type": result.contentType },
  });
}
