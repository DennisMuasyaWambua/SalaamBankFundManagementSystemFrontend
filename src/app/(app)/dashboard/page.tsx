import type { Metadata } from "next";
import { CurrencyProvider } from "@/components/currency/currency-context";
import { type ShareRow } from "@/components/dashboard/share-table";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { type AllocationSegment } from "@/components/ui/charts";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatNumber } from "@/lib/format";
import type { CustodianAUM, DashboardSummary, ExchangeRateSet, ProfitTrend } from "@/lib/types";
import { DashboardInteractive } from "./dashboard-interactive";

export const metadata: Metadata = { title: "Dashboard | Salaam Fund Management" };

/**
 * One hue per asset class, assigned in this order and never cycled: past six
 * classes the tail folds into "Other". The set passes the colour-vision and
 * normal-vision separation checks on a white surface; the amber slot sits
 * below 3:1 contrast, which the table beside the donut makes good.
 */
const PALETTE = ["#1f6fd0", "#c9781a", "#17a774", "#6d55c4", "#d84a3f", "#e0a300"];
/** Cash is not an asset class; it takes the de-emphasis grey. */
const CASH_COLOR = "#c5ced6";
/** Ledger value nothing accounts for: the donut's unfilled track. */
const UNALLOCATED_COLOR = "#edf1f3";
const ACCRUED_COLOR = "#c9a24b";
const OTHER_LABEL = "Other";

/** A share-table line whose label is plain text, so the donut can reuse it. */
type AllocationRow = ShareRow & { label: string };

/** The dashboard offers shillings and dollars; the API tracks more. */
const DISPLAY_CURRENCIES = ["KES"];

/** Below this the ledger and the approved orders are treated as agreeing. */
const RESIDUAL_TOLERANCE = 0.01;

export default async function DashboardPage() {
  // The rate is fetched alongside the summary rather than after it: a failure
  // to reach CBK must cost the dashboard nothing but the currency switcher.
  const [summary, fx] = await Promise.all([
    getFromBackend<DashboardSummary>(BACKEND_ROUTES.dashboard.summary),
    getFromBackend<ExchangeRateSet>(BACKEND_ROUTES.fx.rates),
  ]);

  const { data, error, forbidden } = summary;

  if (!data) {
    return (
      <>
        <PageHeader
          title="Fund Management Dashboard"
          description="Executive view of AUM, investment performance, liquidity and control status."
        />
        <ApiErrorPanel error={error ?? "No dashboard data"} forbidden={forbidden} />
      </>
    );
  }

  const shareOfAum = (amount: number) => (data.total_aum > 0 ? (amount / data.total_aum) * 100 : 0);
  const investedShare = shareOfAum(data.invested_amount);
  const cashShare = shareOfAum(data.cash_balance);

  // A service released before these cards sends none of this. Each card then
  // shows its empty state; the rest of the dashboard is unaffected.
  const allocation = data.allocation ?? [];
  const aumByCustodian = data.aum_by_custodian ?? [];
  const custodianCount = data.custodian_count ?? 0;
  const trend: ProfitTrend = data.profit_trend ?? { basis: "", from: "", to: "", total: 0, points: [] };

  /* ---- AUM by asset class ----
     Each slice's share is of total AUM, so cash joins the list as the part of
     the book not placed in any class and the shares add up to the whole. A
     seventh class and beyond fold into one "Other" line rather than take a
     seventh colour. */
  const classes: AllocationRow[] = allocation.slice(0, PALETTE.length).map((slice, index) => ({
    key: slice.asset_class,
    label: slice.asset_class,
    swatch: PALETTE[index],
    amount: slice.amount,
    percent: slice.percent ?? shareOfAum(slice.amount),
  }));
  const tail = allocation.slice(PALETTE.length);
  if (tail.length > 0) {
    classes[classes.length - 1] = {
      key: OTHER_LABEL,
      label: `${OTHER_LABEL} (${tail.length + 1} classes)`,
      swatch: PALETTE[PALETTE.length - 1],
      amount: tail.reduce((total, slice) => total + slice.amount, classes[classes.length - 1].amount),
      percent: tail.reduce(
        (total, slice) => total + (slice.percent ?? shareOfAum(slice.amount)),
        classes[classes.length - 1].percent,
      ),
    };
  }
  const allocationRows: AllocationRow[] = [
    ...classes,
    {
      key: "cash",
      label: "Cash",
      swatch: CASH_COLOR,
      amount: data.cash_balance,
      percent: cashShare,
    },
    // Accrued profit not yet received, net of what is owed — its own line
    // rather than falling into "Unallocated" below.
    ...(Math.abs(data.accrued_income_net ?? 0) > RESIDUAL_TOLERANCE
      ? [
          {
            key: "accrued",
            label: "Net accrued income (after payables)",
            detail: "Accrued profit receivable less custody fee, tax and management fee payable",
            swatch: ACCRUED_COLOR,
            amount: data.accrued_income_net ?? 0,
            percent: shareOfAum(data.accrued_income_net ?? 0),
          },
        ]
      : []),
  ];
  // What the ledger holds beyond what approved orders and cash account for.
  // Positive means value with no order behind it; negative means the orders
  // exceed the invested balance. Either belongs to reconciliation, but the
  // card says so rather than quietly stretching the ring to fit.
  const accountedFor = allocationRows.reduce((total, row) => total + row.amount, 0);
  const residual = data.total_aum - accountedFor;
  if (residual > RESIDUAL_TOLERANCE) {
    allocationRows.push({
      key: "unallocated",
      label: "Unallocated",
      detail: "Ledger value with no approved order behind it",
      swatch: UNALLOCATED_COLOR,
      amount: residual,
      percent: shareOfAum(residual),
      muted: true,
    });
  }
  const segments: AllocationSegment[] = [];
  for (const row of allocationRows) {
    if (row.swatch) segments.push({ label: row.label, percent: row.percent, color: row.swatch });
  }

  /* ---- AUM by custodian ----
     The service groups portfolios that name no custodian under "Unassigned"
     with a blank id; that line is shown greyed, and left out of the count of
     custodians actually holding something. */
  const unassigned = (line: CustodianAUM) => line.custodian_id === "" && line.custodian === "Unassigned";
  const custodianRows: ShareRow[] = aumByCustodian.map((line) => ({
    key: line.custodian_id || `name:${line.custodian}`,
    label: line.custodian,
    detail: `${formatNumber(line.portfolios)} ${line.portfolios === 1 ? "portfolio" : "portfolios"}`,
    amount: line.aum,
    percent: line.percent,
    muted: unassigned(line),
  }));
  const custodiansHolding = aumByCustodian.filter((line) => !unassigned(line)).length;

  return (
    <CurrencyProvider rateSet={fx.data} offer={DISPLAY_CURRENCIES}>
      <PageHeader
        title="Fund Management Dashboard"
        description="Executive view of AUM, investment performance, liquidity and control status."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/dashboard/summary" />
            <OrderCaptureModal label="＋ New Investment" />
          </>
        }
      />

      <DashboardInteractive
        data={data}
        allocationRows={allocationRows}
        custodianRows={custodianRows}
        segments={segments}
        trend={trend}
        investedShare={investedShare}
        residual={residual}
        custodianCount={custodianCount}
        custodiansHolding={custodiansHolding}
      />

      <p className="muted mt-3.5 mb-0">
        Balances are held in US dollars. Selecting {DISPLAY_CURRENCIES.join(" or ")} converts the
        figures above for display at the Central Bank of Kenya&apos;s indicative mean rate for the
        date shown beside the selector — rates are published on business days, so a Monday shows
        Friday&apos;s. Nothing is stored converted.
        {fx.error ? " The rate could not be reached, so only dollars are available." : ""}
      </p>
    </CurrencyProvider>
  );
}
