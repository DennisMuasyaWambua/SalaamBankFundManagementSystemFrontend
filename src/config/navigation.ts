import { slugForAssetClassCode } from "@/config/asset-classes";
import { PERMISSIONS } from "@/lib/api/endpoints";

/**
 * Sidebar structure. Each entry names the permission its screen needs, so the
 * navigation reflects what the signed-in role can actually reach — the Go
 * routes enforce the same permission regardless.
 *
 * The sections, their order and the rows inside them are the Discretionary
 * PMS Developer Guide's own navigation, as the business signed it off:
 * client-facing work first, then investment decisions, then the middle office
 * that keeps positions and values, then the back office that settles,
 * reconciles and accounts, then market data, reporting, governance and
 * administration.
 *
 * Each of the guide's rows carries two badges, which is how the signed-off
 * design reads them:
 *
 *   - `phase` — where the guide's build order delivers it (P1 to P8). It is
 *     shown on delivered rows too, not only on the ones still to come, so the
 *     menu doubles as the build plan the business tracks against.
 *   - `cma` — a regulation drives the screen, so it cannot be dropped or
 *     deferred on convenience alone.
 *
 * Three deliberate departures from the guide's list:
 *
 *   - Screens the guide does not name but this system actually has — funds,
 *     the investment universe, the Shariah desk, the Board's risk appetite
 *     register, property, private financing, the client-risk assessments and
 *     the day close — are kept, placed after the guide's own rows in the
 *     section they belong to. The guide was written without them in view
 *     (docs/GAP_ANALYSIS.md §5); taking them out of the menu would take away
 *     access to working features. They carry no phase badge, because the
 *     guide's build order never scheduled them — the absence of a phase pill
 *     is what marks a row as the firm's own.
 *   - Screens the guide names that are not built yet carry `planned`, and
 *     render as dim, unclickable rows naming the phase that delivers them. A
 *     menu entry that 404s is worse than one that says plainly it is coming,
 *     and the business asked to see the whole structure rather than only the
 *     parts that are finished.
 *   - Positions & Cash and Trust Reconciliation are off the menu entirely,
 *     though both still exist and both are still read by other screens
 *     (Valuation, Compliance Monitoring, pre-trade checks, and Day Close's
 *     own gates). Each duplicates an older screen that already shows the
 *     same thing from the old stored-balance book — Portfolios, and Custody
 *     & Reconciliation — and the two books are not kept in step with each
 *     other today, so showing both risked a desk reading the wrong one. See
 *     the notes on the two routes below for exactly what still depends on
 *     them before removing the routes themselves.
 */

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  permission: string;
  /** A sub-dropdown under this item — the investment universe's own classes. */
  children?: { label: string; href: string }[];
  /**
   * Which phase of the guide's build order delivers this screen, shown as a
   * pill on the row. Only the guide's own rows carry one; the firm's extra
   * screens were never in that build order and so have none.
   */
  phase?: string;
  /** A regulation drives this screen, flagged on the row as "CMA". */
  cma?: boolean;
  /**
   * Named in the guide, not built yet: shown but inert, with `phase` saying
   * when rather than only that it is missing.
   */
  planned?: boolean;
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
 *
 * `segments` are the universe's own segments that are not classes on that
 * register — Cash Control is the one today, being the account every class
 * draws its cash from rather than a class in its own right. They come from
 * the same response the classes do (`GET /api/asset-classes`), so a segment
 * added to the universe appears here without this file having to know about
 * it; they are listed after the classes, which is the order the register
 * itself reads in.
 */
export function buildNavigation(
  assetClasses: { code: string; name: string }[],
  segments: { key: string; name: string }[] = [],
): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.href === "/asset-classes"
        ? {
            ...item,
            children: [
              ...assetClasses.map((assetClass) => ({
                label: assetClass.name,
                href: `/asset-classes/${slugForAssetClassCode(assetClass.code)}`,
              })),
              ...segments.map((segment) => ({
                label: segment.name,
                href: `/asset-classes/${segment.key}`,
              })),
            ],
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
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: "▦",
        permission: PERMISSIONS.dashboardRead,
        phase: "P8",
      },
      {
        label: "My Tasks & Approvals",
        href: "/approvals",
        icon: "☑",
        permission: PERMISSIONS.approvalsRead,
        phase: "P1",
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
        phase: "P2",
        cma: true,
      },
      // The guide's "Agreements & Mandates". The mandate and its versions
      // live here; the signed client agreement is recorded on the client file,
      // which is where finance executes it.
      {
        label: "Agreements & Mandates",
        href: "/ips",
        icon: "▤",
        permission: PERMISSIONS.ipsRead,
        phase: "P2",
        cma: true,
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
        phase: "P2",
      },
      // Model portfolios, drift per mandate, and what it would take to
      // trade them back. The proposal is arithmetic, not an instruction:
      // no order is raised here, because which instrument to trade is a
      // dealer's decision taken on Orders & Trading.
      {
        label: "Models & Rebalancing",
        href: "/models",
        icon: "⇶",
        permission: PERMISSIONS.portfoliosRead,
        phase: "P6",
      },
      {
        label: "Orders & Trading",
        href: "/orders",
        icon: "↗",
        permission: PERMISSIONS.ordersRead,
        phase: "P6",
      },
      {
        // The per-portfolio rule engine: what each mandate may hold, measured
        // against what it does hold, with a dated breach record. Distinct
        // from the Board's own register under GOVERNANCE, which is the
        // firm-wide half. The pre-trade check is Phase 8.
        label: "Compliance Monitoring",
        href: "/compliance-monitoring",
        icon: "⊜",
        permission: PERMISSIONS.mandateRulesRead,
        phase: "P6",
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
    ],
  },
  {
    title: "MIDDLE OFFICE",
    items: [
      // Positions & Cash (/positions, the ledger-derived book of record) is
      // deliberately off this menu: it duplicates what Portfolios already
      // shows for the same portfolio, from the old stored-balance model.
      // The route and its API are untouched — Valuation, Compliance
      // Monitoring and pre-trade checks all call DerivePositions/DeriveCash
      // directly and do not go through this screen, so removing the nav row
      // does not touch them. Only a person browsing the raw ledger read loses
      // a menu entry.
      //
      // The firm's control totals and the per-portfolio NAV, on one screen:
      // they answer different questions and are easy to mistake for each
      // other, so the screen says which is which.
      {
        label: "Valuation",
        href: "/valuation",
        icon: "⌁",
        permission: PERMISSIONS.valuationRead,
        phase: "P4",
      },
      // Time-weighted and money-weighted returns against the benchmark.
      // Attribution proper — allocation against selection — is not built:
      // the guide names the screen for it but specifies no formula, and §6
      // is explicit that these are agreed with a worked example first.
      {
        label: "Performance & Attribution",
        href: "/performance",
        icon: "◭",
        permission: PERMISSIONS.reportsGenerate,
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
        phase: "P6",
        cma: true,
      },
      {
        label: "Custody & Reconciliation",
        href: "/custody",
        icon: "⇄",
        permission: PERMISSIONS.portfoliosRead,
        phase: "P5",
        cma: true,
      },
      // The guide's "Income & Corporate Actions", under the guide's own name.
      // What the screen actually does today is income and cash; forecast
      // distributions matched against receipts as they arrive are not built.
      {
        label: "Income & Corporate Actions",
        href: "/cash",
        icon: "₵",
        permission: PERMISSIONS.portfoliosRead,
        phase: "P3",
      },
      {
        label: "Fees & Billing",
        href: "/fees",
        icon: "⊞",
        permission: PERMISSIONS.feesRead,
        phase: "P7",
      },
      {
        label: "Accounting",
        href: "/accounting",
        icon: "▦",
        permission: PERMISSIONS.accountingRead,
        phase: "P7",
      },
      // Trust Reconciliation (/reconciliation) is deliberately off this
      // menu: it duplicates Custody & Reconciliation above, reconciling the
      // same custody cash against a bank statement rather than Custody &
      // Reconciliation's own custodian extract. The route, its API and the
      // reconciliation-break record it writes are untouched — Day Close's
      // open-breaks gate (reg 28-30) still reads that table — so a break
      // can still be raised by calling the API directly; only the menu
      // entry to do it from is gone. If trust reconciliation needs to keep
      // running day to day, it needs a nav row back, not a deletion.
      //
      // What makes a day's figures final. After the lock a backdated write is
      // refused by the database, not merely discouraged (reg 33).
      {
        label: "Day Close",
        href: "/day-close",
        icon: "⊙",
        permission: PERMISSIONS.dayCloseRead,
        cma: true,
      },
      {
        label: "Maturity & Liquidity",
        href: "/maturity",
        icon: "◷",
        permission: PERMISSIONS.portfoliosRead,
      },
      // Property and private financing are held directly rather than through
      // a custodian, and the guide covers neither.
      { label: "Investment Property", href: "/property", icon: "⌂", permission: PERMISSIONS.portfoliosRead },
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
        phase: "P1",
      },
      {
        label: "Prices & Benchmarks",
        href: "/prices",
        icon: "⌇",
        permission: PERMISSIONS.pricesRead,
        phase: "P4",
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
        phase: "P7",
      },
      {
        label: "CMA Returns",
        href: "/reports/cma",
        icon: "✓",
        permission: PERMISSIONS.cmaReportsRead,
        phase: "P7",
        cma: true,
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
        phase: "P2",
        cma: true,
      },
      {
        label: "Conflicts of Interest",
        href: "/conflicts",
        icon: "⚯",
        permission: PERMISSIONS.conflictsRead,
        phase: "P2",
        cma: true,
      },
      {
        label: "Audit Trail",
        href: "/audit",
        icon: "⌕",
        permission: PERMISSIONS.auditRead,
        phase: "P1",
        cma: true,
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
    ],
  },
  {
    title: "ADMINISTRATION",
    items: [
      {
        label: "Users & Roles",
        href: "/admin",
        icon: "⚙",
        permission: PERMISSIONS.adminUsers,
        phase: "P1",
      },
      // Holidays and settlement cycles — gated on calendar:read like the
      // page itself, not admin:users: an operations or compliance user who
      // can read the calendar should see this without also being an
      // administrator.
      {
        label: "Reference Data & Calendars",
        href: "/reference-data",
        icon: "▦",
        permission: PERMISSIONS.calendarRead,
        phase: "P1",
      },
      // Gated on suitability_matrix:read, which is what the screen's own
      // content needs — not admin:users. A compliance officer who may read
      // the suitability rules should reach this without being an
      // administrator, the same reasoning Reference Data & Calendars runs on.
      {
        label: "Rules & Configuration",
        href: "/rules",
        icon: "⚒",
        permission: PERMISSIONS.suitabilityMatrixRead,
        phase: "P2",
      },
    ],
  },
];
