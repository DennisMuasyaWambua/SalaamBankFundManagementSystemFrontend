/**
 * Single source of truth for backend routes, mirroring internal/routes/routes.go.
 * The permission each route demands is noted so the UI can gate ahead of a 403.
 */

export const BACKEND_ROUTES = {
  auth: {
    register: "/api/auth/register",
    login: "/api/auth/login",
    me: "/api/auth/me",
    oauthStart: "/api/auth/oauth/google",
    oauthExchange: "/api/auth/oauth/exchange",
  },
  dashboard: {
    summary: "/api/dashboard/summary", // dashboard:read
  },
  clients: {
    list: "/api/clients", // clients:read
    create: "/api/clients", // clients:write
    detail: (id: string) => `/api/clients/${id}`, // clients:read
    update: (id: string) => `/api/clients/${id}`, // clients:write
    bankAccounts: (id: string) => `/api/clients/${id}/bank-accounts`, // clients:write
    documents: (id: string) => `/api/clients/${id}/documents`, // clients:write
    verifyDocument: (id: string, checklistID: string) =>
      `/api/clients/${id}/documents/${checklistID}/verify`, // clients:verify_kyc
    objectives: (id: string) => `/api/clients/${id}/objectives`, // clients:write
  },
  portfolios: {
    list: "/api/portfolios", // portfolios:read
    create: "/api/portfolios", // portfolios:write
    detail: (id: string) => `/api/portfolios/${id}`, // portfolios:read
    ips: (id: string) => `/api/portfolios/${id}/ips`, // portfolios:write
  },
  ips: {
    list: "/api/ips", // portfolios:read
  },
  orders: {
    list: "/api/orders", // orders:read
    create: "/api/orders", // orders:create
    check: (id: string) => `/api/orders/${id}/check`, // orders:check
    approve: (id: string) => `/api/orders/${id}/approve`, // orders:approve
    reject: (id: string) => `/api/orders/${id}/reject`, // orders:check or orders:approve
  },
  approvals: {
    list: "/api/approvals", // approvals:read
  },
  admin: {
    users: "/api/admin/users", // admin:users
    assignRole: (userID: number) => `/api/admin/users/${userID}/role`, // admin:users
    roles: "/api/admin/roles", // admin:roles
    permissions: "/api/admin/permissions", // admin:roles
  },
} as const;

/** Permission names as seeded by services.SeedPermissions. */
export const PERMISSIONS = {
  dashboardRead: "dashboard:read",
  clientsRead: "clients:read",
  clientsWrite: "clients:write",
  clientsVerifyKYC: "clients:verify_kyc",
  portfoliosRead: "portfolios:read",
  portfoliosWrite: "portfolios:write",
  ordersRead: "orders:read",
  ordersCreate: "orders:create",
  ordersCheck: "orders:check",
  ordersApprove: "orders:approve",
  approvalsRead: "approvals:read",
  shariahReview: "shariah:review",
  riskRead: "risk:read",
  complianceRead: "compliance:read",
  reportsGenerate: "reports:generate",
  auditRead: "audit:read",
  adminUsers: "admin:users",
  adminRoles: "admin:roles",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Paths on this Next app. The browser only ever calls these. */
export const APP_ROUTES = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  logout: "/api/auth/logout",
  /** Top-level navigation to the Go service to begin the Google round-trip. */
  oauthStart: "/api/auth/oauth/start",
  proxy: (backendPath: string) => `/api/proxy${stripApiPrefix(backendPath)}`,
} as const;

function stripApiPrefix(path: string): string {
  return path.startsWith("/api") ? path.slice(4) : path;
}
