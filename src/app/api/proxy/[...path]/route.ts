import { NextResponse } from "next/server";
import { BACKEND_URL } from "@/lib/api/backend";
import { getSession } from "@/lib/auth/session";

/**
 * Forwards /api/proxy/<path> to <BACKEND_URL>/api/<path>, attaching the bearer
 * token from the httpOnly session cookie. Keeps the token out of client JS and
 * means the browser only ever calls this origin, so the Go service does not
 * need CORS configured.
 *
 * Bodies pass through byte for byte in both directions. A document upload is
 * multipart and a download is binary, so neither may be read as text, and the
 * request's own Content-Type has to survive — a multipart boundary lives in it.
 */
async function forward(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  }

  const { path } = await context.params;
  const search = new URL(request.url).search;
  const hasBody = !["GET", "HEAD"].includes(request.method);

  const headers: Record<string, string> = { Authorization: `Bearer ${session.token}` };
  const contentType = request.headers.get("content-type");
  if (hasBody) headers["Content-Type"] = contentType ?? "application/json";

  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/api/${path.join("/")}${search}`, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { message: `Cannot reach the fund management API at ${BACKEND_URL}` },
      { status: 502 },
    );
  }

  const out = new Headers();
  // Report exports and document downloads arrive as attachments; without the
  // disposition the browser renders them inline instead of saving with the
  // service's filename.
  for (const name of ["content-type", "content-disposition", "cache-control"]) {
    const value = response.headers.get(name);
    if (value) out.set(name, value);
  }
  if (!out.has("content-type")) out.set("content-type", "application/json");

  return new NextResponse(response.body, { status: response.status, headers: out });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
