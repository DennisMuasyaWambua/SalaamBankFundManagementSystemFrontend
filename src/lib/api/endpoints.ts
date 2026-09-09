/**
 * Single source of truth for backend routes, mirroring internal/routes/routes.go.
 *
 * `implemented: false` marks a route the UI already calls but the Go service has
 * not shipped yet — the screens fall back to prototype data for those, so keep
 * this list in step with the backend as handlers land.
 */

export const BACKEND_ROUTES = {
  auth: {
    register: "/api/auth/register", // handlers.ManualRegistrationHandler
    login: "/api/auth/login", // handlers.LoginHandler — stub
    oauth: "/api/auth/oauth", // handlers.OauthRegistrationHandler — stub
  },
  clients: {
    create: "/api/clients/create-client", // handlers.CreateClientHandler
    list: "/api/clients/list-clients", // handlers.ListClientsHandler — stub
  },
} as const;

/** Paths on this Next app (the browser only ever talks to these). */
export const APP_ROUTES = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  logout: "/api/auth/logout",
  /** Everything else is forwarded to the Go service verbatim. */
  proxy: (backendPath: string) => `/api/proxy${stripApiPrefix(backendPath)}`,
} as const;

function stripApiPrefix(path: string): string {
  return path.startsWith("/api") ? path.slice(4) : path;
}
