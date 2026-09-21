import type { Metadata } from "next";
import { CurrencyProvider } from "@/components/currency/currency-context";
import { CurrencySwitcher, Money } from "@/components/currency/currency-switcher";
import { ProfitTrendChart } from "@/components/dashboard/profit-trend-chart";
import { ShareTable, type ShareRow } from "@/components/dashboard/share-table";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { AllocationDonut, type AllocationSegment } from "@/components/ui/charts";
import { AlertLine, ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatNumber, formatPercent } from "@/lib/format";
import type { CustodianAUM, DashboardSummary, ExchangeRateSet, ProfitTrend } from "@/lib/types";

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
const OTHER_LABEL = "Other";

/** A share-table line whose label is plain text, so the donut can reuse it. */
type AllocationRow = ShareRow & { label: string };

/** The dashboard offers shillings and dollars; the API tracks more. */
const DISPLAY_CURRENCIES = ["USD"];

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
      label: "Cash (uninvested)",
      swatch: CASH_COLOR,
      amount: data.cash_balance,
      percent: cashShare,
    },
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

  /* ---- Profit trend ---- */
  const hasProfit = trend.points.some((point) => point.amount !== 0);
  const currentMonth = trend.points[trend.points.length - 1];

  return (
    <CurrencyProvider rateSet={fx.data} offer={DISPLAY_CURRENCIES}>
      <PageHeader
        title="Fund Management Dashboard"
        description="Executive view of AUM, investment performance, liquidity and control status."
        actions={
          <>
            <CurrencySwitcher />
            <DataSourceNote live endpoint="GET /api/dashboard/summary" />
            <OrderCaptureModal label="＋ New Investment" />
          </>
        }
      />

      <Grid cols={6}>
        <KpiCard
          label="Total AUM"
          value={<Money kes={data.total_aum} />}
          hint="Across all portfolios"
        />
        <KpiCard
          label="Invested"
          value={<Money kes={data.invested_amount} />}
          hint={`${formatPercent(investedShare)} of AUM`}
        />
        <KpiCard
          label="Cash"
          value={<Money kes={data.cash_balance} />}
          hint="Uninvested balance"
        />
        <KpiCard
          label="Clients"
          value={formatNumber(data.client_count)}
          hint={`${data.active_clients} active`}
          tone={data.client_count > 0 ? "positive" : "neutral"}
        />
        <KpiCard label="Portfolios" value={formatNumber(data.portfolio_count)} hint="Under mandate" />
        <KpiCard
          label="Pending Approvals"
          value={formatNumber(data.pending_approvals)}
          hint={`${data.open_orders} open orders`}
          tone={data.pending_approvals > 0 ? "negative" : "positive"}
        />
      </Grid>

      <SplitGrid className="mt-3.5">
        <Card
          title="AUM by Asset Class"
          action={<span className="muted">Approved orders, as a share of total AUM</span>}
        >
          {data.total_aum <= 0 ? (
            <p className="muted py-10 text-center m-0">
              No AUM on the ledger yet. Allocation builds up as portfolios are funded and orders
              clear the approval queue.
            </p>
          ) : (
            <div className="flex flex-wrap items-start gap-7">
              <AllocationDonut segments={segments} centerLabel={<Money kes={data.total_aum} />} />
              <div className="flex-1 min-w-[260px]">
                <ShareTable
                  rows={allocationRows}
                  labelHeader="Asset class"
                  total={{ label: "Total AUM", amount: data.total_aum }}
                  empty="No asset class holds an approved order yet."
                />
                {residual < -RESIDUAL_TOLERANCE ? (
                  <p className="muted mt-2 mb-0">
                    Approved orders exceed the invested balance by{" "}
                    <Money kes={-residual} />; the shares above are of the ledger AUM. See Custody
                    &amp; Reconciliation.
                  </p>
                ) : null}
              </div>
            </div>
          )}
        </Card>

        <Card title="Today's Control Centre">
          <AlertLine label="Approvals awaiting a decision" value={data.pending_approvals} />
          <AlertLine label="Orders in flight" value={data.open_orders} />
          <AlertLine label="Clients pending KYC" value={data.pending_kyc} />
          <AlertLine label="Active clients" value={data.active_clients} />
          <AlertLine label="Portfolios under mandate" value={data.portfolio_count} />
        </Card>
      </SplitGrid>

      <SplitGrid className="mt-3.5">
        <Card title="Profit Trend" action={<span className="muted">Last 12 months</span>}>
          <div className="flex flex-wrap gap-x-8 gap-y-2 mb-3">
            <div>
              <div className="label">12-month profit</div>
              <div className="value !my-1">
                <Money kes={trend.total} />
              </div>
            </div>
            {currentMonth ? (
              <div>
                <div className="label">This month</div>
                <div className="value !my-1">
                  <Money kes={currentMonth.amount} />
                </div>
              </div>
            ) : null}
          </div>
          {hasProfit ? (
            <ProfitTrendChart trend={trend} />
          ) : (
            <p className="muted py-10 text-center m-0">
              No profit has been posted in the last twelve months. The trend builds as profit
              transactions are posted in the accounting hub.
            </p>
          )}
          <p className="muted mt-3 mb-0" title={trend.basis}>
            Profit earned on client assets, from posted profit transactions with reversals
            excluded. A capture that has not been posted does not count.
          </p>
        </Card>

        <Card title="Custodians" action={<span className="muted">Where the assets are held</span>}>
          <div className="label">Custodians</div>
          <div className="value !my-1">{formatNumber(custodianCount)}</div>
          <div className="muted mb-3">
            Active in the register · {formatNumber(custodiansHolding)} holding portfolios
          </div>
          <ShareTable
            rows={custodianRows}
            labelHeader="Custodian"
            total={{ label: "Total AUM", amount: data.total_aum }}
            empty="No portfolios yet, so nothing is held with a custodian."
          />
        </Card>
      </SplitGrid>

      <p className="muted mt-3.5 mb-0">
        Balances are held in shillings. Selecting {DISPLAY_CURRENCIES.join(" or ")} converts the
        figures above for display at the Central Bank of Kenya&apos;s indicative mean rate for the
        date shown beside the selector — rates are published on business days, so a Monday shows
        Friday&apos;s. Nothing is stored converted.
        {fx.error ? " The rate could not be reached, so only shillings are available." : ""}
      </p>
    </CurrencyProvider>
  );
}
