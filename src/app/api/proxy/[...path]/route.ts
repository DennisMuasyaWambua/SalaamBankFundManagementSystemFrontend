import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { getSession } from "@/lib/auth/session";

/**
 * Forwards /api/proxy/<path> to <BACKEND_URL>/api/<path>, attaching the bearer
 * token from the httpOnly session cookie. Keeps the token out of client JS and
 * means the browser only ever calls this origin, so the Go service does not
 * need CORS configured.
 */
async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }

  const { path } = await context.params;
  const search = new URL(request.url).search;
  const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.text();

  let result;
  try {
    result = await callBackend(`/api/${path.join("/")}${search}`, {
      method: request.method,
      body,
      token: session.token,
    });
  } catch {
    return NextResponse.json(
      { message: `Cannot reach the fund management API at ${BACKEND_URL}` },
      { status: 502 },
    );
  }

  const headers: Record<string, string> = { "Content-Type": result.contentType };
  // Report exports arrive as CSV attachments; without this the browser renders
  // them inline instead of saving with the service's filename.
  if (result.contentDisposition) {
    headers["Content-Disposition"] = result.contentDisposition;
  }

  return new NextResponse(result.body || null, { status: result.status, headers });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
