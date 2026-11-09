"use client";

import Link from "next/link";
import { Money } from "@/components/currency/currency-switcher";
import { ProfitTrendChart } from "@/components/dashboard/profit-trend-chart";
import { ShareTable, type ShareRow } from "@/components/dashboard/share-table";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { AllocationDonut, type AllocationSegment } from "@/components/ui/charts";
import { AlertLine } from "@/components/ui/feedback";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import type { DashboardSummary, ProfitTrend } from "@/lib/types";
import { DrilldownModal, useDrilldown } from "../accounting/drilldown";
import { DashboardDrilldownModal, FigureButton, useDashboardDrilldown } from "./dashboard-drilldown";

/** A share-table line whose label is plain text, so the donut can reuse it. */
type AllocationRow = ShareRow & { label: string; key: string };

const RESIDUAL_TOLERANCE = 0.01;

/**
 * Everything on the dashboard that opens onto where a figure came from.
 *
 * Total AUM, Invested, Cash and every allocation/custodian row read off the
 * live book (bookAUM) — see dashboard-drilldown.tsx for that mechanism.
 * Profit trend reads off the posted ledger instead, so it opens the same
 * drilldown the accounting module's own statements use rather than a second
 * one of its own. Counts — clients, portfolios, pending approvals — have no
 * sum to open; the register they are counted from is one click away instead.
 */
export function DashboardInteractive({
  data,
  allocationRows,
  custodianRows,
  segments,
  trend,
  investedShare,
  residual,
  custodianCount,
  custodiansHolding,
}: {
  data: DashboardSummary;
  allocationRows: AllocationRow[];
  custodianRows: ShareRow[];
  segments: AllocationSegment[];
  trend: ProfitTrend;
  investedShare: number;
  residual: number;
  custodianCount: number;
  custodiansHolding: number;
}) {
  const book = useDashboardDrilldown();
  const ledger = useDrilldown();

  const openBook = (metric: string, value: string | undefined, title: string, caption?: string) =>
    book.open({ title, caption, metric, value });

  const hasProfit = trend.points.some((point) => point.amount !== 0);
  const currentMonth = trend.points[trend.points.length - 1];
  const today = new Date().toISOString().slice(0, 10);

  const openProfit = (title: string, from: string, to: string, value: number) =>
    ledger.open({
      title,
      caption: `Every posted PROFIT transaction between ${formatDate(from)} and ${formatDate(
        to,
      )}, coming to ${formatNumber(value)}.`,
      params: { type: "PROFIT", from, to },
    });

  // Every row names one asset class or none: "Other" folds several together
  // and "Unallocated" is a gap rather than a holding, so neither has a single
  // figure behind it to open. Cash opens the cash metric, not an allocation.
  const allocationRowsWithOpen: AllocationRow[] = allocationRows.map((row) => {
    if (row.key === "cash") {
      return { ...row, onOpen: () => openBook("cash", undefined, "Cash") };
    }
    if (row.key === "unallocated" || row.key.startsWith("Other")) {
      return row;
    }
    return { ...row, onOpen: () => openBook("allocation", row.key, row.label) };
  });

  const custodianRowsWithOpen: ShareRow[] = custodianRows.map((row) => ({
    ...row,
    onOpen: () => openBook("custodian", row.key, `${row.label}`),
  }));

  return (
    <>
      <Grid cols={6}>
        <KpiCard
          label="Total AUM"
          value={
            <FigureButton onOpen={() => openBook("total_aum", undefined, "Total AUM")}>
              <Money kes={data.total_aum} />
            </FigureButton>
          }
          hint={
            // placement_amount is total_aum before property is folded in;
            // the two agree exactly where no property is registered, so the
            // breakdown only earns its place on screen when they differ.
            data.placement_amount != null && Math.abs(data.total_aum - data.placement_amount) > 0.01 ? (
              <>
                <Money kes={data.placement_amount} /> placed, rest is property
              </>
            ) : (
              "Across all portfolios"
            )
          }
        />
        <KpiCard
          label="Invested"
          value={
            <FigureButton onOpen={() => openBook("invested", undefined, "Invested")}>
              <Money kes={data.invested_amount} />
            </FigureButton>
          }
          hint={`${formatPercent(investedShare)} of AUM`}
        />
        <KpiCard
          label="Cash"
          value={
            <FigureButton onOpen={() => openBook("cash", undefined, "Cash")}>
              <Money kes={data.cash_balance} />
            </FigureButton>
          }
          hint="Uninvested balance"
        />
        <KpiCard
          label="Clients"
          value={<Link href="/clients">{formatNumber(data.client_count)}</Link>}
          hint={`${data.active_clients} active`}
          tone={data.client_count > 0 ? "positive" : "neutral"}
        />
        <KpiCard
          label="Portfolios"
          value={<Link href="/portfolios">{formatNumber(data.portfolio_count)}</Link>}
          hint="Under mandate"
        />
        <KpiCard
          label="Pending Approvals"
          value={<Link href="/approvals">{formatNumber(data.pending_approvals)}</Link>}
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
                  rows={allocationRowsWithOpen}
                  labelHeader="Asset class"
                  total={{
                    label: "Total AUM",
                    amount: data.total_aum,
                    onOpen: () => openBook("total_aum", undefined, "Total AUM"),
                  }}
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
          <AlertLine
            label="Approvals awaiting a decision"
            value={<Link href="/approvals">{data.pending_approvals}</Link>}
          />
          <AlertLine
            label="Orders in flight"
            value={<Link href="/orders">{data.open_orders}</Link>}
          />
          <AlertLine
            label="Clients pending KYC"
            value={<Link href="/clients">{data.pending_kyc}</Link>}
          />
          <AlertLine
            label="Active clients"
            value={<Link href="/clients">{data.active_clients}</Link>}
          />
          <AlertLine
            label="Portfolios under mandate"
            value={<Link href="/portfolios">{data.portfolio_count}</Link>}
          />
        </Card>
      </SplitGrid>

      <SplitGrid className="mt-3.5">
        <Card title="Profit Trend" action={<span className="muted">Last 12 months</span>}>
          <div className="flex flex-wrap gap-x-8 gap-y-2 mb-3">
            <div>
              <div className="label">12-month profit</div>
              <div className="value !my-1">
                <FigureButton
                  onOpen={
                    trend.total !== 0
                      ? () => openProfit("12-month profit", `${trend.from}-01`, today, trend.total)
                      : undefined
                  }
                >
                  <Money kes={trend.total} />
                </FigureButton>
              </div>
            </div>
            {currentMonth ? (
              <div>
                <div className="label">This month</div>
                <div className="value !my-1">
                  <FigureButton
                    onOpen={
                      currentMonth.amount !== 0
                        ? () =>
                            openProfit(
                              "This month's profit",
                              `${currentMonth.period}-01`,
                              today,
                              currentMonth.amount,
                            )
                        : undefined
                    }
                  >
                    <Money kes={currentMonth.amount} />
                  </FigureButton>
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
            rows={custodianRowsWithOpen}
            labelHeader="Custodian"
            total={{ label: "Total AUM", amount: data.total_aum }}
            empty="No portfolios yet, so nothing is held with a custodian."
          />
        </Card>
      </SplitGrid>

      <DashboardDrilldownModal request={book.request} onClose={book.close} />
      <DrilldownModal request={ledger.request} onClose={ledger.close} />
    </>
  );
}
