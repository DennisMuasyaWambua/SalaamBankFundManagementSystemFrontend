"use client";

import { useCallback, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, Toolbar } from "@/components/ui/toolbar";
import { getAccountingReconciliation, getInvestmentAccounting } from "@/lib/api/accounting";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber, formatPercent } from "@/lib/format";
import type {
  AccountingControl,
  AccountingReconciliation,
  InvestmentAccountingRow,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import { ExportBar, MetricLine, Panel } from "./panel-shell";
import { usePanelData } from "./use-panel-data";

const ASSET_CLASSES = [
  "All Asset Classes",
  "Sukuk",
  "Wakala Fixed Deposit",
  "Property",
  "Special Fund",
  "Private Credit",
];

/* ---- Investment accounting ---- */

export function InvestmentAccountingPanel() {
  const [assetClass, setAssetClass] = useState(ASSET_CLASSES[0]);
  const filter = assetClass.startsWith("All ") ? undefined : assetClass;

  const load = useCallback(() => getInvestmentAccounting(filter), [filter]);
  const state = usePanelData<InvestmentAccountingRow[]>(load);
  const drilldown = useDrilldown();

  // Every figure on a row belongs to one trade, so each opens that trade's
  // own postings — the legs the cost, the accrual and the receipt came from.
  const openTrade = (row: InvestmentAccountingRow, label: string, value: number) =>
    drilldown.open({
      title: `${label} — ${row.instrument}`,
      caption: `Every posting against this trade, coming to ${formatNumber(value)} ${label.toLowerCase()}.`,
      params: { order_id: row.order_id },
    });

  const columns: Column<InvestmentAccountingRow>[] = [
    { header: "Instrument", cell: (row) => row.instrument },
    { header: "Asset Class", cell: (row) => row.asset_class || "—" },
    { header: "Portfolio", cell: (row) => row.portfolio_name || "—" },
    { header: "Side", cell: (row) => row.side },
    { header: "Trade Date", cell: (row) => formatDate(row.trade_date) },
    { header: "Maturity", cell: (row) => (row.maturity_date ? formatDate(row.maturity_date) : "Undated") },
    { header: "GL Account", cell: (row) => row.ledger_account },
    {
      header: "Cost",
      cell: (row) => <Figure value={row.cost} onOpen={() => openTrade(row, "Cost", row.cost)} />,
      align: "right",
    },
    { header: "Rate / Price", cell: (row) => (row.rate ? formatNumber(row.rate) : "—"), align: "right" },
    {
      header: "Accrued Profit",
      align: "right",
      cell: (row) => (
        <span title={row.accrual_basis}>
          <Figure
            value={row.accrued_profit}
            onOpen={() => openTrade(row, "Accrued profit", row.accrued_profit)}
          />
        </span>
      ),
    },
    {
      header: "Profit Received",
      cell: (row) => (
        <Figure
          value={row.profit_received}
          onOpen={() => openTrade(row, "Profit received", row.profit_received)}
        />
      ),
      align: "right",
    },
    {
      header: "Outstanding",
      cell: (row) => (
        <Figure
          value={row.outstanding}
          onOpen={() => openTrade(row, "Outstanding", row.outstanding)}
        />
      ),
      align: "right",
    },
    { header: "Order", cell: (row) => <StatusPill status={row.order_status} /> },
    { header: "Accounting", cell: (row) => <StatusPill status={row.accounting_status} /> },
  ];

  const rows = state.data ?? [];
  const totals = rows.reduce(
    (running, row) => ({
      cost: running.cost + row.cost,
      accrued: running.accrued + row.accrued_profit,
      received: running.received + row.profit_received,
      outstanding: running.outstanding + row.outstanding,
    }),
    { cost: 0, accrued: 0, received: 0, outstanding: 0 },
  );

  return (
    <>
      <Panel
        title="Investment Accounting"
        description="Each trade's capitalised cost against the profit it has accrued and the profit posted against it."
        state={state}
        actions={
          <ExportBar
            onCsv={() =>
              downloadCsv(
                "investment-accounting.csv",
                ["Instrument", "Asset Class", "Portfolio", "Side", "Trade Date", "Maturity", "GL Account", "Cost", "Rate", "Accrued Profit", "Profit Received", "Outstanding", "Order Status", "Accounting Status"],
                rows.map((row) => [
                  row.instrument,
                  row.asset_class,
                  row.portfolio_name,
                  row.side,
                  row.trade_date,
                  row.maturity_date,
                  row.ledger_account,
                  row.cost,
                  row.rate,
                  row.accrued_profit,
                  row.profit_received,
                  row.outstanding,
                  row.order_status,
                  row.accounting_status,
                ]),
              )
            }
          />
        }
        toolbar={
          <Toolbar>
            <FilterSelect
              label="Asset class"
              options={ASSET_CLASSES}
              value={assetClass}
              onChange={setAssetClass}
            />
          </Toolbar>
        }
      >
        {() => (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(row) => row.order_id}
              empty="No trades captured yet. Investments are raised as orders."
            />
            <Grid cols={4} className="mt-3.5">
              <KpiCard label="Cost" value={formatKsh(totals.cost)} />
              <KpiCard label="Accrued profit" value={formatKsh(totals.accrued)} tone="positive" />
              <KpiCard label="Profit received" value={formatKsh(totals.received)} tone="positive" />
              <KpiCard
                label="Outstanding"
                value={formatKsh(totals.outstanding)}
                tone={totals.outstanding > 0 ? "negative" : "neutral"}
              />
            </Grid>
          </>
        )}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />

      <Card title="How these figures are derived" className="mt-3.5">
        <MetricLine
          label="Accrued profit"
          value="Actual/365 on the placement rate, capped at maturity — deposits, financing and sukuk"
        />
        <MetricLine
          label="Profit received"
          value="Posted PROFIT transactions linked to the trade"
        />
        <MetricLine
          label="Realised and unrealised gains"
          value={<span className="text-warn">Not measured — needs a price feed</span>}
        />
        <p className="muted mt-3 mb-0">
          Property and a special fund carry no rate field of their own, so those rows show no
          accrual instead of a figure that merely looks calculated. Realised and unrealised gains
          are omitted everywhere for the same reason — both need a market price, and reporting
          them as zero would read as &ldquo;no gain&rdquo; rather than &ldquo;not measured&rdquo;.
        </p>
      </Card>
    </>
  );
}

/* ---- Accounting reconciliation ---- */

export function AccountingReconciliationPanel() {
  const load = useCallback(() => getAccountingReconciliation(), []);
  const state = usePanelData<AccountingReconciliation>(load);

  const columns: Column<AccountingControl>[] = [
    { header: "Control", cell: (row) => row.control },
    { header: "Source A", cell: (row) => row.source_a },
    { header: "Source B", cell: (row) => row.source_b },
    { header: "Amount A", cell: (row) => formatNumber(row.amount_a), align: "right" },
    { header: "Amount B", cell: (row) => formatNumber(row.amount_b), align: "right" },
    {
      header: "Difference",
      align: "right",
      cell: (row) => (
        <span className={row.matched ? "" : "text-negative"}>{formatNumber(row.difference)}</span>
      ),
    },
    { header: "Owner", cell: (row) => row.owner },
    {
      header: "Result",
      cell: (row) =>
        row.matched ? <Pill tone="green">Matched</Pill> : <Pill tone="red">Exception</Pill>,
    },
    { header: "Reason", cell: (row) => row.reason || "—" },
  ];

  return (
    <Panel
      title="Accounting Reconciliation"
      description="The general ledger control accounts against the sub-ledgers that should agree with them."
      state={state}
      actions={
        <>
          <button type="button" className="btn-secondary" onClick={state.reload}>
            {state.pending ? "Running…" : "Run Matching"}
          </button>
          <ExportBar
            onCsv={() => {
              if (!state.data) return;
              downloadCsv(
                "accounting-reconciliation.csv",
                ["Control", "Source A", "Source B", "Amount A", "Amount B", "Difference", "Owner", "Matched", "Reason"],
                state.data.controls.map((row) => [
                  row.control,
                  row.source_a,
                  row.source_b,
                  row.amount_a,
                  row.amount_b,
                  row.difference,
                  row.owner,
                  row.matched ? "Matched" : "Exception",
                  row.reason,
                ]),
              );
            }}
          />
        </>
      }
    >
      {(result) => (
        <>
          <Grid cols={3}>
            <KpiCard label="Matched controls" value={result.matched} tone="positive" />
            <KpiCard
              label="Exceptions"
              value={result.exceptions}
              tone={result.exceptions > 0 ? "negative" : "positive"}
            />
            <KpiCard
              label="Auto-match rate"
              value={formatPercent(matchRate(result))}
              hint={`Run at ${new Date(result.run_at).toLocaleTimeString("en-KE")}`}
            />
          </Grid>

          <div className="mt-3.5">
            <DataTable
              columns={columns}
              rows={result.controls}
              rowKey={(row) => row.control}
              empty="Nothing to reconcile yet."
            />
          </div>
        </>
      )}
    </Panel>
  );
}

function matchRate(result: AccountingReconciliation): number {
  const total = result.matched + result.exceptions;
  return total === 0 ? 0 : (result.matched / total) * 100;
}
