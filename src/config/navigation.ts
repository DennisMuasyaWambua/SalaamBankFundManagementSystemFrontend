/** Sidebar structure, matching the approved prototype's information architecture. */

export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const NAVIGATION: NavSection[] = [
  {
    items: [{ label: "Dashboard", href: "/dashboard", icon: "▦" }],
  },
  {
    title: "CLIENT & FUND SETUP",
    items: [
      { label: "Clients", href: "/clients", icon: "♙" },
      { label: "Funds / Portfolios", href: "/portfolios", icon: "◉" },
      { label: "IPS & Mandates", href: "/ips", icon: "▤" },
    ],
  },
  {
    title: "INVESTMENT MANAGEMENT",
    items: [
      { label: "Investment Pipeline", href: "/pipeline", icon: "◇" },
      { label: "Property", href: "/property", icon: "⌂" },
      { label: "Sukuk", href: "/sukuk", icon: "◆" },
      { label: "Fixed Deposits", href: "/fixed-deposits", icon: "▣" },
      { label: "Mansa X", href: "/mansa-x", icon: "●" },
      { label: "Private Financing", href: "/financing", icon: "◈" },
    ],
  },
  {
    title: "OPERATIONS",
    items: [
      { label: "Orders & Execution", href: "/orders", icon: "↗" },
      { label: "Income & Cash", href: "/cash", icon: "₵" },
      { label: "Valuation & NAV", href: "/valuation", icon: "⌁" },
      { label: "Custody & Reconciliation", href: "/custody", icon: "⇄" },
      { label: "Maturity & Liquidity", href: "/maturity", icon: "◷" },
    ],
  },
  {
    title: "CONTROL",
    items: [
      { label: "Shariah", href: "/shariah", icon: "☪" },
      { label: "Risk & Limits", href: "/risk", icon: "⚖" },
      { label: "CMA / RBA Compliance", href: "/compliance", icon: "✓" },
      { label: "Approvals", href: "/approvals", icon: "☑" },
      { label: "Audit Trail", href: "/audit", icon: "⌕" },
    ],
  },
  {
    title: "REPORTING",
    items: [
      { label: "Reports", href: "/reports", icon: "▥" },
      { label: "Administration", href: "/admin", icon: "⚙" },
    ],
  },
];
