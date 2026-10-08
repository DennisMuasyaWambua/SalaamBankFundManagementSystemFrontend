import { slugForAssetClassCode } from "@/config/asset-classes";
import { PERMISSIONS } from "@/lib/api/endpoints";

/**
 * Sidebar structure. Each entry names the permission its screen needs, so the
 * navigation reflects what the signed-in role can actually reach — the Go
 * routes enforce the same permission regardless.
 */

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  permission: string;
  /** A sub-dropdown under this item — the investment universe's own classes. */
  children?: { label: string; href: string }[];
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

/**
 * The sidebar structure, built fresh with the live investment universe: the
 * Investment Universe dropdown lists exactly the classes on the asset-classes
 * register (retired ones left out), so the two never drift apart the way a
 * hardcoded copy of the list eventually would.
 */
export function buildNavigation(
  assetClasses: { code: string; name: string }[],
): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.href === "/asset-classes"
        ? {
            ...item,
            children: assetClasses.map((assetClass) => ({
              label: assetClass.name,
              href: `/asset-classes/${slugForAssetClassCode(assetClass.code)}`,
            })),
          }
        : item,
    ),
  }));
}

export const NAVIGATION: NavSection[] = [
  {
    items: [
      { label: "Dashboard", href: "/dashboard", icon: "▦", permission: PERMISSIONS.dashboardRead },
    ],
  },
  {
    // Taking a client on: the file, what it is screened against, and whether
    // it stands up. These belong together because they are one piece of work.
    title: "CLIENT SETUP",
    items: [
      { label: "Clients", href: "/clients", icon: "♙", permission: PERMISSIONS.clientsRead },
      {
        label: "Compliance Risk",
        href: "/risk/compliance",
        icon: "⛨",
        permission: PERMISSIONS.complianceRiskRead,
      },
      {
        label: "Financial Risk",
        href: "/risk/financial",
        icon: "⌸",
        permission: PERMISSIONS.financialRiskRead,
      },
      {
        // The weighted grid every customer AML assessment scores against.
        // Readable by anyone who assesses; the weights and the value→rating
        // tables are set only by an administrator or the senior risk officer,
        // so the officer deciding on a score cannot move what produced it.
        label: "AML Risk Model",
        href: "/risk/aml-model",
        icon: "⚖",
        permission: PERMISSIONS.amlRiskRead,
      },
      { label: "KYC Monitoring", href: "/kyc", icon: "⚑", permission: PERMISSIONS.clientsRead },
      { label: "CMA / RBA Compliance", href: "/compliance", icon: "✓", permission: PERMISSIONS.complianceRead },
    ],
  },
  {
    title: "INVESTMENT MANAGEMENT",
    items: [
      { label: "Funds", href: "/funds", icon: "◎", permission: PERMISSIONS.fundsRead },
      { label: "Portfolios", href: "/portfolios", icon: "◉", permission: PERMISSIONS.portfoliosRead },
      { label: "IPS & Mandates", href: "/ips", icon: "▤", permission: PERMISSIONS.ipsRead },
      {
        label: "Investment Universe",
        href: "/asset-classes",
        icon: "◫",
        permission: PERMISSIONS.portfoliosRead,
        // Filled in by buildNavigation with the live register's own classes.
        children: [],
      },
      // { label: "Investment Pipeline", href: "/pipeline", icon: "◇", permission: PERMISSIONS.ordersRead },
      // { label: "Property", href: "/property", icon: "⌂", permission: PERMISSIONS.portfoliosRead },
      // { label: "Sukuk", href: "/sukuk", icon: "◆", permission: PERMISSIONS.portfoliosRead },
      // { label: "Wakala Fixed Deposits", href: "/fixed-deposits", icon: "▣", permission: PERMISSIONS.portfoliosRead },
      // { label: "Special Fund", href: "/special-fund", icon: "●", permission: PERMISSIONS.portfoliosRead },
      // { label: "Private Financing", href: "/financing", icon: "◈", permission: PERMISSIONS.portfoliosRead },
    ],
  },
  {
    title: "OPERATIONS",
      items: [
      { label: "Orders & Execution", href: "/orders", icon: "↗", permission: PERMISSIONS.ordersRead },
      { label: "Income & Cash", href: "/cash", icon: "₵", permission: PERMISSIONS.portfoliosRead },
      { label: "Valuation & NAV", href: "/valuation", icon: "⌁", permission: PERMISSIONS.portfoliosRead },
      { label: "Custody & Reconciliation", href: "/custody", icon: "⇄", permission: PERMISSIONS.portfoliosRead },
      { label: "Maturity & Liquidity", href: "/maturity", icon: "◷", permission: PERMISSIONS.portfoliosRead },
    ],
  },
  {
    title: "CONTROL",
    items: [
      { label: "Shariah", href: "/shariah", icon: "☪", permission: PERMISSIONS.shariahReview },
      // The Board's own register of limits, rather than any one client's
      // assessment against them.
      {
        label: "Risk Appetite",
        href: "/risk",
        icon: "⚖",
        permission: PERMISSIONS.riskAppetiteRead,
      },
      { label: "Approvals", href: "/approvals", icon: "☑", permission: PERMISSIONS.approvalsRead },
      { label: "Audit Trail", href: "/audit", icon: "⌕", permission: PERMISSIONS.auditRead },
    ],
  },
  {
    title: "ACCOUNTING & REPORTING",
    items: [
      { label: "Accounting", href: "/accounting", icon: "▦", permission: PERMISSIONS.accountingRead },
      { label: "Reports", href: "/reports", icon: "▥", permission: PERMISSIONS.reportsGenerate },
      { label: "Administration", href: "/admin", icon: "⚙", permission: PERMISSIONS.adminUsers },
    ],
  },
];
