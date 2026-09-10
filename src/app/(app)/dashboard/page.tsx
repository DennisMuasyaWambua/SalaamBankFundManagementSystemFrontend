import type { Metadata } from "next";
import { CurrencyProvider } from "@/components/currency/currency-context";
import { CurrencySwitcher, Money } from "@/components/currency/currency-switcher";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { AllocationDonut, AllocationLegend, type AllocationSegment } from "@/components/ui/charts";
import { AlertLine, ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Workflow } from "@/components/ui/workflow";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { INVESTMENT_WORKFLOW } from "@/lib/demo/dashboard";
import { formatNumber, formatPercent } from "@/lib/format";
import type { DashboardSummary, ExchangeRateSet } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard | Salaam Fund Management" };

const PALETTE = ["#0d625a", "#3d79c5", "#c48a32", "#765cae", "#58a47d", "#a9b4bd"];

/** The dashboard offers shillings and dollars; the API tracks more. */
const DISPLAY_CURRENCIES = ["USD"];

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

  const investedShare = data.total_aum > 0 ? (data.invested_amount / data.total_aum) * 100 : 0;
  const allocationTotal = data.allocation.reduce((total, slice) => total + slice.amount, 0);
  const segments: AllocationSegment[] = data.allocation.map((slice, index) => ({
    label: slice.asset_class,
    percent: allocationTotal > 0 ? (slice.amount / allocationTotal) * 100 : 0,
    color: PALETTE[index % PALETTE.length],
  }));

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
        <Card title="Asset Allocation">
          {segments.length === 0 ? (
            <p className="muted py-10 text-center m-0">
              No approved orders yet. Allocation builds up as orders clear the approval queue.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-7">
              <AllocationDonut segments={segments} centerLabel={<Money kes={allocationTotal} />} />
              <AllocationLegend segments={segments} />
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

      <Card title="Investment Workflow" className="mt-3.5">
        <Workflow steps={INVESTMENT_WORKFLOW} />
        <p className="muted mt-4 mb-0">
          Every order retains maker, checker and approver. The service refuses to let one person
          hold two of those roles on the same transaction.
        </p>
      </Card>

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
