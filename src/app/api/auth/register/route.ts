import { NextResponse } from "next/server";
import { BACKEND_URL, callBackend } from "@/lib/api/backend";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";

export async function POST(request: Request) {
  const payload = await request.json();

  let result;
  try {
    result = await callBackend(BACKEND_ROUTES.auth.register, {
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
      { message: result.body.trim() || "Registration failed" },
      { status: result.status },
    );
  }

  return NextResponse.json({ message: "Account created" }, { status: 201 });
}
