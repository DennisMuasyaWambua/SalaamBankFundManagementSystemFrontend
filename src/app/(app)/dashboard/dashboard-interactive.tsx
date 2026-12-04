"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Money } from "@/components/currency/currency-switcher";
import { ProfitTrendChart } from "@/components/dashboard/profit-trend-chart";
import { ShareTable, type ShareRow } from "@/components/dashboard/share-table";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { AllocationDonut, type AllocationSegment } from "@/components/ui/charts";
import { AlertLine, ApiErrorPanel } from "@/components/ui/feedback";
import { DataTable, type Column } from "@/components/ui/table";
import { getBankMovements, listLedgerAccounts } from "@/lib/api/accounting";
import { getProfitTrendRange } from "@/lib/api/dashboard";
import { ApiError } from "@/lib/api/http";
import { formatDate, formatKsh, formatNumber, formatPercent } from "@/lib/format";
import type { BankMovement, DashboardSummary, ProfitTrend } from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "../accounting/drilldown";
import { DashboardDrilldownModal, FigureButton, useDashboardDrilldown } from "./dashboard-drilldown";

const todayIso = () => new Date().toISOString().slice(0, 10);
const yearAgoIso = () => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 1);
  return date.toISOString().slice(0, 10);
};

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

  // Two independent date filters — Profit Trend and Cash Movement each read
  // their own window of posted transactions, so one does not have to share
  // the other's range just because both happen to be time-ranged. AUM and
  // Cash stay "as of now" throughout — there is no approved order or ledger
  // balance to read as of a day that is not today.
  const [trendFrom, setTrendFrom] = useState(yearAgoIso());
  const [trendTo, setTrendTo] = useState(todayIso());
  const [rangeTrend, setRangeTrend] = useState(trend);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [loadingTrend, setLoadingTrend] = useState(false);

  const [cashFrom, setCashFrom] = useState(yearAgoIso());
  const [cashTo, setCashTo] = useState(todayIso());
  const [movements, setMovements] = useState<BankMovement[] | null>(null);
  const [movementsError, setMovementsError] = useState<string | null>(null);
  const [loadingMovements, setLoadingMovements] = useState(false);

  const loadTrend = useCallback(() => {
    setLoadingTrend(true);
    setTrendError(null);
    getProfitTrendRange({ from: trendFrom, to: trendTo })
      .then(setRangeTrend)
      .catch((cause) => setTrendError(cause instanceof ApiError ? cause.message : "Could not load the profit trend"))
      .finally(() => setLoadingTrend(false));
  }, [trendFrom, trendTo]);

  const loadMovements = useCallback(() => {
    setLoadingMovements(true);
    setMovementsError(null);
    getBankMovements({ from: cashFrom, to: cashTo })
      .then(setMovements)
      .catch((cause) => setMovementsError(cause instanceof ApiError ? cause.message : "Could not load cash movements"))
      .finally(() => setLoadingMovements(false));
  }, [cashFrom, cashTo]);

  // Every income-type account code, so Profit Trend's own drill-through asks
  // for the same accounts the figure is actually summed from (see
  // incomeRows on the backend) — a transaction-type filter would show next
  // to nothing and disagree with the total it was opened from.
  const [incomeAccountCodes, setIncomeAccountCodes] = useState<string[]>([]);

  // All fetch once on mount (the Profit Trend card already has the
  // server-rendered twelve-month figure to show first, but Cash Movement
  // has nothing until this runs), then the two ranged ones again whenever
  // their own range is applied.
  useEffect(() => {
    loadTrend();
    loadMovements();
    listLedgerAccounts()
      .then((accounts) =>
        setIncomeAccountCodes(
          accounts.filter((account) => account.type === "INCOME" && account.level === "ACCOUNT").map((a) => a.code),
        ),
      )
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasProfit = rangeTrend.points.some((point) => point.amount !== 0);
  const currentMonth = rangeTrend.points[rangeTrend.points.length - 1];
  const today = todayIso();

  const openMovement = (row: BankMovement, label: string, value: number) =>
    ledger.open({
      title: `${label} — ${row.account}`,
      caption: `Posted on ${formatDate(row.date)} as entry ${row.entry_no}, coming to ${formatKsh(value)}.`,
      params: { account: row.account, from: row.date, to: row.date },
    });

  const movementColumns: Column<BankMovement>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Entry", cell: (row) => row.entry_no },
    { header: "Account", cell: (row) => row.account },
    { header: "Description", cell: (row) => row.narrative || "—" },
    { header: "CCY", cell: (row) => row.currency },
    {
      header: "Money In",
      align: "right",
      cell: (row) => (
        <Figure value={row.money_in} format={formatKsh} onOpen={() => openMovement(row, "Money in", row.money_in)} />
      ),
    },
    {
      header: "Money Out",
      align: "right",
      cell: (row) => (
        <Figure
          value={row.money_out}
          format={formatKsh}
          onOpen={() => openMovement(row, "Money out", row.money_out)}
        />
      ),
    },
  ];

  const openProfit = (title: string, from: string, to: string, value: number) =>
    ledger.open({
      title,
      caption: `Every posting against an income account between ${formatDate(from)} and ${formatDate(
        to,
      )}, coming to ${formatNumber(value)}.`,
      params: { accounts: incomeAccountCodes, from, to },
    });

  // Every row names one asset class or none: "Other" folds several together
  // and "Unallocated" is a gap rather than a holding, so neither has a single
  // figure behind it to open. Cash opens the cash metric, not an allocation;
  // net accrued income is two portfolio-level figures (receivable brought
  // forward at cutover, less payables), not an asset class, so it opens its
  // own metric rather than an "allocation" lookup that would never match a
  // real asset-class name.
  const allocationRowsWithOpen: AllocationRow[] = allocationRows.map((row) => {
    if (row.key === "cash") {
      return { ...row, onOpen: () => openBook("cash", undefined, "Cash") };
    }
    if (row.key === "accrued") {
      return { ...row, onOpen: () => openBook("accrued", undefined, row.label) };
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

  const dateFilter = (
    fromValue: string,
    toValue: string,
    onFrom: (value: string) => void,
    onTo: (value: string) => void,
    onApply: () => void,
    loading: boolean,
  ) => (
    <div className="flex flex-wrap items-end gap-2 no-print">
      <label className="flex flex-col gap-0.5 text-[11px]">
        <span className="label">From</span>
        <input
          type="date"
          className="input w-auto"
          value={fromValue}
          max={toValue}
          onChange={(event) => onFrom(event.target.value)}
        />
      </label>
      <label className="flex flex-col gap-0.5 text-[11px]">
        <span className="label">To</span>
        <input
          type="date"
          className="input w-auto"
          value={toValue}
          min={fromValue}
          max={today}
          onChange={(event) => onTo(event.target.value)}
        />
      </label>
      <button type="button" className="btn-secondary" onClick={onApply} disabled={loading}>
        {loading ? "Applying…" : "Apply"}
      </button>
    </div>
  );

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
          hint="Across all portfolios"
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
          hint=""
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
        <Card
          title="Profit Trend"
          action={dateFilter(trendFrom, trendTo, setTrendFrom, setTrendTo, loadTrend, loadingTrend)}
        >
          <ApiErrorPanel error={trendError} />
          <div className="flex flex-wrap gap-x-8 gap-y-2 mb-3">
            <div>
              <div className="label">Profit over this range</div>
              <div className="value !my-1">
                <FigureButton
                  onOpen={
                    rangeTrend.total !== 0 && incomeAccountCodes.length > 0
                      ? () => openProfit("Profit over this range", `${rangeTrend.from}-01`, today, rangeTrend.total)
                      : undefined
                  }
                >
                  <Money kes={rangeTrend.total} />
                </FigureButton>
              </div>
            </div>
            {currentMonth ? (
              <div>
                <div className="label">Latest month in range</div>
                <div className="value !my-1">
                  <FigureButton
                    onOpen={
                      currentMonth.amount !== 0 && incomeAccountCodes.length > 0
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
            <ProfitTrendChart trend={rangeTrend} />
          ) : (
            <p className="muted py-10 text-center m-0">
              No profit was posted in this range. The trend builds as profit transactions are
              posted in the accounting hub.
            </p>
          )}
          <p className="muted mt-3 mb-0" title={rangeTrend.basis}>
            Profit earned on client assets — every posting against an income-type ledger account,
            the same ones the Profit &amp; Loss statement reads. A capture that has not been
            posted does not count.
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

      <Card
        title="Cash Movement"
        className="mt-3.5"
        action={dateFilter(cashFrom, cashTo, setCashFrom, setCashTo, loadMovements, loadingMovements)}
      >
        <p className="muted mt-0">Every custody and house cash posting in this range.</p>
        <ApiErrorPanel error={movementsError} />
        <DataTable
          columns={movementColumns}
          rows={movements ?? []}
          rowKey={(row, index) => `${row.entry_no}-${row.account}-${index}`}
          empty={
            loadingMovements && movements === null
              ? "Loading…"
              : "Nothing posted to a cash account in this range."
          }
        />
      </Card>

      <DashboardDrilldownModal request={book.request} onClose={book.close} />
      <DrilldownModal request={ledger.request} onClose={ledger.close} />
    </>
  );
}
