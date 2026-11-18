import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getSession } from "@/lib/auth/session";

// The signing panel actually calls this through /api/proxy/reports/portfolios/email;
// this dedicated route exists for any caller that wants a JSON response shaped
// by this app rather than passed through byte for byte.
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }

  const payload = await request.json();

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.reports.portfoliosEmail, {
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

  return new NextResponse(result.body, {
    status: result.status,
    headers: { "Content-Type": result.contentType },
  });
}
