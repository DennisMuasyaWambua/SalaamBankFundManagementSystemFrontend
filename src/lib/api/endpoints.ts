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
    drilldown: "/api/dashboard/drilldown", // dashboard:read
    /** The dashboard's own date filter — Profit Trend over a picked range,
     *  rather than the fixed trailing twelve months the summary carries. */
    profitTrend: "/api/dashboard/profit-trend", // dashboard:read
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
    /** The portfolio gate verdict, optionally against a placement amount. */
    eligibility: (id: string, placement?: number) =>
      placement && placement > 0
        ? `/api/clients/${id}/eligibility?placement=${placement}`
        : `/api/clients/${id}/eligibility`, // clients:read
    // The onboarding process, one route per move a desk makes.
    onboardingSubmit: (id: string) => `/api/clients/${id}/onboarding/submit`, // clients:write
    /** The risk officer's verdict on what the AML grid scored the client. */
    onboardingRiskDecision: (id: string) =>
      `/api/clients/${id}/onboarding/risk-decision`, // onboarding:risk_decide
    onboardingDecision: (id: string) => `/api/clients/${id}/onboarding/decision`, // onboarding:approve
    onboardingAgreement: (id: string) => `/api/clients/${id}/onboarding/agreement`, // onboarding:activate
    onboardingActivate: (id: string) => `/api/clients/${id}/onboarding/activate`, // onboarding:activate
    /** The signed client agreement and customer mandate, filed as copies. */
    agreementDocuments: (id: string) => `/api/clients/${id}/agreement-documents`, // clients:read (list) / onboarding:activate (file)
    agreementDocument: (id: string, documentID: string) =>
      `/api/clients/${id}/agreement-documents/${documentID}`, // onboarding:activate (delete)
    agreementDocumentDownload: (id: string, documentID: string) =>
      `/api/clients/${id}/agreement-documents/${documentID}/download`, // clients:read
  },
  kyc: {
    monitor: "/api/kyc/monitor", // clients:read
    alerts: "/api/kyc/alerts", // clients:read
    runSweep: "/api/kyc/alerts/run", // clients:verify_kyc
  },
  portfolios: {
    list: "/api/portfolios", // portfolios:read
    /** The creation wizard in one call: client, mandate, allocation, activate. */
    create: "/api/portfolios", // portfolios:write
    detail: (id: string) => `/api/portfolios/${id}`, // portfolios:read
    /** The currency and placement amount move only while nothing has been placed against them. */
    update: (id: string) => `/api/portfolios/${id}`, // portfolios:write
    /** Only a portfolio carrying no order, posting or balance; else close it. */
    remove: (id: string) => `/api/portfolios/${id}`, // portfolios:write
    /** Every portfolio's asset-class mix at once, for the card view's donuts. */
    allAllocationBreakdown: "/api/portfolios/allocation-breakdown", // portfolios:read
    /** One portfolio's asset-class mix, for its card and detail donuts. */
    allocationBreakdown: (id: string) => `/api/portfolios/${id}/allocation-breakdown`, // portfolios:read
    activate: (id: string) => `/api/portfolios/${id}/activate`, // portfolios:activate
    status: (id: string) => `/api/portfolios/${id}/status`, // portfolios:write
    autoProfit: (id: string) => `/api/portfolios/${id}/auto-profit`, // portfolios:write
    assignments: (id: string) => `/api/portfolios/${id}/assignments`, // portfolios:assign
    unassign: (id: string, userID: number) =>
      `/api/portfolios/${id}/assignments/${userID}`, // portfolios:assign
    allocations: (id: string) => `/api/portfolios/${id}/allocations`, // portfolios:read
    saveAllocation: (id: string) => `/api/portfolios/${id}/allocations`, // portfolios:allocate
    suggestAllocation: (id: string) => `/api/portfolios/${id}/allocations/suggest`, // portfolios:allocate
    approveAllocation: (id: string, versionID: string) =>
      `/api/portfolios/${id}/allocations/${versionID}/approve`, // portfolios:partial_approve
    /** The numeric mandate that predates the IPS register. */
    ips: (id: string) => `/api/portfolios/${id}/ips`, // portfolios:write
  },
  ips: {
    list: "/api/ips", // ips:read
    upload: "/api/ips", // ips:write (multipart)
    mandates: "/api/ips/mandates", // portfolios:read
    detail: (id: string) => `/api/ips/${id}`, // ips:read
    rules: (id: string) => `/api/ips/${id}/rules`, // ips:write
    publish: (id: string) => `/api/ips/${id}/publish`, // ips:publish
    preview: (id: string) => `/api/ips/${id}/preview`, // ips:read
    download: (id: string) => `/api/ips/${id}/download`, // ips:read
  },
  assetClasses: {
    list: "/api/asset-classes", // portfolios:read
    create: "/api/asset-classes", // asset_classes:write
    update: (id: string) => `/api/asset-classes/${id}`, // asset_classes:write
    /**
     * The universe's Cash Control segment: every custody cash account
     * consolidated into one statement, from the position as at `as_at` (the
     * close of business that day) through every debit and credit since, each
     * named by the asset class that caused it and by the account on the
     * other side of it. Reads in the book's base currency, since one running
     * balance cannot span a KES account and a USD one in anything else.
     *
     * Served from the universe rather than the accounting hub, so the
     * segment is read under the same permission as every other segment's
     * detail instead of needing accounting:read on top of it. The same
     * control account is still on the hub under accounting:read.
     */
    cashControl: (params?: { as_at?: string; to?: string; portfolio_id?: string; client_id?: string }) => {
      const query = new URLSearchParams();
      if (params?.as_at) query.set("as_at", params.as_at);
      if (params?.to) query.set("to", params.to);
      if (params?.portfolio_id) query.set("portfolio_id", params.portfolio_id);
      if (params?.client_id) query.set("client_id", params.client_id);
      const suffix = query.toString();
      return `/api/asset-classes/cash-control${suffix ? `?${suffix}` : ""}`; // orders:read
    },
    profitShare: "/api/asset-classes/profit-share", // asset_classes:write
    approveProfitShare: (id: string) => `/api/asset-classes/profit-share/${id}/approve`, // asset_classes:write
    rejectProfitShare: (id: string) => `/api/asset-classes/profit-share/${id}/reject`, // asset_classes:write
  },
  /**
   * The special fund register and its monthly schedule. A special fund is the
   * one class whose profit the firm does not compute: the fund manager
   * declares what the holding earned and what it is worth, and the custodian
   * charges on that declared value, so both are recorded month by month
   * rather than derived from an order.
   *
   * A fund is addressed by the `key` the register hands back — the portfolio
   * and the fund's own name together.
   */
  specialFund: {
    list: "/api/special-fund", // orders:read
    schedule: (key: string) =>
      `/api/special-fund/schedule?key=${encodeURIComponent(key)}`, // orders:read
    recordMonth: (key: string) =>
      `/api/special-fund/months?key=${encodeURIComponent(key)}`, // orders:create
    /** Closing posts the month, so it takes the ledger's own permission. */
    closeMonth: (key: string) =>
      `/api/special-fund/months/close?key=${encodeURIComponent(key)}`, // accounting:post
    settings: (key: string) =>
      `/api/special-fund/settings?key=${encodeURIComponent(key)}`, // orders:read (GET) / asset_classes:write (PUT)
  },
  /** The Board risk appetite register: the thresholds every gate reads. */
  riskAppetite: {
    current: "/api/risk-appetite", // risk_appetite:read
    versions: "/api/risk-appetite/versions", // risk_appetite:read
    dashboard: "/api/risk-appetite/dashboard", // risk_appetite:read
    startDraft: "/api/risk-appetite/draft", // risk_appetite:write
    updateLimit: (limitID: string) => `/api/risk-appetite/limits/${limitID}`, // risk_appetite:write
    publish: (versionID: string) =>
      `/api/risk-appetite/versions/${versionID}/publish`, // risk_appetite:publish
    recordMeasurement: "/api/risk-appetite/measurements", // risk_appetite:write
  },
  risk: {
    complianceQueue: "/api/risk/compliance-queue", // compliance_risk:read
    financialQueue: "/api/risk/financial-queue", // financial_risk:read
  },
  /** Compliance risk: the screening run in the portal and recorded here. */
  screenings: {
    forClient: (clientID: string) => `/api/clients/${clientID}/screenings`, // compliance_risk:read
    start: (clientID: string) => `/api/clients/${clientID}/screenings`, // compliance_risk:screen
    detail: (id: string) => `/api/screenings/${id}`, // compliance_risk:read
    findings: (id: string) => `/api/screenings/${id}/findings`, // compliance_risk:screen
    complete: (id: string) => `/api/screenings/${id}/complete`, // compliance_risk:screen
    decision: (id: string) => `/api/screenings/${id}/decision`, // compliance_risk:decide
    evidence: (id: string) => `/api/screenings/${id}/evidence`, // compliance_risk:screen
    evidenceDownload: (id: string, evidenceID: string) =>
      `/api/screenings/${id}/evidence/${evidenceID}/download`, // compliance_risk:read
  },
  /** Financial risk: the books assessment prepared and then reviewed. */
  financialRisk: {
    forClient: (clientID: string) => `/api/clients/${clientID}/financial-risk`, // financial_risk:read
    start: (clientID: string) => `/api/clients/${clientID}/financial-risk`, // financial_risk:assess
    detail: (id: string) => `/api/financial-risk/${id}`, // financial_risk:read
    figures: (id: string) => `/api/financial-risk/${id}/figures`, // financial_risk:assess
    checks: (id: string) => `/api/financial-risk/${id}/checks`, // financial_risk:assess
    submit: (id: string) => `/api/financial-risk/${id}/submit`, // financial_risk:assess
    /** The copy behind one checklist item; submitting requires it on the critical ones. */
    checkEvidence: (id: string, key: string) =>
      `/api/financial-risk/${id}/checks/${key}/evidence`, // financial_risk:assess (write) / :read (download)
    review: (id: string) => `/api/financial-risk/${id}/review`, // financial_risk:review
  },
  /**
   * The customer AML/CFT/CPF assessment, and the weighted factor grid it
   * scores against. Reading the grid rides on aml_risk:read — an assessor
   * has to see what each factor counts for — but changing it is held apart
   * under aml_risk:configure.
   */
  amlRisk: {
    factors: "/api/aml-risk/factors", // aml_risk:read
    createFactor: "/api/aml-risk/factors", // aml_risk:configure
    updateFactor: (id: string) => `/api/aml-risk/factors/${id}`, // aml_risk:configure
    setRules: (id: string) => `/api/aml-risk/factors/${id}/rules`, // aml_risk:configure
    /**
     * The questions the senior risk desk has added to the onboarding form.
     * The clerk reads these to know what to collect; what any answer counts
     * for stays behind aml_risk:configure.
     */
    questions: "/api/aml-risk/questions", // aml_risk:read
    /** Scores the onboarding form as it stands, writing nothing. */
    preview: "/api/aml-risk/preview", // aml_risk:read
    forClient: (clientID: string) => `/api/clients/${clientID}/aml-risk`, // aml_risk:read
    /** Manual recompute — saving the onboarding form already triggers one. */
    start: (clientID: string) => `/api/clients/${clientID}/aml-risk`, // aml_risk:assess
    detail: (id: string) => `/api/aml-risk/assessments/${id}`, // aml_risk:read
    update: (id: string) => `/api/aml-risk/assessments/${id}`, // aml_risk:assess
    submit: (id: string) => `/api/aml-risk/assessments/${id}/submit`, // aml_risk:assess
    review: (id: string) => `/api/aml-risk/assessments/${id}/review`, // aml_risk:review
  },
  /**
   * What the desks have handed the signed-in user. Every route is scoped to
   * the caller, so none of them carries a permission.
   */
  notifications: {
    list: (includeRead = false, limit = 0) => {
      const query = new URLSearchParams();
      if (includeRead) query.set("include_read", "true");
      if (limit > 0) query.set("limit", String(limit));
      const suffix = query.toString();
      return suffix ? `/api/notifications?${suffix}` : "/api/notifications";
    },
    read: (id: string) => `/api/notifications/${id}/read`,
    readAll: "/api/notifications/read-all",
    clearRead: "/api/notifications/clear-read",
    delete: (id: string) => `/api/notifications/${id}`,
  },
  /** The KYC override a new client below the threshold needs. */
  kycExceptions: {
    list: "/api/kyc-exceptions", // clients:read
    request: (clientID: string) => `/api/clients/${clientID}/kyc-exceptions`, // kyc:exception_request
    approve: (id: string) => `/api/kyc-exceptions/${id}/approve`, // kyc:exception_approve
    reject: (id: string) => `/api/kyc-exceptions/${id}/reject`, // kyc:exception_approve
    acknowledge: (id: string) => `/api/kyc-exceptions/${id}/acknowledge`, // portfolios:activate
  },
  /** The funds themselves: participants, permitted classes, holdings. */
  funds: {
    list: "/api/funds", // funds:read
    create: "/api/funds", // funds:write
    detail: (id: string) => `/api/funds/${id}`, // funds:read
    update: (id: string) => `/api/funds/${id}`, // funds:write
    admitClient: (id: string) => `/api/funds/${id}/clients`, // funds:assign_clients
    exitClient: (id: string, participationID: string) =>
      `/api/funds/${id}/clients/${participationID}`, // funds:assign_clients
    assetClasses: (id: string) => `/api/funds/${id}/asset-classes`, // funds:write
    valuations: (id: string) => `/api/funds/${id}/valuations`, // funds:read / funds:holdings_write
    holdings: (id: string, valuationID: string) =>
      `/api/funds/${id}/valuations/${valuationID}/holdings`, // funds:holdings_write
    /** A statement keyed row by row, recorded as a whole. */
    holdingsBulk: (id: string, valuationID: string) =>
      `/api/funds/${id}/valuations/${valuationID}/holdings/bulk`, // funds:holdings_write
    importHoldings: (id: string, valuationID: string) =>
      `/api/funds/${id}/valuations/${valuationID}/holdings/import`, // funds:holdings_write
    deleteHolding: (id: string, valuationID: string, holdingID: string) =>
      `/api/funds/${id}/valuations/${valuationID}/holdings/${holdingID}`, // funds:holdings_write
    finalise: (id: string, valuationID: string) =>
      `/api/funds/${id}/valuations/${valuationID}/finalise`, // funds:holdings_write
    holdingsReport: (id: string) => `/api/funds/${id}/holdings`, // funds:read
    holdingsCSV: (id: string) => `/api/funds/${id}/holdings.csv`, // funds:read
    holdingsExcel: (id: string) => `/api/funds/${id}/holdings.xlsx`, // funds:read
    holdingsPDF: (id: string) => `/api/funds/${id}/holdings.pdf`, // funds:read
    /** The fund divided among the people who own it. */
    unitHolders: (id: string) => `/api/funds/${id}/unit-holders`, // funds:read
  },
  // Contract notes and the settlements they carry — Conduct of Business
  // reg 14, whose deadline is the end of the next trading day.
  settlements: {
    list: (query?: string) => `/api/settlements${query ? `?${query}` : ""}`, // orders:read
    generate: "/api/settlements/generate", // orders:create
    issue: (id: string) => `/api/settlements/${id}/issue`, // orders:create
    delivery: (id: string) => `/api/settlements/${id}/delivery`, // orders:create
  },
  custodians: {
    list: "/api/custodians", // portfolios:read
    create: "/api/custodians", // portfolios:write
    update: (id: string) => `/api/custodians/${id}`, // portfolios:write
    /** Where a placement in this custodian and currency actually lands —
     *  ahead of posting anything. */
    cashAccount: (params: { custodian_id?: string; custodian?: string; currency: string }) =>
      `/api/custodians/cash-account?${new URLSearchParams(
        Object.fromEntries(Object.entries(params).filter(([, v]) => v)) as Record<string, string>,
      ).toString()}`, // portfolios:read
    /** Every account that lookup could ever land on, for a direct picker. */
    cashAccounts: "/api/custodians/cash-accounts", // portfolios:read
  },
  orders: {
    list: "/api/orders", // orders:read
    /** One book of the blotter, e.g. "Private Financing". */
    byAssetClass: (assetClass: string) =>
      `/api/orders?asset_class=${encodeURIComponent(assetClass)}`, // orders:read
    /** Every approved placement in one asset class, with its total. */
    assetClassSummary: (assetClass: string) =>
      `/api/orders/asset-class-summary?class=${encodeURIComponent(assetClass)}`, // orders:read
    /** Exact audit trail for one fixed deposit and its rollover lineage. */
    activity: (id: string) => `/api/orders/${id}/activity`, // orders:read
    /** One fixed deposit's month-by-month profit schedule. */
    profitSchedule: (id: string, asOf?: string) =>
      `/api/orders/${id}/profit-schedule${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ""}`, // orders:read
    /** Every fixed deposit one client holds, scheduled and combined in KES.
     *  Without a client, the whole book. */
    fixedDepositSchedule: (clientID?: string, asOf?: string) => {
      const query = new URLSearchParams();
      if (clientID) query.set("client_id", clientID);
      if (asOf) query.set("as_of", asOf);
      const suffix = query.toString();
      return `/api/orders/fixed-deposit-schedule${suffix ? `?${suffix}` : ""}`; // orders:read
    },
    /** How each asset class is captured — what the capture form renders from. */
    captureSpec: "/api/orders/capture-spec", // orders:read
    /** One sukuk order's pricing breakdown — clean/dirty split, accrued
     *  profit, coupon profile. */
    sukukDetail: (id: string) => `/api/orders/${id}/sukuk`, // orders:read
    /** One order exactly as it is on file — what an edit form seeds
     *  itself from. */
    detail: (id: string) => `/api/orders/${id}`, // orders:read
    create: "/api/orders", // orders:create
    /** Corrects an order's own terms — refused once anything has posted
     *  against it or it has rolled over. */
    update: (id: string) => `/api/orders/${id}`, // orders:create
    check: (id: string) => `/api/orders/${id}/check`, // orders:check
    approve: (id: string) => `/api/orders/${id}/approve`, // orders:approve
    reject: (id: string) => `/api/orders/${id}/reject`, // orders:check or orders:approve
    rollover: (id: string) => `/api/orders/${id}/rollover`, // orders:create
    liquidate: (id: string) => `/api/orders/${id}/liquidate`, // orders:create
    pushProfit: (id: string) => `/api/orders/${id}/push-profit`, // orders:create
    /** Every still-posted profit receipt against this one order — no
     *  permission beyond being signed in. */
    profitReceived: (id: string) => `/api/orders/${id}/profit-received`, // signed-in
    /** Accrue what has ended without receiving it — income, fees and tax
     *  payables raised, no cash moved. Any scheduled asset class. */
    accrueProfit: (id: string) => `/api/orders/${id}/accrue-profit`, // orders:create
    /** Seeding a historical placement's already-accrued profit at cutover —
     *  a one-time figure; refused once any profit has moved through this
     *  system. */
    openingAccruedProfit: (id: string) => `/api/orders/${id}/opening-accrued-profit`, // orders:create
    /** One financing facility's repayment schedule, on a reducing balance. */
    repaymentSchedule: (id: string, asOf?: string) =>
      `/api/orders/${id}/repayment-schedule${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ""}`, // orders:read
    /** Collects the next repayment now due on a facility. */
    recordRepayment: (id: string) => `/api/orders/${id}/record-repayment`, // orders:create
    /** Closes a facility out — settled early by the borrower, or written off. */
    closeFacility: (id: string) => `/api/orders/${id}/close-facility`, // orders:create
    /** Changes how a facility's profit divides, for what is not yet collected. */
    facilityProfitSplit: (id: string) => `/api/orders/${id}/profit-split`, // orders:create
    /** Renegotiates a fixed deposit's own profit rate, dated from the month
     *  it takes effect — a monthly rollover's own rate change. */
    rateChanges: (id: string) => `/api/orders/${id}/rate-changes`, // orders:create
    rateChange: (id: string, month: string) => `/api/orders/${id}/rate-changes/${month}`, // orders:create
    /** Fixes the rate a fixed deposit was raised at in the first place — not
     *  a renegotiation going forward, the figure having been wrong from day
     *  one (a cutover unit mismatch, say). Refused once a dated rate change
     *  is already on file. */
    fixedDepositRateCorrection: (id: string) => `/api/orders/${id}/fixed-deposit-rate`, // orders:create
    /** Renegotiates a fixed deposit's own client/bank split, dated from the
     *  month it takes effect — the same dated-change pattern as the rate
     *  above and a facility's own profit split. */
    shareChanges: (id: string) => `/api/orders/${id}/share-changes`, // orders:create
    shareChange: (id: string, month: string) => `/api/orders/${id}/share-changes/${month}`, // orders:create
    /** One sukuk holding's coupon calendar, the same shape a fixed deposit's
     *  profit-schedule reads — including its own client/bank split. */
    /** Collect the next accrued coupon into custody cash — refused until it
     *  has been accrued. */
    collectCoupon: (id: string) => `/api/orders/${id}/collect-coupon`, // orders:create
    couponSchedule: (id: string, asOf?: string) =>
      `/api/orders/${id}/coupon-schedule${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ""}`, // orders:read
    /** Renegotiates a sukuk holding's own client/bank split, dated from the
     *  month it takes effect — the same dated-change pattern the deposit
     *  split above uses. */
    sukukShareChanges: (id: string) => `/api/orders/${id}/sukuk-share-changes`, // orders:create
    sukukShareChange: (id: string, month: string) =>
      `/api/orders/${id}/sukuk-share-changes/${month}`, // orders:create
    delete: (id: string) => `/api/orders/${id}`, // orders:approve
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
    property: (id: string) => `/api/property/properties/${id}`, // portfolios:write
    propertyDocuments: (id: string) => `/api/property/properties/${id}/documents`, // portfolios:read / portfolios:write
    propertyDocument: (id: string, documentID: string) =>
      `/api/property/properties/${id}/documents/${documentID}`, // portfolios:write (delete)
    propertyDocumentDownload: (id: string, documentID: string) =>
      `/api/property/properties/${id}/documents/${documentID}/download`, // portfolios:read
    documents: "/api/property/documents", // portfolios:read
    tenants: "/api/property/tenants", // portfolios:read / portfolios:write
    leases: "/api/property/leases", // portfolios:read / portfolios:write
    rentSchedule: (leaseID: string, salesTaxPct?: number) =>
      `/api/property/leases/${leaseID}/rent-schedule${
        salesTaxPct != null ? `?sales_tax_pct=${salesTaxPct}` : ""
      }`, // portfolios:read
    leaseShareChanges: (leaseID: string) => `/api/property/leases/${leaseID}/share-changes`, // portfolios:write
    leaseShareChange: (leaseID: string, month: string) =>
      `/api/property/leases/${leaseID}/share-changes/${month}`, // portfolios:write
    leaseBaseShare: (leaseID: string) => `/api/property/leases/${leaseID}/share`, // portfolios:write
    leaseRateChanges: (leaseID: string) => `/api/property/leases/${leaseID}/rate-changes`, // portfolios:write
    leaseRateChange: (leaseID: string, month: string) =>
      `/api/property/leases/${leaseID}/rate-changes/${month}`, // portfolios:write
    rentInvoices: "/api/property/rent-invoices", // portfolios:read / accounting:write
    rentPayment: (invoiceID: string) => `/api/property/rent-invoices/${invoiceID}/payments`, // accounting:write
    expenses: "/api/property/expenses", // portfolios:read / accounting:write
    valuations: "/api/property/valuations", // portfolios:read / portfolios:write
  },
  accounting: {
    summary: "/api/accounting/summary", // accounting:read
    accounts: "/api/accounting/accounts", // accounting:read / accounting:write
    account: (code: string) => `/api/accounting/accounts/${code}`, // accounting:write (update / delete)
    transactions: "/api/accounting/transactions", // accounting:read / accounting:write
    /** Corrects a pending capture; refused once it has been posted. */
    updateTransaction: (id: string) => `/api/accounting/transactions/${id}`, // accounting:write
    postTransaction: (id: string) => `/api/accounting/transactions/${id}/post`, // accounting:post
    /** Raises the reversal of a posted journal: approved like any other
     *  journal while maker-checker is on. */
    reverseTransaction: (id: string) => `/api/accounting/transactions/${id}/reverse`, // accounting:write or accounting:post
    /** Sends a draft journal for approval (posts it at once with maker-checker off). */
    submitTransaction: (id: string) => `/api/accounting/transactions/${id}/submit`, // accounting:write
    /** Turns a draft or pending journal down, with a reason: a checker, or its maker withdrawing it. */
    rejectTransaction: (id: string) => `/api/accounting/transactions/${id}/reject`, // accounting:write or accounting:post
    /** A multi-line journal, saved as a draft or submitted for approval. */
    journals: "/api/accounting/journals", // accounting:write
    /** One journal with its lines and history; PUT edits a draft or pending one. */
    journalById: (id: string) => `/api/accounting/journals/${id}`, // accounting:read / accounting:write
    /** Reverses the posted transaction and captures its replacement at the
     *  corrected figure in one call, left pending for a different checker
     *  to post. */
    correctTransaction: (id: string) => `/api/accounting/transactions/${id}/correct`, // accounting:post
    /** Redates a profit receipt alone — no permission beyond being signed
     *  in, unlike correctTransaction above. */
    correctProfitReceivedDate: (id: string) => `/api/accounting/transactions/${id}/correct-date`, // signed-in
    overview: "/api/accounting/overview", // accounting:read
    invoices: "/api/accounting/invoices", // accounting:read / accounting:write
    invoicePayment: (id: string) => `/api/accounting/invoices/${id}/payments`, // accounting:write
    bills: "/api/accounting/bills", // accounting:read / accounting:write
    billPayment: (id: string) => `/api/accounting/bills/${id}/payments`, // accounting:write
    banking: "/api/accounting/banking", // accounting:read
    /** Current balance on each payable a profit-share accrual raises
     *  (SIBK's own fee, the custodian's fee, the final withholding tax). */
    profitSharePayables: "/api/accounting/profit-share-payables", // accounting:read
    /** Clears part or all of those payables out of cash. */
    settleProfitSharePayables: "/api/accounting/profit-share-payables/settle", // accounting:post
    clientFunds: "/api/accounting/client-funds", // accounting:read
    statement: "/api/accounting/statement", // accounting:read
    investments: "/api/accounting/investments", // accounting:read
    journal: "/api/accounting/journal", // accounting:read
    /**
     * The universe's Cash section, or one custody account narrowed by
     * date: pass `account` for a single account's statement, `from` / `to`
     * to narrow its window. No account named returns every one of them.
     * `portfolio_id` / `client_id` narrow further, to only the postings
     * that belong to one portfolio or one client — a leg carries neither
     * on its own, so the Go side joins back to the transaction it belongs
     * to when either is given.
     */
    cashStatements: (params?: {
      account?: string;
      from?: string;
      to?: string;
      portfolio_id?: string;
      client_id?: string;
    }) => {
      const query = new URLSearchParams();
      if (params?.account) query.set("account", params.account);
      if (params?.from) query.set("from", params.from);
      if (params?.to) query.set("to", params.to);
      if (params?.portfolio_id) query.set("portfolio_id", params.portfolio_id);
      if (params?.client_id) query.set("client_id", params.client_id);
      const suffix = query.toString();
      return `/api/accounting/cash-statements${suffix ? `?${suffix}` : ""}`; // accounting:read
    },
    /**
     * The Cash segment's control account: every custody cash account
     * consolidated from the position as at `as_at` (the close of business
     * that day), each movement since labelled with the asset class behind
     * it. Reads in the book's base currency, since one running balance
     * cannot span a KES account and a USD one in anything else.
     * `portfolio_id` / `client_id` narrow it the same way cashStatements
     * does.
     */
    cashControl: (params?: { as_at?: string; to?: string; portfolio_id?: string; client_id?: string }) => {
      const query = new URLSearchParams();
      if (params?.as_at) query.set("as_at", params.as_at);
      if (params?.to) query.set("to", params.to);
      if (params?.portfolio_id) query.set("portfolio_id", params.portfolio_id);
      if (params?.client_id) query.set("client_id", params.client_id);
      const suffix = query.toString();
      return `/api/accounting/cash-control${suffix ? `?${suffix}` : ""}`; // accounting:read
    },
    trialBalance: "/api/accounting/trial-balance", // accounting:read
    profitAndLoss: "/api/accounting/profit-and-loss", // accounting:read
    balanceSheet: "/api/accounting/balance-sheet", // accounting:read
    fxRevaluation: "/api/accounting/fx-revaluation", // accounting:write
    reconciliation: "/api/accounting/reconciliation", // accounting:read
    /** The client statement read as a run of periods, not one flat list. */
    statementPeriods: "/api/accounting/statement/periods", // accounting:read
    /** How a client-funds balance as of one date was arrived at. */
    balanceBreakdown: "/api/accounting/balance-breakdown", // accounting:read
    /** SIBK's own profit-share account, period by period. */
    firmStatement: "/api/accounting/firm-statement", // accounting:read
    /** The income statement read period by period, for comparison. */
    comparison: "/api/accounting/comparison", // accounting:read
    /** The postings behind one figure on any statement. */
    drilldown: "/api/accounting/drilldown", // accounting:read
    /**
     * A client's historical position, captured as a batch of balanced
     * lines before any of them reach the ledger. Create/list/get/delete
     * take the legacy-import grant; posting and reversing a posted batch
     * take the posting right instead, the same split backfill-opening-cash
     * uses.
     */
    openingBalanceBatches: (params?: { client_id?: string; portfolio_id?: string }) => {
      const query = new URLSearchParams();
      if (params?.client_id) query.set("client_id", params.client_id);
      if (params?.portfolio_id) query.set("portfolio_id", params.portfolio_id);
      const suffix = query.toString();
      return `/api/accounting/opening-balance-batches${suffix ? `?${suffix}` : ""}`; // portfolios:legacy_import
    },
    openingBalanceBatch: (id: string) => `/api/accounting/opening-balance-batches/${id}`, // portfolios:legacy_import
    /** Reads an uploaded workbook into a batch preview — nothing is saved. */
    parseOpeningBalanceWorkbook:
      "/api/accounting/opening-balance-batches/parse-excel", // portfolios:legacy_import
    /** A downloadable example of that same workbook shape. */
    openingBalanceTemplate:
      "/api/accounting/opening-balance-batches/template.xlsx", // portfolios:legacy_import
    postOpeningBalanceBatch: (id: string) =>
      `/api/accounting/opening-balance-batches/${id}/post`, // accounting:post
    reverseOpeningBalanceBatch: (id: string) =>
      `/api/accounting/opening-balance-batches/${id}/reverse`, // accounting:post
  },
  /**
   * The four-CSV client cutover wizard (holdings.csv, lines.csv,
   * custodian_balances.csv, custodian_positions.csv) that replaces
   * accounting.openingBalanceBatches above. Validating and submitting take
   * the legacy-import grant; approving and rejecting take the posting
   * right instead — and, unlike an opening-balance batch, self-approval is
   * refused server-side, so the same person cannot do every step alone.
   */
  onboarding: {
    validate: "/api/onboarding/validate", // portfolios:legacy_import
    batches: (params?: { client_id?: string }) => {
      const query = new URLSearchParams();
      if (params?.client_id) query.set("client_id", params.client_id);
      const suffix = query.toString();
      return `/api/onboarding/batches${suffix ? `?${suffix}` : ""}`; // portfolios:legacy_import
    },
    batch: (id: string) => `/api/onboarding/batches/${id}`, // portfolios:legacy_import
    approveBatch: (id: string) => `/api/onboarding/batches/${id}/approve`, // accounting:post
    rejectBatch: (id: string) => `/api/onboarding/batches/${id}/reject`, // accounting:post
    /** A downloadable example of one of the four files — file is one of
     *  holdings, lines, custodian_balances, custodian_positions. */
    template: (file: string) => `/api/onboarding/templates/${file}.csv`,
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
    /** The rate a valuation on a past date converts at — the figure published
     *  on that date, not today's. */
    rateAsAt: "/api/fx/rate",
  },
  reports: {
    portfoliosPdf: "/api/reports/portfolios/pdf", // reports:generate
    portfoliosEmail: "/api/reports/portfolios/email", // reports:generate
    /** Profit, tax and net by period. Without a client, the whole book. */
    portfoliosProfit: (clientID?: string, period?: string, asOf?: string) => {
      const query = new URLSearchParams();
      if (clientID) query.set("client_id", clientID);
      if (period) query.set("period", period);
      if (asOf) query.set("as_of", asOf);
      const suffix = query.toString();
      return `/api/reports/portfolios/profit${suffix ? `?${suffix}` : ""}`; // reports:generate
    },
  },
  /** The CMA Risk-Based Capital Adequacy return. */
  cma: {
    list: "/api/reports/cma", // cma_reports:read
    create: "/api/reports/cma", // cma_reports:write
    detail: (id: string) => `/api/reports/cma/${id}`, // cma_reports:read
    update: (id: string) => `/api/reports/cma/${id}`, // cma_reports:write
    approve: (id: string) => `/api/reports/cma/${id}/approve`, // cma_reports:approve
    reopen: (id: string) => `/api/reports/cma/${id}/reopen`, // cma_reports:approve
    export: (id: string) => `/api/reports/cma/${id}/export`, // cma_reports:read
    // The returns calendar, reg 40: when each of the six returns it lists
    // is due, who owns it, and whether it has gone.
    returnTypes: "/api/reports/cma/calendar/return-types", // cma_reports:read
    calendar: (query?: string) =>
      `/api/reports/cma/calendar${query ? `?${query}` : ""}`, // cma_reports:read
    rebuildCalendar: "/api/reports/cma/calendar/rebuild", // cma_reports:write
    setReturnOwner: (id: string) => `/api/reports/cma/calendar/${id}/owner`, // cma_reports:write
    startReturn: (id: string) => `/api/reports/cma/calendar/${id}/start`, // cma_reports:write
    submitReturn: (id: string) => `/api/reports/cma/calendar/${id}/submit`, // cma_reports:approve
    signOffReturn: (id: string) => `/api/reports/cma/calendar/${id}/sign-off`, // cma_reports:approve
  },
  // The client-portfolio ledger: positions and cash derived from posted
  // entries, and the register of trust accounts client money moves through.
  ledger: {
    accounts: "/api/ledger/accounts", // ledger:read
    positions: (portfolioID: string) =>
      `/api/ledger/portfolios/${portfolioID}/positions`, // ledger:read
    cash: (portfolioID: string) =>
      `/api/ledger/portfolios/${portfolioID}/cash`, // ledger:read
    trialBalance: "/api/ledger/trial-balance", // ledger:read
    transactions: "/api/ledger/transactions", // ledger:read
    transaction: (id: string) => `/api/ledger/transactions/${id}`, // ledger:read
    drafts: "/api/ledger/drafts", // ledger:read
    draft: (id: string) => `/api/ledger/drafts/${id}`, // ledger:read
    submitDraft: (id: string) => `/api/ledger/drafts/${id}/submit`, // ledger:write
    approveDraft: (id: string) => `/api/ledger/drafts/${id}/approve`, // ledger:post
    rejectDraft: (id: string) => `/api/ledger/drafts/${id}/reject`, // ledger:post
    parity: "/api/ledger/parity", // ledger:read
    divergences: "/api/ledger/positions/divergences", // ledger:read
    // When the book's profit is next due, by asset class and by month.
    expectedIncome: (query?: string) =>
      `/api/ledger/expected-income${query ? `?${query}` : ""}`, // ledger:read
    rebuildExpectedIncome: "/api/ledger/expected-income/rebuild", // ledger:write
  },
  cashFlows: {
    list: "/api/client-cash-flows", // ledger:read
    create: "/api/client-cash-flows", // ledger:write
    detail: (id: string) => `/api/client-cash-flows/${id}`, // ledger:read
  },
  cashAccounts: {
    forPortfolio: (portfolioID: string) =>
      `/api/portfolios/${portfolioID}/cash-accounts`, // cash_accounts:read
    create: (portfolioID: string) =>
      `/api/portfolios/${portfolioID}/cash-accounts`, // cash_accounts:write
    update: (id: string) => `/api/cash-accounts/${id}`, // cash_accounts:write
    // The only route to the full account number, and every read is audited.
    revealNumber: (id: string) => `/api/cash-accounts/${id}/number`, // cash_accounts:reveal
  },
  // The security master, the issuer register and the business calendar —
  // Phase 1 of docs/PHASE_3_4_SPEC.md.
  securities: {
    list: "/api/securities", // securities:read
    create: "/api/securities", // securities:write
    detail: (id: string) => `/api/securities/${id}`, // securities:read
    update: (id: string) => `/api/securities/${id}`, // securities:write
    approve: (id: string) => `/api/securities/${id}/approve`, // securities:approve
    suspend: (id: string) => `/api/securities/${id}/suspend`, // securities:approve
    retire: (id: string) => `/api/securities/${id}/retire`, // securities:approve
    shariah: (id: string) => `/api/securities/${id}/shariah`, // shariah:review
  },
  // The price master. Three grants rather than two: loading a feed and
  // setting a price by hand are different acts, and the second is split into
  // asking and agreeing.
  prices: {
    ingest: "/api/prices", // prices:write
    feed: "/api/prices/feed", // prices:write
    feedLayouts: "/api/prices/feed-layouts", // prices:read
    exceptions: "/api/prices/exceptions", // prices:read
    stalenessRules: "/api/prices/staleness-rules", // prices:read
    setStalenessRule: (assetClass: string) =>
      `/api/prices/staleness-rules/${assetClass}`, // prices:override_approve
    overrides: "/api/prices/overrides", // prices:read; prices:override to raise
    approveOverride: (id: string) => `/api/prices/overrides/${id}/approve`, // prices:override_approve
    rejectOverride: (id: string) => `/api/prices/overrides/${id}/reject`, // prices:override_approve
    /** A security's own price history, superseded rows included. */
    forSecurity: (securityId: string) => `/api/securities/${securityId}/prices`, // prices:read
    /** The figure a valuation would use on a date, with its age. */
    asAt: (securityId: string) => `/api/securities/${securityId}/price`, // prices:read
  },
  // Per-portfolio valuation. Distinct from /api/valuation/run in
  // operations.ts, which totals the firm's own book: this is one NAV per
  // portfolio per date, with every input it was struck on stored beside it.
  valuations: {
    list: "/api/valuations", // valuation:read
    run: "/api/valuations/run", // valuation:run
    detail: (id: string) => `/api/valuations/${id}`, // valuation:read
    finalise: (id: string) => `/api/valuations/${id}/finalise`, // valuation:finalise
    /** The live valuation on or before a date — what a statement reads. */
    forPortfolio: (portfolioId: string) =>
      `/api/portfolios/${portfolioId}/valuation`, // valuation:read
  },
  fees: {
    terms: "/api/fees/terms", // fees:read; fees:write to set
    accruals: "/api/fees/accruals", // fees:read
    runAccrual: "/api/fees/accruals/run", // fees:accrue
    /** Which schedule applied on a date, after portfolio-then-fund-then-firm. */
    inForce: (portfolioId: string) =>
      `/api/portfolios/${portfolioId}/fee-terms`, // fees:read
  },
  // The day close. The preflight is the checklist of what is outstanding;
  // the lock is what makes the day's figures final, and after it a backdated
  // write is refused by the database itself.
  dayClose: {
    calendar: "/api/day-close", // dayclose:preflight
    detail: (date: string) => `/api/day-close/${date}`, // dayclose:preflight
    attempts: (date: string) => `/api/day-close/${date}/attempts`, // dayclose:preflight
    preflight: (date: string) => `/api/day-close/${date}/preflight`, // dayclose:preflight
    lock: (date: string) => `/api/day-close/${date}/lock`, // dayclose:lock
    reopenRequests: "/api/day-close/reopen-requests", // dayclose:preflight
    requestReopen: (date: string) => `/api/day-close/${date}/reopen-requests`, // dayclose:reopen
    decideReopen: (id: string) =>
      `/api/day-close/reopen-requests/${id}/decide`, // dayclose:reopen_approve
    reopen: (date: string) => `/api/day-close/${date}/reopen`, // dayclose:reopen
  },
  // The trust reconciliation (Conduct of Business regs 28 to 30). The
  // preparer and the signatory are different people, and the server refuses
  // it otherwise.
  // Mounted at /trust-reconciliation on the backend rather than
  // /reconciliation: that path already serves the firm-wide control-total
  // check under /api/accounting/reconciliation and (as a legacy alias)
  // /api/reconciliation, and the two are genuinely different things — one
  // totals the firm's own book, this proves one trust account's statement
  // against the ledger.
  reconciliation: {
    list: "/api/trust-reconciliation", // reconciliation:read
    detail: (id: string) => `/api/trust-reconciliation/${id}`, // reconciliation:read
    signOff: (id: string) => `/api/trust-reconciliation/${id}/sign-off`, // reconciliation:sign_off
    statements: "/api/trust-reconciliation/statements", // reconciliation:read; prepare to load
    statement: (id: string) => `/api/trust-reconciliation/statements/${id}`, // reconciliation:read
    runCash: "/api/trust-reconciliation/cash/run", // reconciliation:prepare
    breaks: "/api/trust-reconciliation/breaks", // reconciliation:read
    assignBreak: (id: string) =>
      `/api/trust-reconciliation/breaks/${id}/assign`, // reconciliation:prepare
    resolveBreak: (id: string) =>
      `/api/trust-reconciliation/breaks/${id}/resolve`, // reconciliation:prepare
  },
  // What a portfolio may hold, and the breaches when it does not. The day
  // cannot close while a breach is unreviewed.
  mandateRules: {
    list: "/api/mandate-rules", // mandate_rules:read
    create: "/api/mandate-rules", // mandate_rules:write
    sweep: "/api/mandate-rules/sweep", // mandate_rules:write
    breaches: "/api/mandate-rules/breaches", // mandate_rules:read
    reviewBreach: (id: string) =>
      `/api/mandate-rules/breaches/${id}/review`, // mandate_rules:review
    /** Every rule in force measured against one portfolio. */
    evaluate: (portfolioId: string) =>
      `/api/portfolios/${portfolioId}/mandate`, // mandate_rules:read
  },
  // What a client of a given risk tolerance may be sold at all — the rules
  // behind reg 4's suitability check, held as data rather than code.
  suitability: {
    matrix: "/api/compliance/suitability-matrix", // suitability_matrix:read
    cell: (riskTolerance: string, instrumentType: string) =>
      `/api/compliance/suitability-matrix/${encodeURIComponent(riskTolerance)}/${encodeURIComponent(instrumentType)}`, // suitability_matrix:write
  },
  benchmarks: {
    list: "/api/benchmarks", // prices:read
    create: "/api/benchmarks", // prices:write
    deactivate: (id: string) => `/api/benchmarks/${id}`, // prices:write
    levels: (id: string) => `/api/benchmarks/${id}/levels`, // prices:read
  },
  // Model portfolios, drift and rebalancing. Nothing here places an order:
  // a model is stated at asset-class level, and which instrument to trade
  // is a dealer's decision taken on the orders screen.
  models: {
    list: (query?: string) => `/api/models${query ? `?${query}` : ""}`, // portfolios:read
    create: "/api/models", // portfolios:write
    detail: (id: string) => `/api/models/${id}`, // portfolios:read
    allocation: (id: string) => `/api/models/${id}/allocation`, // portfolios:write
    approve: (id: string) => `/api/models/${id}/approve`, // portfolios:partial_approve
    retire: (id: string) => `/api/models/${id}/retire`, // portfolios:partial_approve
    drift: (query?: string) => `/api/models/drift${query ? `?${query}` : ""}`, // portfolios:read
    rebalance: (query?: string) =>
      `/api/models/rebalance${query ? `?${query}` : ""}`, // portfolios:read
    assign: (portfolioID: string) =>
      `/api/portfolios/${portfolioID}/model`, // portfolios:allocate
  },
  // What a mandate actually returned, against the index it is measured on.
  performance: {
    portfolio: (portfolioID: string, query?: string) =>
      `/api/performance/portfolios/${portfolioID}${query ? `?${query}` : ""}`, // reports:generate
  },
  issuers: {
    list: "/api/issuers", // securities:read
    create: "/api/issuers", // securities:write
    update: (id: string) => `/api/issuers/${id}`, // securities:write
  },
  calendars: {
    detail: (code: string) => `/api/calendars/${code}`, // calendar:read
    holidays: (code: string) => `/api/calendars/${code}/holidays`, // calendar:write
    removeHoliday: (code: string, date: string) =>
      `/api/calendars/${code}/holidays/${date}`, // calendar:write
    settlementRules: "/api/settlement-rules", // calendar:write
    settlementDate: "/api/settlement-date", // calendar:read
  },
  // The two governance registers the CMA requires of a market intermediary:
  // complaints (Conduct of Business reg 16) and conflicts of interest (reg 12).
  complaints: {
    list: "/api/complaints", // complaints:read
    overview: "/api/complaints/overview", // complaints:read
    create: "/api/complaints", // complaints:write
    sweep: "/api/complaints/sweep", // complaints:escalate
    detail: (id: string) => `/api/complaints/${id}`, // complaints:read
    updates: (id: string) => `/api/complaints/${id}/updates`, // complaints:write
    status: (id: string) => `/api/complaints/${id}/status`, // complaints:write
    resolve: (id: string) => `/api/complaints/${id}/resolve`, // complaints:write
    owner: (id: string) => `/api/complaints/${id}/owner`, // complaints:write
    close: (id: string) => `/api/complaints/${id}/close`, // complaints:close
    reopen: (id: string) => `/api/complaints/${id}/reopen`, // complaints:close
    escalate: (id: string) => `/api/complaints/${id}/escalate`, // complaints:escalate
  },
  conflicts: {
    list: "/api/conflicts", // conflicts:read
    overview: "/api/conflicts/overview", // conflicts:read
    create: "/api/conflicts", // conflicts:write
    detail: (id: string) => `/api/conflicts/${id}`, // conflicts:read
    mitigate: (id: string) => `/api/conflicts/${id}/mitigate`, // conflicts:write
    disclose: (id: string) => `/api/conflicts/${id}/disclose`, // conflicts:write
    review: (id: string) => `/api/conflicts/${id}/review`, // conflicts:review
    close: (id: string) => `/api/conflicts/${id}/close`, // conflicts:review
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
    /** Maker-checker and the figures source: read by anyone signed in. */
    settings: "/api/admin/settings", // GET: signed in · PUT: admin:settings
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
  adminSettings: "admin:settings",

  // The onboarding chain puts each decision on a desk that does not build
  // client files: the risk officer decides on the AML score, and legal's
  // approval is what puts the client on the books.
  onboardingRiskDecide: "onboarding:risk_decide",
  onboardingApprove: "onboarding:approve",
  onboardingActivate: "onboarding:activate",

  // The two risk assessments are owned by different people on purpose:
  // Compliance screens the entity and decides on it, the Accountant prepares
  // the books assessment and the Finance Manager reviews it.
  complianceRiskRead: "compliance_risk:read",
  complianceRiskScreen: "compliance_risk:screen",
  complianceRiskDecide: "compliance_risk:decide",
  financialRiskRead: "financial_risk:read",
  financialRiskAssess: "financial_risk:assess",
  financialRiskReview: "financial_risk:review",

  // The customer AML/CFT/CPF assessment run at onboarding. Configuring the
  // weighted grid it scores against is held apart from assessing against it:
  // an assessor who could move the weights could make any customer come out
  // wherever suited them, so only administrators and the risk/compliance
  // desk hold aml_risk:configure.
  amlRiskRead: "aml_risk:read",
  amlRiskAssess: "aml_risk:assess",
  amlRiskReview: "aml_risk:review",
  amlRiskConfigure: "aml_risk:configure",

  kycExceptionRequest: "kyc:exception_request",
  kycExceptionApprove: "kyc:exception_approve",

  riskAppetiteRead: "risk_appetite:read",
  riskAppetiteWrite: "risk_appetite:write",
  riskAppetitePublish: "risk_appetite:publish",

  ipsRead: "ips:read",
  ipsWrite: "ips:write",
  ipsPublish: "ips:publish",
  assetClassesWrite: "asset_classes:write",
  fundsRead: "funds:read",
  fundsWrite: "funds:write",
  fundsAssignClients: "funds:assign_clients",
  fundsHoldingsWrite: "funds:holdings_write",
  portfoliosActivate: "portfolios:activate",
  portfoliosAllocate: "portfolios:allocate",
  portfoliosAssign: "portfolios:assign",
  portfoliosPartialApprove: "portfolios:partial_approve",
  portfoliosLegacyImport: "portfolios:legacy_import",

  cmaReportsRead: "cma_reports:read",
  cmaReportsWrite: "cma_reports:write",
  cmaReportsApprove: "cma_reports:approve",

  // Logging a complaint is open to every desk that could take one; closing
  // and reporting one are not, and the service refuses a closure by the
  // complaint's own owner on top of the permission the route checks.
  complaintsRead: "complaints:read",
  complaintsWrite: "complaints:write",
  complaintsClose: "complaints:close",
  complaintsEscalate: "complaints:escalate",

  // Anyone may declare a conflict they have spotted — most are spotted by the
  // person in them. Reviewing the register is held apart from raising it.
  conflictsRead: "conflicts:read",
  conflictsWrite: "conflicts:write",
  conflictsReview: "conflicts:review",

  // A desk that wants to trade an instrument may add it to the master; a
  // different desk admits it to the tradeable universe, and the service
  // refuses an approval by whoever added it.
  securitiesRead: "securities:read",
  securitiesWrite: "securities:write",
  securitiesApprove: "securities:approve",

  // The working week and the settlement cycles. Writing moves every
  // settlement date in the book, so it sits with operations and finance.
  calendarRead: "calendar:read",
  calendarWrite: "calendar:write",

  // The client-portfolio ledger. Capturing an entry and posting one are
  // separate grants, and holding both still does not let one person post
  // unaided — the service refuses a posting by whoever captured it.
  ledgerRead: "ledger:read",
  ledgerWrite: "ledger:write",
  ledgerPost: "ledger:post",
  ledgerReverse: "ledger:reverse",

  // The register of trust accounts (Conduct of Business regs 28 to 30).
  // Reading an account number in full is held narrowly and audited.
  cashAccountsRead: "cash_accounts:read",
  cashAccountsWrite: "cash_accounts:write",
  cashAccountsReveal: "cash_accounts:reveal",

  // The price master. Reading is wide, because a price is what every
  // valuation and statement is read off. Setting one by hand is split in two
  // so the figure a valuation turns on carries two names, and the staleness
  // windows sit with the approving grant — widening a window is how a stale
  // book stops looking stale.
  pricesRead: "prices:read",
  pricesWrite: "prices:write",
  pricesOverride: "prices:override",
  pricesOverrideApprove: "prices:override_approve",

  // Valuation. Running a NAV and signing it off are separate grants, because
  // a draft gets run repeatedly while prices are chased and only one of those
  // runs is the figure a client statement is printed from.
  valuationRead: "valuation:read",
  valuationRun: "valuation:run",
  valuationFinalise: "valuation:finalise",

  // The day close. Reading the preflight is wide — it is the report of what
  // is outstanding, and every desk with something on it needs to see it.
  // Locking is narrow, and reopening a locked day needs both the grant and an
  // approved request: it is the one act that lets published figures change.
  dayCloseRead: "dayclose:preflight",
  dayCloseLock: "dayclose:lock",
  dayCloseReopen: "dayclose:reopen",
  dayCloseReopenApprove: "dayclose:reopen_approve",

  // The trust reconciliation (Conduct of Business regs 28 to 30). Preparing
  // one and signing it off are separate grants, and the server refuses a
  // sign-off by whoever prepared it.
  reconRead: "reconciliation:read",
  reconPrepare: "reconciliation:prepare",
  reconSignOff: "reconciliation:sign_off",

  // What a portfolio may hold. Writing a rule belongs to the mandate owner;
  // reviewing a breach is the risk desk's judgement.
  mandateRulesRead: "mandate_rules:read",
  mandateRulesWrite: "mandate_rules:write",
  // What a client of a given risk tolerance may be sold at all — read by
  // every pre-trade check, so widening a cell is its own grant.
  suitabilityMatrixRead: "suitability_matrix:read",
  suitabilityMatrixWrite: "suitability_matrix:write",
  mandateBreachReview: "mandate_rules:review",

  // The fee schedules, and the accrual that makes a fee a liability as it is
  // earned. Setting what a client is charged sits with finance; accruing
  // against it is operational.
  feesRead: "fees:read",
  feesWrite: "fees:write",
  feesAccrue: "fees:accrue",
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
