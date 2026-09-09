/** Shared by middleware (edge) and server helpers, so it stays dependency-free. */
export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? "sib_session";

/** Domain restriction enforced by handlers.isSalaamEmail on the Go side. */
export const STAFF_EMAIL_DOMAIN = "@salaaminvestments.com";
