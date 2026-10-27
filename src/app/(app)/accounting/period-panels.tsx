"use client";

import { useCallback, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, Toolbar } from "@/components/ui/toolbar";
import {
  getClientPeriodStatement,
  getFirmStatement,
  getPeriodComparison,
} from "@/lib/api/accounting";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  AssetClassProfit,
  AssetProfitLine,
  ClientPeriodRow,
  ClientPeriodStatement,
  ComparisonLine,
  FirmClientProfit,
  FirmPeriodRow,
  FirmStatement,
  PeriodComparison,
  StatementPeriod,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown, type DrilldownParams } from "./drilldown";
import { dedupeClients, StatementsPanel, type PortfolioOption } from "./funds-panels";
import { ExportBar, Panel } from "./panel-shell";
import { usePanelData } from "./use-panel-data";

/**
 * The accounting module read period by period.
 *
 * A client's funds and SIBK's own profit-share are the same kind of statement
 * — a liability account with an opening balance, movements, and a closing
 * balance that opens the next period — so they are built the same way here,
 * and the comparison sets the income statement's periods against each other.
 *
 * Every figure opens the postings behind it; see ./drilldown.
 */

/* ---- Shared controls ---- */

const PERIOD_LABELS: Record<string, StatementPeriod> = {
  Monthly: "monthly",
  Quarterly: "quarterly",
  "Semi-annual": "semi-annual",
  Annual: "annual",
};

const PERIOD_OPTIONS = Object.keys(PERIOD_LABELS);

const today = () => new Date().toISOString().slice(0, 10);
const startOfYear = () => `${new Date().getFullYear()}-01-01`;

/**
 * The period granularity and the span it is read over — the comparison filter
 * the whole module shares, so a quarter means the same thing on each screen.
 */
function usePeriodRange(initialPeriod = "Monthly") {
  const [label, setLabel] = useState(initialPeriod);
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  return { label, setLabel, period: PERIOD_LABELS[label], from, setFrom, to, setTo };
}

function PeriodToolbar({
  range,
  children,
}: {
  range: ReturnType<typeof usePeriodRange>;
  children?: React.ReactNode;
}) {
  return (
    <Toolbar>
      {children}
      <FilterSelect
        label="Period"
        options={PERIOD_OPTIONS}
        value={range.label}
        onChange={range.setLabel}
      />
      <input
        type="date"
        className="input w-auto"
        aria-label="From"
        value={range.from}
        onChange={(event) => range.setFrom(event.target.value)}
      />
      <input
        type="date"
        className="input w-auto"
        aria-label="To"
        value={range.to}
        onChange={(event) => range.setTo(event.target.value)}
      />
    </Toolbar>
  );
}

/**
 * Profit by asset class — fixed deposits against private credit against
 * property. This is the altitude a client reads their own statement at; the
 * placements behind it are the table below.
 */
function AssetClassTable({
  classes,
  onOpen,
  empty,
}: {
  classes: AssetClassProfit[];
  onOpen?: (entry: AssetClassProfit) => void;
  empty: string;
}) {
  const columns: Column<AssetClassProfit>[] = [
    { header: "Asset class", cell: (row) => <b>{row.asset_class}</b> },
    { header: "Placements", cell: (row) => row.placements, align: "right" },
    { header: "Gross profit", cell: (row) => formatNumber(row.gross_profit), align: "right" },
    { header: "Tax & custody", cell: (row) => formatNumber(row.expenses), align: "right" },
    { header: "SIBK share", cell: (row) => formatNumber(row.firm_share), align: "right" },
    {
      header: "Client share",
      cell: (row) => (
        <b>
          <Figure value={row.client_share} onOpen={onOpen ? () => onOpen(row) : undefined} />
        </b>
      ),
      align: "right",
    },
  ];

  const totals = classes.reduce(
    (sum, row) => ({
      gross: sum.gross + row.gross_profit,
      expenses: sum.expenses + row.expenses,
      firm: sum.firm + row.firm_share,
      client: sum.client + row.client_share,
    }),
    { gross: 0, expenses: 0, firm: 0, client: 0 },
  );

  return (
    <DataTable
      columns={columns}
      rows={classes}
      rowKey={(row) => row.asset_class}
      empty={empty}
      footer={
        classes.length === 0 ? null : (
          <tr className="font-semibold border-t-2 border-[#24504a]">
            <td>Total</td>
            <td />
            <td className="text-right whitespace-nowrap">{formatNumber(totals.gross)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.expenses)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.firm)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.client)}</td>
          </tr>
        )
      }
    />
  );
}

/** The placements behind a period's profit, with each share clickable. */
function AssetProfitTable({
  assets,
  showClient,
  onOpen,
  empty,
}: {
  assets: AssetProfitLine[];
  showClient: boolean;
  onOpen: (asset: AssetProfitLine, figure: "gross" | "expenses" | "firm" | "client") => void;
  empty: string;
}) {
  const columns: Column<AssetProfitLine>[] = [
    {
      header: "Placement",
      cell: (row) => (
        <span title={row.instrument_id}>
          <b>{row.order_number || "—"}</b>
          {row.counterparty ? ` · ${row.counterparty}` : ""}
        </span>
      ),
    },
    ...(showClient
      ? [{ header: "Client", cell: (row: AssetProfitLine) => row.client_name || "—" }]
      : []),
    { header: "Asset class", cell: (row) => row.asset_class || "—" },
    {
      header: "Gross profit",
      cell: (row) => <Figure value={row.gross_profit} onOpen={() => onOpen(row, "gross")} />,
      align: "right",
    },
    {
      header: "Tax & custody",
      cell: (row) => <Figure value={row.expenses} onOpen={() => onOpen(row, "expenses")} />,
      align: "right",
    },
    {
      header: "SIBK share",
      cell: (row) => <Figure value={row.firm_share} onOpen={() => onOpen(row, "firm")} />,
      align: "right",
    },
    {
      header: "Client share",
      cell: (row) => (
        <b>
          <Figure value={row.client_share} onOpen={() => onOpen(row, "client")} />
        </b>
      ),
      align: "right",
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={assets}
      rowKey={(row) => row.order_id}
      empty={empty}
    />
  );
}

/* ---- Client statement, period by period ---- */

export function ClientPeriodStatementPanel({ portfolios }: { portfolios: PortfolioOption[] }) {
  const clients = dedupeClients(portfolios);
  const [clientId, setClientId] = useState("");
  const range = usePeriodRange();
  const [openPeriod, setOpenPeriod] = useState<string | null>(null);
  const drilldown = useDrilldown();

  const load = useCallback(
    () =>
      getClientPeriodStatement({
        client_id: clientId || undefined,
        from: range.from,
        to: range.to,
        period: range.period,
      }),
    [clientId, range.from, range.to, range.period],
  );
  const state = usePanelData<ClientPeriodStatement>(load);

  const wholeBook = clientId === "";

  /** Scopes every drill-down to the client the statement was read for. */
  const scoped = (params: DrilldownParams): DrilldownParams =>
    wholeBook ? params : { ...params, client_id: clientId };

  const openMovement = (row: ClientPeriodRow, type: string, label: string, value: number) =>
    drilldown.open({
      title: `${label} — ${row.label}`,
      caption: `${label} posted between ${formatDate(row.start)} and ${formatDate(
        row.end,
      )}, coming to ${formatNumber(value)}.`,
      params: scoped({ type, from: row.start, to: row.end }),
    });

  const openAsset = (
    asset: AssetProfitLine,
    figure: "gross" | "expenses" | "firm" | "client",
    from: string,
    to: string,
    periodLabel: string,
  ) =>
    drilldown.open({
      title: `${asset.order_number || asset.counterparty} — ${periodLabel}`,
      caption: `Every leg posted against this placement between ${formatDate(from)} and ${formatDate(
        to,
      )}. Income credited less every expense debited is the client's share; what SIBK kept is the leg credited to the firm's fee payable. Drilled into: ${figure}.`,
      params: { order_id: asset.order_id, from, to },
    });

  const columns: Column<ClientPeriodRow>[] = [
    { header: "Period", cell: (row) => <b>{row.label}</b> },
    { header: "Opening", cell: (row) => formatNumber(row.opening), align: "right" },
    {
      header: "Receipts",
      cell: (row) => (
        <Figure
          value={row.receipts}
          onOpen={() => openMovement(row, "RECEIPT", "Contributions and receipts", row.receipts)}
        />
      ),
      align: "right",
    },
    {
      header: "Invested",
      cell: (row) => (
        <Figure
          value={row.investments}
          onOpen={() => openMovement(row, "INVESTMENT", "Investments", row.investments)}
        />
      ),
      align: "right",
    },
    {
      header: "Profit earned",
      cell: (row) => (
        <b>
          <Figure
            value={row.profit_earned}
            onOpen={() =>
              drilldown.open({
                title: `Profit earned — ${row.label}`,
                caption: `Every leg posted against this client's placements between ${formatDate(
                  row.start,
                )} and ${formatDate(row.end)}. Income credited less every expense debited is the ${formatNumber(
                  row.profit_earned,
                )} left for the client.`,
                params: scoped({ from: row.start, to: row.end }),
              })
            }
          />
        </b>
      ),
      align: "right",
    },
    {
      header: "Fees",
      cell: (row) => (
        <Figure value={row.fees} onOpen={() => openMovement(row, "FEE", "Fees", row.fees)} />
      ),
      align: "right",
    },
    {
      header: "Withdrawals",
      cell: (row) => (
        <Figure
          value={row.withdrawals}
          onOpen={() => openMovement(row, "WITHDRAWAL", "Withdrawals", row.withdrawals)}
          className="text-negative"
        />
      ),
      align: "right",
    },
    {
      header: "Transfers",
      cell: (row) => (
        <Figure
          value={row.transfers}
          onOpen={() => openMovement(row, "TRANSFER", "Transfers", row.transfers)}
        />
      ),
      align: "right",
    },
    {
      header: "Closing",
      cell: (row) => <b>{formatNumber(row.closing)}</b>,
      align: "right",
    },
  ];

  return (
    <>
      <Panel
        title="Client statement by period"
        description="Each period's opening balance, what moved it, and what it closed on — the closing balance of one period opening the next. Select a period to see which placements earned its profit."
        state={state}
        actions={
          <ExportBar
            onCsv={() => {
              if (!state.data) return;
              downloadCsv(
                `client-statement-${state.data.period}.csv`,
                [
                  "Period",
                  "Opening",
                  "Receipts",
                  "Investments",
                  "Profit earned",
                  "Fees",
                  "Withdrawals",
                  "Transfers",
                  "Closing",
                ],
                state.data.rows.map((row) => [
                  row.label,
                  row.opening,
                  row.receipts,
                  row.investments,
                  row.profit_earned,
                  row.fees,
                  row.withdrawals,
                  row.transfers,
                  row.closing,
                ]),
              );
            }}
          />
        }
        toolbar={
          <PeriodToolbar range={range}>
            <select
              className="select w-auto"
              aria-label="Client"
              value={clientId}
              onChange={(event) => {
                setClientId(event.target.value);
                setOpenPeriod(null);
              }}
            >
              <option value="">All clients</option>
              {clients.map((client) => (
                <option key={client.clientId} value={client.clientId}>
                  {client.clientName}
                </option>
              ))}
            </select>
          </PeriodToolbar>
        }
      >
        {(statement) => {
          const selected = statement.rows.find((row) => row.period === openPeriod) ?? null;
          return (
            <>
              <Grid cols={4}>
                <KpiCard label="Opening balance" value={formatKsh(statement.opening)} />
                <KpiCard
                  label="Profit earned"
                  value={formatKsh(statement.profit_earned)}
                  tone="positive"
                  hint={`Across ${statement.asset_classes.length} asset class(es)`}
                />
                <KpiCard
                  label="Withdrawals"
                  value={formatKsh(-statement.withdrawals)}
                  tone="negative"
                />
                <KpiCard label="Closing balance" value={formatKsh(statement.closing)} />
              </Grid>

              <div className="mt-3.5">
                <DataTable
                  columns={columns}
                  rows={statement.rows}
                  rowKey={(row) => row.period}
                  selectedKey={openPeriod}
                  onRowClick={(row) =>
                    setOpenPeriod(row.period === openPeriod ? null : row.period)
                  }
                  empty="Nothing posted in this range."
                />
              </div>

              <Card
                className="mt-3.5"
                title={
                  selected
                    ? `Profit by asset class — ${selected.label}`
                    : "Profit by asset class — whole range"
                }
              >
                <p className="muted mt-0">
                  {selected
                    ? "What each asset class in this client's portfolio earned in the selected period, and the client's share of it. Select the period again to go back to the whole range."
                    : "What each asset class in this client's portfolio earned over the whole range. Select a period above to narrow it."}
                </p>
                <AssetClassTable
                  classes={selected ? selected.asset_classes : statement.asset_classes}
                  empty="No asset class earned anything in this period."
                />
              </Card>

              <Card
                className="mt-3.5"
                title={
                  selected
                    ? `Profit by placement — ${selected.label}`
                    : "Profit by placement — whole range"
                }
              >
                <p className="muted mt-0">
                  {selected
                    ? "The placements the asset classes above are made up of."
                    : "The placements the asset classes above are made up of, over the whole range."}
                </p>
                <AssetProfitTable
                  assets={selected ? selected.assets : statement.assets}
                  showClient={wholeBook}
                  onOpen={(asset, figure) =>
                    openAsset(
                      asset,
                      figure,
                      selected ? selected.start : statement.from,
                      selected ? selected.end : statement.to,
                      selected ? selected.label : "whole range",
                    )
                  }
                  empty="No placement earned anything in this period."
                />
              </Card>
            </>
          );
        }}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/**
 * The Client Statements tab.
 *
 * The period view answers "how is this client doing", the movement view "what
 * exactly was posted" — the same statement at two altitudes, so the tab
 * offers both rather than one replacing the other.
 */
export function ClientStatementsPanel({ portfolios }: { portfolios: PortfolioOption[] }) {
  const [view, setView] = useState<"periods" | "movements">("periods");

  return (
    <>
      <div className="seg mb-3.5 no-print" role="group" aria-label="Client statement view">
        <button
          type="button"
          data-active={view === "periods"}
          aria-pressed={view === "periods"}
          onClick={() => setView("periods")}
        >
          By period
        </button>
        <button
          type="button"
          data-active={view === "movements"}
          aria-pressed={view === "movements"}
          onClick={() => setView("movements")}
        >
          By movement
        </button>
      </div>

      {view === "periods" ? (
        <ClientPeriodStatementPanel portfolios={portfolios} />
      ) : (
        <StatementsPanel portfolios={portfolios} />
      )}
    </>
  );
}

/* ---- SIBK's own statement ---- */

export function FirmStatementPanel() {
  const range = usePeriodRange();
  const [openPeriod, setOpenPeriod] = useState<string | null>(null);
  const drilldown = useDrilldown();

  const load = useCallback(
    () => getFirmStatement({ from: range.from, to: range.to, period: range.period }),
    [range.from, range.to, range.period],
  );
  const state = usePanelData<FirmStatement>(load);

  const account = state.data?.account ?? "2320";

  const openEarned = (row: FirmPeriodRow) =>
    drilldown.open({
      title: `SIBK profit-share earned — ${row.label}`,
      caption: `Every profit-share credited to the firm between ${formatDate(
        row.start,
      )} and ${formatDate(row.end)}, coming to ${formatNumber(row.earned)}.`,
      params: { account, side: "CREDIT", from: row.start, to: row.end },
    });

  const openSettled = (row: FirmPeriodRow) =>
    drilldown.open({
      title: `Transferred to SIBK — ${row.label}`,
      caption: `What was swept out of custody to the firm's own cash account between ${formatDate(
        row.start,
      )} and ${formatDate(row.end)}.`,
      params: { account, side: "DEBIT", from: row.start, to: row.end },
    });

  const openClient = (client: FirmClientProfit, from: string, to: string, label: string) =>
    drilldown.open({
      title: `${client.client_name} — ${label}`,
      caption: `What this client's holdings earned SIBK between ${formatDate(from)} and ${formatDate(
        to,
      )}, coming to ${formatNumber(client.earned)}.`,
      params: { account, side: "CREDIT", client_id: client.client_id, from, to },
    });

  const periodColumns: Column<FirmPeriodRow>[] = [
    { header: "Period", cell: (row) => <b>{row.label}</b> },
    { header: "Opening", cell: (row) => formatNumber(row.opening), align: "right" },
    {
      header: "Profit earned",
      cell: (row) => <Figure value={row.earned} onOpen={() => openEarned(row)} />,
      align: "right",
    },
    {
      header: "Transferred out",
      cell: (row) => <Figure value={row.settled} onOpen={() => openSettled(row)} />,
      align: "right",
    },
    {
      header: "Closing",
      cell: (row) => <b>{formatNumber(row.closing)}</b>,
      align: "right",
    },
    { header: "Clients", cell: (row) => row.clients.length || "—", align: "right" },
  ];

  const clientColumn = (from: () => string, to: () => string, label: () => string) =>
    [
      { header: "Client", cell: (row: FirmClientProfit) => row.client_name || "—" },
      {
        header: "Profit to SIBK",
        cell: (row: FirmClientProfit) => (
          <b>
            <Figure value={row.earned} onOpen={() => openClient(row, from(), to(), label())} />
          </b>
        ),
        align: "right" as const,
      },
      {
        header: "Transferred out",
        cell: (row: FirmClientProfit) => formatNumber(row.settled),
        align: "right" as const,
      },
    ] satisfies Column<FirmClientProfit>[];

  return (
    <>
      <Panel
        title="SIBK Statement"
        description="The firm's own profit-share account: what every client's holdings earned SIBK, period by period, what has been transferred out of custody, and what is still owed to the firm."
        state={state}
        actions={
          <ExportBar
            onCsv={() => {
              if (!state.data) return;
              downloadCsv(
                `sibk-statement-${state.data.period}.csv`,
                ["Period", "Opening", "Profit earned", "Transferred out", "Closing"],
                state.data.rows.map((row) => [
                  row.label,
                  row.opening,
                  row.earned,
                  row.settled,
                  row.closing,
                ]),
              );
            }}
          />
        }
        toolbar={<PeriodToolbar range={range} />}
      >
        {(statement) => {
          const selected = statement.rows.find((row) => row.period === openPeriod) ?? null;
          return (
            <>
              <Grid cols={4}>
                <KpiCard label="Opening balance" value={formatKsh(statement.opening)} />
                <KpiCard
                  label="Total profit earned"
                  value={formatKsh(statement.total_earned)}
                  tone="positive"
                  hint={`From ${statement.clients.length} client(s)`}
                />
                <KpiCard
                  label="Transferred to SIBK"
                  value={formatKsh(statement.total_settled)}
                />
                <KpiCard
                  label="Still owed to SIBK"
                  value={formatKsh(statement.closing)}
                  hint={`${statement.account} · ${statement.account_name}`}
                />
              </Grid>

              <div className="mt-3.5">
                <DataTable
                  columns={periodColumns}
                  rows={statement.rows}
                  rowKey={(row) => row.period}
                  selectedKey={openPeriod}
                  onRowClick={(row) =>
                    setOpenPeriod(row.period === openPeriod ? null : row.period)
                  }
                  empty="The firm earned nothing in this range."
                />
              </div>

              <Card
                className="mt-3.5"
                title={
                  selected ? `Profit by client — ${selected.label}` : "Profit by client — whole range"
                }
              >
                <p className="muted mt-0">
                  {selected
                    ? "What each client's holdings earned the firm in the selected period. Select the period again to go back to the whole range."
                    : "What each client's holdings earned the firm over the whole range. Select a period above to narrow it."}
                </p>
                <DataTable
                  columns={clientColumn(
                    () => (selected ? selected.start : statement.from),
                    () => (selected ? selected.end : statement.to),
                    () => (selected ? selected.label : "whole range"),
                  )}
                  rows={selected ? selected.clients : statement.clients}
                  rowKey={(row, index) => `${row.client_id}-${index}`}
                  empty="No client earned the firm anything in this period."
                />
              </Card>

              <Card
                className="mt-3.5"
                title={
                  selected
                    ? `Profit by asset class — ${selected.label}`
                    : "Profit by asset class — whole range"
                }
              >
                <p className="muted mt-0">
                  Which asset classes earned the firm its profit-share, and what the same
                  placements left for their clients.
                </p>
                <AssetClassTable
                  classes={selected ? selected.asset_classes : statement.asset_classes}
                  empty="No asset class earned the firm anything in this period."
                />
              </Card>

              <Card className="mt-3.5" title="Profit by placement — whole range">
                <p className="muted mt-0">
                  Every placement behind the firm&apos;s profit-share, largest first. The client
                  share beside it is what the same placement left for its owner.
                </p>
                <AssetProfitTable
                  assets={statement.assets}
                  showClient
                  onOpen={(asset) =>
                    drilldown.open({
                      title: `${asset.order_number || asset.counterparty} — whole range`,
                      caption: `Every leg posted against this placement between ${formatDate(
                        statement.from,
                      )} and ${formatDate(statement.to)}.`,
                      params: {
                        order_id: asset.order_id,
                        from: statement.from,
                        to: statement.to,
                      },
                    })
                  }
                  empty="No placement earned the firm anything in this range."
                />
              </Card>
            </>
          );
        }}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/* ---- Comparison across periods ---- */

export function ComparisonPanel() {
  const range = usePeriodRange("Quarterly");
  const drilldown = useDrilldown();

  const load = useCallback(
    () => getPeriodComparison({ from: range.from, to: range.to, period: range.period }),
    [range.from, range.to, range.period],
  );
  const state = usePanelData<PeriodComparison>(load);

  return (
    <>
      <Panel
        title="Period comparison"
        description="The income statement read one period at a time rather than as a single span, so a month, quarter, half or year can be set against the ones around it."
        state={state}
        actions={
          <ExportBar
            onCsv={() => {
              if (!state.data) return;
              const headers = [
                "Section",
                "Account",
                "Line",
                ...state.data.periods.map((period) => period.label),
                "Total",
              ];
              const line = (section: string) => (row: ComparisonLine) =>
                [section, row.code, row.name, ...row.amounts, row.total];
              downloadCsv(`comparison-${state.data.period}.csv`, headers, [
                ...state.data.income.map(line("Income")),
                [
                  "Income",
                  "",
                  "Total income",
                  ...state.data.total_income,
                  state.data.total_income.reduce((sum, value) => sum + value, 0),
                ],
                ...state.data.expenses.map(line("Expenses")),
                [
                  "Expenses",
                  "",
                  "Total expenses",
                  ...state.data.total_expense,
                  state.data.total_expense.reduce((sum, value) => sum + value, 0),
                ],
                [
                  "",
                  "",
                  "Net profit",
                  ...state.data.net_profit,
                  state.data.net_profit.reduce((sum, value) => sum + value, 0),
                ],
              ]);
            }}
          />
        }
        toolbar={<PeriodToolbar range={range} />}
      >
        {(comparison) => (
          <ComparisonTable
            comparison={comparison}
            onOpen={(code, name, position) => {
              const period = comparison.periods[position];
              drilldown.open({
                title: `${code} · ${name} — ${period.label}`,
                caption: `Every posting on this account between ${formatDate(
                  period.start,
                )} and ${formatDate(period.end)}.`,
                params: { account: code, from: period.start, to: period.end },
              });
            }}
          />
        )}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/**
 * Periods across, accounts down. Written out rather than passed through
 * DataTable because the columns are not known until the data arrives, and
 * the section headings and totals are rows in their own right.
 */
function ComparisonTable({
  comparison,
  onOpen,
}: {
  comparison: PeriodComparison;
  onOpen: (code: string, name: string, position: number) => void;
}) {
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

  const lineRows = (lines: ComparisonLine[], empty: string) =>
    lines.length === 0 ? (
      <tr>
        <td colSpan={comparison.periods.length + 2} className="muted pl-6">
          {empty}
        </td>
      </tr>
    ) : (
      lines.map((line) => (
        <tr key={line.code}>
          <td className="pl-6 whitespace-nowrap">
            {line.code} · {line.name}
          </td>
          {line.amounts.map((amount, position) => (
            <td
              key={comparison.periods[position].period}
              className="text-right whitespace-nowrap"
            >
              <Figure
                value={amount}
                onOpen={() => onOpen(line.code, line.name, position)}
              />
            </td>
          ))}
          <td className="text-right whitespace-nowrap font-semibold">
            {formatNumber(line.total)}
          </td>
        </tr>
      ))
    );

  const totalRow = (label: string, values: number[], emphasis: string) => (
    <tr className={emphasis}>
      <td className="whitespace-nowrap">{label}</td>
      {values.map((value, position) => (
        <td
          key={comparison.periods[position].period}
          className={`text-right whitespace-nowrap ${value < 0 ? "text-negative" : ""}`}
        >
          {formatNumber(value)}
        </td>
      ))}
      <td className="text-right whitespace-nowrap">{formatNumber(total(values))}</td>
    </tr>
  );

  /**
   * How each period moved against the one before it. The first period has
   * nothing to be compared with, so it is left blank rather than being
   * reported as a rise from nothing.
   */
  const movementRow = (values: number[]) => (
    <tr className="muted">
      <td className="whitespace-nowrap pl-6">vs previous period</td>
      {values.map((value, position) => {
        const previous = position === 0 ? null : values[position - 1];
        if (previous === null) {
          return (
            <td key={comparison.periods[position].period} className="text-right">
              —
            </td>
          );
        }
        const change = round2(value - previous);
        const percent = previous === 0 ? null : (change / Math.abs(previous)) * 100;
        return (
          <td
            key={comparison.periods[position].period}
            className={`text-right whitespace-nowrap ${
              change > 0 ? "text-positive" : change < 0 ? "text-negative" : ""
            }`}
          >
            {change === 0
              ? "—"
              : `${change > 0 ? "▲" : "▼"} ${formatNumber(Math.abs(change))}${
                  percent === null ? "" : ` (${Math.abs(percent).toFixed(1)}%)`
                }`}
          </td>
        );
      })}
      <td />
    </tr>
  );

  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Account</th>
            {comparison.periods.map((period) => (
              <th key={period.period} className="text-right whitespace-nowrap">
                {period.label}
              </th>
            ))}
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={comparison.periods.length + 2} className="label pt-4">
              Income
            </td>
          </tr>
          {lineRows(comparison.income, "No income posted in this range.")}
          {totalRow("Total income", comparison.total_income, "font-semibold border-t border-line")}

          <tr>
            <td colSpan={comparison.periods.length + 2} className="label pt-4">
              Expenses
            </td>
          </tr>
          {lineRows(comparison.expenses, "No expenses posted in this range.")}
          {totalRow(
            "Total expenses",
            comparison.total_expense,
            "font-semibold border-t border-line",
          )}

          {totalRow(
            "Net profit",
            comparison.net_profit,
            "font-semibold border-t-2 border-[#24504a] text-[15px]",
          )}
          {movementRow(comparison.net_profit)}
        </tbody>
      </table>
    </div>
  );
}

/** Two decimals, so a difference of two rounded figures is not 0.009999. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
