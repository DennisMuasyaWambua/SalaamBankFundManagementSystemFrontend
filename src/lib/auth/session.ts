import "server-only";
import { cookies } from "next/headers";
import type { Session, User } from "@/lib/types";
import { SESSION_COOKIE } from "./constants";

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  // SESSION_COOKIE_SECURE=false lets a plain-HTTP preprod keep its session cookie
  secure: process.env.SESSION_COOKIE_SECURE
    ? process.env.SESSION_COOKIE_SECURE === "true"
    : process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 8,
};

/**
 * The API returns the role with every permission object and its timestamps
 * inlined. Cookies are capped at ~4KB and a browser drops an oversized one
 * silently, so only the fields the UI reads are carried in the session; the
 * permission names travel separately as plain strings.
 */
export function slimUser(user: User): User {
  return {
    id: user.id,
    role_id: user.role_id,
    role: user.role ? { id: user.role.id, name: user.role.name } : undefined,
    name: user.name,
    email: user.email,
    provider: user.provider,
  };
}

export function encodeSession(session: Session): string {
  return Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
}

export function decodeSession(value: string): Session | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Session;
    if (!parsed?.token || !parsed?.user) return null;
    return { ...parsed, permissions: parsed.permissions ?? [] };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  return raw ? decodeSession(raw) : null;
}

export { SESSION_COOKIE };
