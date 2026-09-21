/**
 * Single source of truth for backend routes, mirroring internal/routes/routes.go.
 * The permission each route demands is noted so the UI can gate ahead of a 403.
 */

export const BACKEND_ROUTES = {
  auth: {
    register: "/api/auth/register",
    login: "/api/auth/login",
    me: "/api/auth/me",
    forgotPassword: "/api/auth/forgot-password",
    resetPassword: "/api/auth/reset-password",
    changePassword: "/api/auth/change-password",
    oauthStart: "/api/auth/oauth/microsoft",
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
    documents: (id: string) => `/api/clients/${id}/documents`, // clients:read (list) / clients:write (file)
    document: (id: string, checklistID: string) =>
      `/api/clients/${id}/documents/${checklistID}`, // clients:write (delete)
    documentDownload: (id: string, checklistID: string) =>
      `/api/clients/${id}/documents/${checklistID}/download`, // clients:read
    documentPreview: (id: string, checklistID: string) =>
      `/api/clients/${id}/documents/${checklistID}/preview`, // clients:read
    verifyDocument: (id: string, checklistID: string) =>
      `/api/clients/${id}/documents/${checklistID}/verify`, // clients:verify_kyc
    objectives: (id: string) => `/api/clients/${id}/objectives`, // clients:write
    kyc: (id: string) => `/api/clients/${id}/kyc`, // clients:read
  },
  kyc: {
    monitor: "/api/kyc/monitor", // clients:read
    alerts: "/api/kyc/alerts", // clients:read
    runSweep: "/api/kyc/alerts/run", // clients:verify_kyc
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
  custodians: {
    list: "/api/custodians", // portfolios:read
    create: "/api/custodians", // portfolios:write
    update: (id: string) => `/api/custodians/${id}`, // portfolios:write
  },
  orders: {
    list: "/api/orders", // orders:read
    /** One book of the blotter, e.g. "Private Financing". */
    byAssetClass: (assetClass: string) =>
      `/api/orders?asset_class=${encodeURIComponent(assetClass)}`, // orders:read
    create: "/api/orders", // orders:create
    check: (id: string) => `/api/orders/${id}/check`, // orders:check
    approve: (id: string) => `/api/orders/${id}/approve`, // orders:approve
    reject: (id: string) => `/api/orders/${id}/reject`, // orders:check or orders:approve
    documents: (id: string) => `/api/orders/${id}/documents`, // orders:read / orders:create
    document: (id: string, documentID: string) =>
      `/api/orders/${id}/documents/${documentID}`, // orders:create (delete)
    documentDownload: (id: string, documentID: string) =>
      `/api/orders/${id}/documents/${documentID}/download`, // orders:read
  },
  approvals: {
    list: "/api/approvals", // approvals:read
  },
  property: {
    summary: "/api/property/summary", // portfolios:read
    properties: "/api/property/properties", // portfolios:read / portfolios:write
    propertyDocuments: (id: string) => `/api/property/properties/${id}/documents`, // portfolios:read / portfolios:write
    propertyDocument: (id: string, documentID: string) =>
      `/api/property/properties/${id}/documents/${documentID}`, // portfolios:write (delete)
    propertyDocumentDownload: (id: string, documentID: string) =>
      `/api/property/properties/${id}/documents/${documentID}/download`, // portfolios:read
    documents: "/api/property/documents", // portfolios:read
    tenants: "/api/property/tenants", // portfolios:read / portfolios:write
    leases: "/api/property/leases", // portfolios:read / portfolios:write
    rentInvoices: "/api/property/rent-invoices", // portfolios:read / accounting:write
    rentPayment: (invoiceID: string) => `/api/property/rent-invoices/${invoiceID}/payments`, // accounting:write
    expenses: "/api/property/expenses", // portfolios:read / accounting:write
    valuations: "/api/property/valuations", // portfolios:read / portfolios:write
  },
  accounting: {
    summary: "/api/accounting/summary", // accounting:read
    accounts: "/api/accounting/accounts", // accounting:read / accounting:write
    transactions: "/api/accounting/transactions", // accounting:read / accounting:write
    postTransaction: (id: string) => `/api/accounting/transactions/${id}/post`, // accounting:post
    reverseTransaction: (id: string) => `/api/accounting/transactions/${id}/reverse`, // accounting:post
    overview: "/api/accounting/overview", // accounting:read
    invoices: "/api/accounting/invoices", // accounting:read / accounting:write
    invoicePayment: (id: string) => `/api/accounting/invoices/${id}/payments`, // accounting:write
    bills: "/api/accounting/bills", // accounting:read / accounting:write
    billPayment: (id: string) => `/api/accounting/bills/${id}/payments`, // accounting:write
    banking: "/api/accounting/banking", // accounting:read
    clientFunds: "/api/accounting/client-funds", // accounting:read
    statement: "/api/accounting/statement", // accounting:read
    investments: "/api/accounting/investments", // accounting:read
    journal: "/api/accounting/journal", // accounting:read
    trialBalance: "/api/accounting/trial-balance", // accounting:read
    profitAndLoss: "/api/accounting/profit-and-loss", // accounting:read
    balanceSheet: "/api/accounting/balance-sheet", // accounting:read
    reconciliation: "/api/accounting/reconciliation", // accounting:read
  },
  audit: {
    list: "/api/audit", // audit:read
  },
  search: {
    // Authenticated; the service returns only the groups the role may read.
    query: (term: string) => `/api/search?q=${encodeURIComponent(term)}`,
  },
  fx: {
    // Authenticated, but no permission: a central bank's published daily rate
    // is not client data, and any screen showing money may need it.
    rates: "/api/fx/rates",
  },
  admin: {
    users: "/api/admin/users", // admin:users
    assignRole: (userID: number) => `/api/admin/users/${userID}/role`, // admin:users
    suspendUser: (userID: number) => `/api/admin/users/${userID}/suspend`, // admin:users
    reinstateUser: (userID: number) => `/api/admin/users/${userID}/reinstate`, // admin:users
    deleteUser: (userID: number) => `/api/admin/users/${userID}`, // admin:users
    roles: "/api/admin/roles", // admin:roles
    rolePermissions: (roleID: number) => `/api/admin/roles/${roleID}/permissions`, // admin:roles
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
  accountingRead: "accounting:read",
  accountingWrite: "accounting:write",
  accountingPost: "accounting:post",
  adminUsers: "admin:users",
  adminRoles: "admin:roles",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Paths on this Next app. The browser only ever calls these. */
export const APP_ROUTES = {
  login: "/api/auth/login",
  register: "/api/auth/register",
  logout: "/api/auth/logout",
  forgotPassword: "/api/auth/forgot-password",
  resetPassword: "/api/auth/reset-password",
  changePassword: "/api/auth/change-password",
  /** Top-level navigation to the Go service to begin the Microsoft round-trip. */
  oauthStart: "/api/auth/oauth/start",
  proxy: (backendPath: string) => `/api/proxy${stripApiPrefix(backendPath)}`,
} as const;

function stripApiPrefix(path: string): string {
  return path.startsWith("/api") ? path.slice(4) : path;
}
