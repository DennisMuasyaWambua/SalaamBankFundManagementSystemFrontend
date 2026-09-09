export const REPORTS = [
  { title: "Management Pack", description: "AUM, performance, profit, allocation, liquidity." },
  { title: "Portfolio Statement", description: "Holdings, transactions, income and valuation." },
  { title: "RBA Reporting", description: "Scheme investments, limits and compliance data." },
  { title: "CMA Reporting", description: "Investment and client asset information." },
  { title: "Profit Report", description: "Realised, accrued and unrealised profit by asset." },
  { title: "Custodian Reconciliation", description: "Matched items and outstanding exceptions." },
  { title: "Maturity Report", description: "Upcoming maturities and liquidity forecast." },
  { title: "Shariah Report", description: "Screening, certificates and purification." },
];

export const ADMIN_CARDS = [
  {
    title: "User Management",
    description:
      "Create users and assign Maker, Checker, Approver, Shariah, Compliance and Read-only roles.",
    action: "Manage",
  },
  {
    title: "Approval Matrix",
    description: "Set approval thresholds by product, amount and portfolio.",
    action: "Configure",
  },
  {
    title: "Custodian Setup",
    description: "Configure two custodians, statement formats and reconciliation rules.",
    action: "Configure",
  },
  {
    title: "Document Repository",
    description: "Centralise contracts, confirmations, IPS, certificates and valuations.",
    action: "Open",
  },
  {
    title: "Integrations",
    description: "Bank, custodian, market data, accounting and notification interfaces.",
    action: "Configure",
  },
  {
    title: "Data & Security",
    description: "Access logs, encryption, backups, retention and segregation of duties.",
    action: "Manage",
  },
];

/** Roles seeded by services.SeedRolesAndUser. */
export const SYSTEM_ROLES = [
  "ADMIN",
  "CEO",
  "DIRECTOR",
  "FINANCE MANAGER",
  "RISK",
  "LEGAL",
  "ACCOUNT",
  "DEFAULT USER",
];
