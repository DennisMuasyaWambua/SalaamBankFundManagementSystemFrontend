/**
 * Administration cards that have no endpoint behind them yet. Users and roles
 * are live and handled separately on the admin screen.
 */
export const ADMIN_CARDS = [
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
