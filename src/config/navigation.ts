import { slugForAssetClassCode } from "@/config/asset-classes";
import { PERMISSIONS } from "@/lib/api/endpoints";

/**
 * Sidebar structure. Each entry names the permission its screen needs, so the
 * navigation reflects what the signed-in role can actually reach — the Go
 * routes enforce the same permission regardless.
 *
 * The sections and their order follow the Discretionary PMS Developer Guide
 * §3: client-facing work first, then investment decisions, then the middle
 * office that keeps positions and values, then the back office that settles,
 * reconciles and accounts, then market data, reporting, governance and
 * administration. That front-to-back order is the one established investment
 * management platforms use and the one the business signed off.
 *
 * Two deliberate departures from the guide's own list:
 *
 *   - Screens the guide does not name but this system actually has — funds,
 *     the Shariah desk, the Board's risk appetite register, property, private
 *     financing, the client-risk assessments — are placed in the section they
 *     belong to rather than dropped. The guide was written without them in
 *     view (docs/GAP_ANALYSIS.md §5); taking them out of the menu would take
 *     away access to working features.
 *   - Screens the guide names that are not built yet carry `planned`, and
 *     render as dim, unclickable rows naming the phase that delivers them. A
 *     menu entry that 404s is worse than one that says plainly it is coming,
 *     and the business asked to see the whole structure rather than only the
 *     parts that are finished.
 */

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  permission: string;
  /** A sub-dropdown under this item — the investment universe's own classes. */
  children?: { label: string; href: string }[];
  /**
   * Named in the guide, not built yet: shown but inert. The phase comes from
   * the guide's own build order, so the tooltip can say when rather than only
   * that it is missing.
   */
  planned?: boolean;
  phase?: string;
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
    // Top of the menu: where the day starts, and what is waiting on whoever
    // is signed in.
    items: [
      { label: "Dashboard", href: "/dashboard", icon: "▦", permission: PERMISSIONS.dashboardRead },
      {
        label: "My Tasks & Approvals",
        href: "/approvals",
        icon: "☑",
        permission: PERMISSIONS.approvalsRead,
      },
    ],
  },
  {
    title: "CLIENTS",
    items: [
      {
        label: "Clients & Onboarding",
        href: "/clients",
        icon: "♙",
        permission: PERMISSIONS.clientsRead,
      },
      // The guide's "Agreements & Mandates". The mandate and its versions
      // live here; the signed client agreement is recorded on the client file,
      // which is where finance executes it.
      { label: "Agreements & Mandates", href: "/ips", icon: "▤", permission: PERMISSIONS.ipsRead },
      // Money in and out, with the source of funds reg 26 requires and the
      // segregated trust account regs 28 to 30 require it to move through.
      {
        label: "Client Cash Flows",
        href: "/client-cash-flows",
        icon: "₵",
        permission: PERMISSIONS.ledgerRead,
      },
      // Not on the guide's list, but this is where the work actually sits:
      // the two client-risk assessments and the AML model behind them.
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
    ],
  },
  {
    title: "PORTFOLIO MANAGEMENT",
    items: [
      {
        label: "Portfolios",
        href: "/portfolios",
        icon: "◉",
        permission: PERMISSIONS.portfoliosRead,
      },
      // Funds are absent from the guide, yet most of this book is held
      // through one — docs/GAP_ANALYSIS.md §5.
      { label: "Funds", href: "/funds", icon: "◎", permission: PERMISSIONS.fundsRead },
      {
        label: "Investment Universe",
        href: "/asset-classes",
        icon: "◫",
        permission: PERMISSIONS.portfoliosRead,
        // Filled in by buildNavigation with the live register's own classes.
        children: [],
      },
      {
        label: "Models & Rebalancing",
        href: "/models",
        icon: "⇶",
        permission: PERMISSIONS.portfoliosRead,
        planned: true,
        phase: "P6",
      },
      { label: "Orders & Trading", href: "/orders", icon: "↗", permission: PERMISSIONS.ordersRead },
      {
        // The per-portfolio rule engine: what each mandate may hold, measured
        // against what it does hold, with a dated breach record. Distinct
        // from the Board's own register under GOVERNANCE, which is the
        // firm-wide half. The pre-trade check is Phase 8.
        label: "Compliance Monitoring",
        href: "/compliance-monitoring",
        icon: "⊜",
        permission: PERMISSIONS.mandateRulesRead,
      },
    ],
  },
  {
    title: "MIDDLE OFFICE",
    items: [
      // The book of record: holdings and cash derived from posted ledger
      // entries, on either the trade-date or the settlement-date basis.
      {
        label: "Positions & Cash",
        href: "/positions",
        icon: "▣",
        permission: PERMISSIONS.ledgerRead,
      },
      // The firm's control totals and the per-portfolio NAV, on one screen:
      // they answer different questions and are easy to mistake for each
      // other, so the screen says which is which.
      { label: "Valuation", href: "/valuation", icon: "⌁", permission: PERMISSIONS.valuationRead },
      {
        label: "Performance & Attribution",
        href: "/performance",
        icon: "◭",
        permission: PERMISSIONS.reportsGenerate,
        planned: true,
        phase: "P7",
      },
    ],
  },
  {
    title: "BACK OFFICE",
    items: [
      {
        label: "Settlements & Contract Notes",
        href: "/settlements",
        icon: "⇆",
        permission: PERMISSIONS.ordersRead,
        planned: true,
        phase: "P6",
      },
      {
        label: "Custody & Reconciliation",
        href: "/custody",
        icon: "⇄",
        permission: PERMISSIONS.portfoliosRead,
      },
      // Proving the book against the bank, which is what Conduct of Business
      // regs 28 to 30 actually require of client money held in trust.
      {
        label: "Trust Reconciliation",
        href: "/reconciliation",
        icon: "⇌",
        permission: PERMISSIONS.reconRead,
      },
      // What makes a day's figures final. After the lock a backdated write is
      // refused by the database, not merely discouraged.
      {
        label: "Day Close",
        href: "/day-close",
        icon: "⊙",
        permission: PERMISSIONS.dayCloseRead,
      },
      // The guide's "Income & Corporate Actions". What exists is the income
      // and cash screen; forecast distributions matched against receipts as
      // they arrive are not built.
      { label: "Income & Cash", href: "/cash", icon: "₵", permission: PERMISSIONS.portfoliosRead },
      {
        label: "Maturity & Liquidity",
        href: "/maturity",
        icon: "◷",
        permission: PERMISSIONS.portfoliosRead,
      },
      {
        label: "Fees & Billing",
        href: "/fees",
        icon: "⊞",
        permission: PERMISSIONS.feesRead,
      },
      {
        label: "Accounting",
        href: "/accounting",
        icon: "▦",
        permission: PERMISSIONS.accountingRead,
      },
      // Property and private financing are held directly rather than through
      // a custodian, and the guide covers neither.
      { label: "Property", href: "/property", icon: "⌂", permission: PERMISSIONS.portfoliosRead },
      {
        label: "Private Financing",
        href: "/financing",
        icon: "◈",
        permission: PERMISSIONS.ordersRead,
      },
    ],
  },
  {
    title: "MARKET DATA",
    items: [
      {
        label: "Securities & Issuers",
        href: "/securities",
        icon: "⌗",
        permission: PERMISSIONS.securitiesRead,
      },
      {
        label: "Prices & Benchmarks",
        href: "/prices",
        icon: "⌇",
        permission: PERMISSIONS.pricesRead,
      },
    ],
  },
  {
    title: "REPORTING",
    items: [
      {
        label: "Client Reports",
        href: "/reports",
        icon: "▥",
        permission: PERMISSIONS.reportsGenerate,
      },
      {
        label: "CMA Returns",
        href: "/reports/cma",
        icon: "✓",
        permission: PERMISSIONS.cmaReportsRead,
      },
    ],
  },
  {
    title: "GOVERNANCE",
    items: [
      {
        label: "Complaints",
        href: "/complaints",
        icon: "✉",
        permission: PERMISSIONS.complaintsRead,
      },
      {
        label: "Conflicts of Interest",
        href: "/conflicts",
        icon: "⚯",
        permission: PERMISSIONS.conflictsRead,
      },
      { label: "Shariah", href: "/shariah", icon: "☪", permission: PERMISSIONS.shariahReview },
      // The Board's own register of limits, rather than any one client's
      // assessment against them.
      { label: "Risk Appetite", href: "/risk", icon: "⚖", permission: PERMISSIONS.riskAppetiteRead },
      {
        label: "CMA / RBA Compliance",
        href: "/compliance",
        icon: "⛉",
        permission: PERMISSIONS.complianceRead,
      },
      { label: "Audit Trail", href: "/audit", icon: "⌕", permission: PERMISSIONS.auditRead },
    ],
  },
  {
    title: "ADMINISTRATION",
    items: [
      { label: "Users & Roles", href: "/admin", icon: "⚙", permission: PERMISSIONS.adminUsers },
      {
        label: "Reference Data & Calendars",
        href: "/reference-data",
        icon: "▦",
        permission: PERMISSIONS.adminUsers,
        planned: true,
        phase: "P1",
      },
    ],
  },
];
