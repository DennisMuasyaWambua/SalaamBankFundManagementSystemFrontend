import { NextResponse } from "next/server";
import { BACKEND_URL } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";

/**
 * Sends the browser to the Go service to begin the Microsoft round-trip. Going
 * through here keeps BACKEND_URL out of the client bundle.
 */
export async function GET() {
  return NextResponse.redirect(`${BACKEND_URL}${BACKEND_ROUTES.auth.oauthStart}`);
}
