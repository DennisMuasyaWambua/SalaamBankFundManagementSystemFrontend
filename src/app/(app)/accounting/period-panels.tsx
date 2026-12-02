"use client";

import { useCallback, useState } from "react";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, Toolbar } from "@/components/ui/toolbar";
import {
  getBalanceBreakdown,
  getClientPeriodStatement,
  getFirmStatement,
  getPeriodComparison,
} from "@/lib/api/accounting";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  AssetClassProfit,
  AssetProfitLine,
  BalanceBreakdown,
  ClientPeriodRow,
  ClientPeriodStatement,
  ComparisonLine,
  FirmClientProfit,
  FirmPeriodRow,
  FirmStatement,
  LedgerAccount,
  PeriodComparison,
  PeriodMovements,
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

/** The day before a period starts, which is the day the one before it ended. */
function dayBefore(date: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - 1);
  return at.toISOString().slice(0, 10);
}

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
 * A running balance down a list of lines, opening on the balance the period
 * itself opened with — so the last line lands on the position once every one
 * of them has been taken in.
 */
function withRunning<T>(rows: T[], opening: number, pick: (row: T) => number) {
  let running = opening;
  return rows.map((row) => {
    running = Math.round((running + pick(row)) * 100) / 100;
    return { ...row, balance: running };
  });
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
  opening,
  balanceOn,
}: {
  classes: AssetClassProfit[];
  onOpen?: (entry: AssetClassProfit) => void;
  empty: string;
  /** Where the running balance starts. Omit to leave the column off. */
  opening?: number;
  /** Which figure the balance takes in. Defaults to the client's share. */
  balanceOn?: (row: AssetClassProfit) => number;
}) {
  const pick = balanceOn ?? ((row: AssetClassProfit) => row.client_share);
  const rows = withRunning(classes, opening ?? 0, pick);
  type Row = (typeof rows)[number];

  const columns: Column<Row>[] = [
    { header: "Asset class", cell: (row) => row.asset_class },
    { header: "Placements", cell: (row) => row.placements, align: "right" },
    { header: "Gross profit", cell: (row) => formatNumber(row.gross_profit), align: "right" },
    { header: "Tax & custody", cell: (row) => formatNumber(row.expenses), align: "right" },
    { header: "SIBK share", cell: (row) => formatNumber(row.firm_share), align: "right" },
    {
      header: "Client share",
      cell: (row) => <Figure value={row.client_share} onOpen={onOpen ? () => onOpen(row) : undefined} />,
      align: "right",
    },
    ...(opening === undefined
      ? []
      : [
          {
            header: "Balance",
            cell: (row: Row) => formatNumber(row.balance),
            align: "right" as const,
          },
        ]),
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
      rows={rows}
      rowKey={(row) => row.asset_class}
      empty={empty}
      footer={
        classes.length === 0 ? null : (
          <tr className="font-semibold">
            <td />
            <td className="text-right">Total</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.gross)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.expenses)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.firm)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.client)}</td>
            {opening === undefined ? null : (
              <td className="text-right whitespace-nowrap">
                {formatNumber(rows[rows.length - 1]?.balance ?? opening)}
              </td>
            )}
          </tr>
        )
      }
    />
  );
}

/**
 * What one expanded period is made up of. Kept with the row it belongs to
 * rather than in a panel elsewhere on the page, so the figure and its
 * explanation are read together.
 */
function PeriodDetail({
  title,
  empty,
  hasContent,
  children,
}: {
  title: string;
  empty: string;
  hasContent: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <p className="label mt-0 mb-2">{title}</p>
      {hasContent ? children : <p className="muted m-0">{empty}</p>}
    </>
  );
}

/** Which column of a placement's profit line was opened. */
type ProfitFigure = "gross" | "expenses" | "firm" | "client";

/** What each of those columns is called where a figure is named in prose. */
const PROFIT_FIGURE_LABELS: Record<ProfitFigure, string> = {
  gross: "Gross profit",
  expenses: "Tax and custody fees",
  firm: "SIBK's share",
  client: "The client's share",
};

/** The placements behind a period's profit, with each share clickable. */
function AssetProfitTable({
  assets,
  showClient,
  onOpen,
  empty,
  opening,
  balanceOn,
}: {
  assets: AssetProfitLine[];
  showClient: boolean;
  onOpen: (asset: AssetProfitLine, figure: ProfitFigure) => void;
  empty: string;
  /** Where the running balance starts. Omit to leave the column off. */
  opening?: number;
  /** Which figure the balance takes in. Defaults to the client's share. */
  balanceOn?: (row: AssetProfitLine) => number;
}) {
  const pick = balanceOn ?? ((row: AssetProfitLine) => row.client_share);
  const rows = withRunning(assets, opening ?? 0, pick);
  type Row = (typeof rows)[number];

  const columns: Column<Row>[] = [
    {
      header: "Placement",
      cell: (row) => (
        <span title={row.instrument_id}>
          {row.order_number || "—"}
          {row.counterparty ? ` · ${row.counterparty}` : ""}
        </span>
      ),
    },
    ...(showClient ? [{ header: "Client", cell: (row: Row) => row.client_name || "—" }] : []),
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
      cell: (row) => <Figure value={row.client_share} onOpen={() => onOpen(row, "client")} />,
      align: "right",
    },
    ...(opening === undefined
      ? []
      : [
          {
            header: "Balance",
            cell: (row: Row) => formatNumber(row.balance),
            align: "right" as const,
          },
        ]),
  ];

  const totals = profitTotals(assets);

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(row) => row.order_id}
      empty={empty}
      footer={
        assets.length === 0 ? null : (
          <tr className="font-semibold">
            <td />
            {showClient ? <td /> : null}
            <td className="text-right">Total</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.gross)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.expenses)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.firm)}</td>
            <td className="text-right whitespace-nowrap">{formatNumber(totals.client)}</td>
            {opening === undefined ? null : (
              <td className="text-right whitespace-nowrap">
                {formatNumber(rows[rows.length - 1]?.balance ?? opening)}
              </td>
            )}
          </tr>
        )
      }
    />
  );
}

/**
 * An arithmetic breakdown: the lines a figure is made of, each carrying the
 * sign it takes into the sum, and the figure itself under the rule.
 *
 * Stating the sums is the whole point of opening a figure. A list of
 * postings is evidence, not an explanation — the reader should not have to
 * add up a ledger to find out where a number on a statement came from.
 */
function Arithmetic({
  lines,
  total,
}: {
  lines: { label: string; value: number; hint?: string }[];
  total: { label: string; value: number };
}) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {lines.map((line) => (
          <tr key={line.label}>
            <td className="py-1">
              {line.label}
              {line.hint ? <span className="muted block text-[10px]">{line.hint}</span> : null}
            </td>
            <td className="py-1 text-right whitespace-nowrap align-top">
              {line.value < 0 ? "− " : "+ "}
              {formatNumber(Math.abs(line.value))}
            </td>
          </tr>
        ))}
        <tr className="font-semibold border-t border-line">
          <td className="py-1">{total.label}</td>
          <td className="py-1 text-right whitespace-nowrap">{formatNumber(total.value)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * The control formula every balance settles on: receipts less investments,
 * plus the profit earned, less fees and withdrawals, plus or minus
 * transfers. The same formula settleMovement applies on the server, so the
 * balance this adds up to is the one the statement states.
 *
 * A column that moved nothing still earns its line — a breakdown that
 * silently dropped the quiet ones would leave the reader unable to tell
 * that nothing else contributed.
 */
function MovementFormula({ movements }: { movements: PeriodMovements }) {
  return (
    <Arithmetic
      lines={[
        { label: "Receipts", value: movements.receipts },
        { label: "Invested", value: -movements.investments },
        {
          label: "Profit earned (the client's share)",
          value: movements.profit_earned,
          hint: "Gross profit less tax, custody fees and SIBK's share — opened out below",
        },
        { label: "Fees", value: -movements.fees },
        { label: "Withdrawals", value: -movements.withdrawals },
        { label: "Transfers", value: movements.transfers },
      ]}
      total={{ label: "Balance", value: movements.movement }}
    />
  );
}

/** What a run of placements earned, and how it divided. */
function profitTotals(assets: AssetProfitLine[]) {
  return assets.reduce(
    (sum, asset) => ({
      gross: round2(sum.gross + asset.gross_profit),
      expenses: round2(sum.expenses + asset.expenses),
      firm: round2(sum.firm + asset.firm_share),
      client: round2(sum.client + asset.client_share),
    }),
    { gross: 0, expenses: 0, firm: 0, client: 0 },
  );
}

/**
 * How a profit-share figure was arrived at: what the placements earned
 * gross, each deduction that came off it, and what was left for whoever
 * the statement belongs to.
 *
 * Read off the accrual legs themselves (see AssetProfitLine), so the
 * deductions are the postings the income statement carries rather than a
 * percentage applied after the fact — gross less tax and custody fees less
 * one side's share is the other side's share by construction.
 */
function ProfitWaterfall({
  assets,
  perspective,
}: {
  assets: AssetProfitLine[];
  perspective: "client" | "firm";
}) {
  // Nothing earned is not an arithmetic breakdown of nought — the tables
  // below say so in words instead.
  if (assets.length === 0) return null;

  const totals = profitTotals(assets);
  return (
    <Arithmetic
      lines={[
        {
          label: "Gross profit earned on the placements",
          value: totals.gross,
          hint: `Income credited against ${assets.length} placement${
            assets.length === 1 ? "" : "s"
          }, including any withholding tax the payer deducted at source`,
        },
        {
          label: "Less tax and custody fees",
          value: -totals.expenses,
          hint: "Withholding tax, the custodian's own fee, excise duty and VAT",
        },
        perspective === "client"
          ? {
              label: "Less SIBK's profit-share",
              value: -totals.firm,
              hint: "The manager's share, credited to Fund Management Fee Payable — SIBK (2320)",
            }
          : {
              label: "Less the client's share",
              value: -totals.client,
              hint: "What the same placements left for their owners",
            },
      ]}
      total={
        perspective === "client"
          ? { label: "The client's share", value: totals.client }
          : { label: "SIBK's share", value: totals.firm }
      }
    />
  );
}

/**
 * What a run of placements earned, opened out from the single "Profit
 * earned" figure: by asset class, then by the placement itself. Shared by
 * the balance breakdown (profit folded into a balance as of a date) and the
 * period's own profit-earned figure (already loaded on the row, so no
 * separate fetch is needed there).
 */
function ProfitDetail({
  assetClasses,
  assets,
  showClient,
  perspective = "client",
  onOpenAsset,
}: {
  assetClasses: AssetClassProfit[];
  assets: AssetProfitLine[];
  showClient: boolean;
  /** Whose share the arithmetic lands on. The client's, unless this is SIBK's own statement. */
  perspective?: "client" | "firm";
  onOpenAsset: (asset: AssetProfitLine, figure: ProfitFigure) => void;
}) {
  if (assetClasses.length === 0 && assets.length === 0) {
    return <p className="muted mt-0">No placement earned anything over this span.</p>;
  }
  return (
    <>
      <ProfitWaterfall assets={assets} perspective={perspective} />
      <p className="label mt-4 mb-2">By asset class</p>
      <AssetClassTable classes={assetClasses} empty="No asset class earned anything over this span." />
      <p className="label mt-4 mb-2">By placement</p>
      <AssetProfitTable
        assets={assets}
        showClient={showClient}
        onOpen={onOpenAsset}
        empty="No placement earned anything over this span."
      />
    </>
  );
}

/** Holds whichever balance-as-of-a-date figure is currently open. */
function useBalanceBreakdown() {
  const [request, setRequest] = useState<BalanceBreakdownRequest | null>(null);
  return { request, open: setRequest, close: () => setRequest(null) };
}

interface BalanceBreakdownRequest {
  title: string;
  caption?: string;
  clientId?: string;
  portfolioId?: string;
  asOf: string;
}

/**
 * How a balance as of one date was arrived at: there is no single ledger
 * account to read this off (a client's trust funds, the receipts and
 * investments against it, and the profit recognised long before any of it
 * is swept into trust funds, are all different accounts) — so the server
 * works the same control formula every period row settles on back to
 * inception, and this is that answer rather than a flat list of postings
 * that would only net to zero.
 */
function BalanceBreakdownModal({
  request,
  onClose,
  onOpenAsset,
}: {
  request: BalanceBreakdownRequest | null;
  onClose: () => void;
  onOpenAsset: (asset: AssetProfitLine, figure: ProfitFigure, asOf: string) => void;
}) {
  return (
    <Modal
      open={request !== null}
      onClose={onClose}
      size="full"
      title={request?.title ?? "How this balance was arrived at"}
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {request ? (
        <BalanceBreakdownBody
          request={request}
          onOpenAsset={(asset, figure) => onOpenAsset(asset, figure, request.asOf)}
        />
      ) : null}
    </Modal>
  );
}

function BalanceBreakdownBody({
  request,
  onOpenAsset,
}: {
  request: BalanceBreakdownRequest;
  onOpenAsset: (asset: AssetProfitLine, figure: ProfitFigure) => void;
}) {
  const key = `${request.clientId ?? ""}|${request.portfolioId ?? ""}|${request.asOf}`;
  const load = useCallback(
    () =>
      getBalanceBreakdown({
        client_id: request.clientId,
        portfolio_id: request.portfolioId,
        as_of: request.asOf,
      }),
    [key], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const state = usePanelData<BalanceBreakdown>(load);

  if (state.forbidden) return <ApiErrorPanel error={state.error} forbidden />;

  return (
    <>
      <ApiErrorPanel error={state.error} />
      {request.caption ? <p className="muted mt-0">{request.caption}</p> : null}
      {state.pending && !state.data ? (
        <p className="muted text-center py-10 m-0">Loading…</p>
      ) : state.data ? (
        <>
          <p className="label mt-0 mb-2">How the balance is made up</p>
          <MovementFormula movements={state.data} />

          {state.data.profit_earned !== 0 || state.data.assets.length > 0 ? (
            <>
              <p className="label mt-4 mb-2">
                How the {formatNumber(state.data.profit_earned)} of profit in it was arrived at
              </p>
              <ProfitDetail
                assetClasses={state.data.asset_classes}
                assets={state.data.assets}
                showClient={!request.clientId}
                onOpenAsset={onOpenAsset}
              />
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/* ---- Client statement, period by period ---- */

export function ClientPeriodStatementPanel({ portfolios }: { portfolios: PortfolioOption[] }) {
  const clients = dedupeClients(portfolios);
  const [clientId, setClientId] = useState("");
  const range = usePeriodRange();
  const [openPeriod, setOpenPeriod] = useState<string | null>(null);
  const drilldown = useDrilldown();
  const balanceBreakdown = useBalanceBreakdown();
  const [profitDetail, setProfitDetail] = useState<{
    title: string;
    caption: string;
    from: string;
    to: string;
    assetClasses: AssetClassProfit[];
    assets: AssetProfitLine[];
  } | null>(null);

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

  /**
   * A balance is everything settled up to a date, not a movement of its
   * own — there is no single ledger account it reads off, so it is worked
   * out the same way the statement works it out, not read off the raw
   * journal (see BalanceBreakdownModal). An opening balance is the position
   * the day before the period starts, so it is read up to the day before —
   * which is exactly what the period before it closed on.
   */
  const openBalance = (boundary: string, label: string, value: number, isOpening: boolean) => {
    const upTo = isOpening ? dayBefore(boundary) : boundary;
    balanceBreakdown.open({
      title: `Balance ${label}`,
      caption: `Everything settled on this client's funds up to ${formatDate(
        upTo,
      )}, which comes to the ${formatNumber(value)} balance${
        isOpening ? " the period opens on — the balance the period before it closed on." : "."
      }`,
      clientId: wholeBook ? undefined : clientId,
      asOf: upTo,
    });
  };

  /**
   * One placement's own arithmetic, and the postings it is read off. The
   * breakdown is what was clicked explained; the legs beneath it are the
   * evidence, which on their own net to nought and explain nothing.
   */
  const openAsset = (
    asset: AssetProfitLine,
    figure: ProfitFigure,
    from: string,
    to: string,
    periodLabel: string,
  ) =>
    drilldown.open({
      title: `${PROFIT_FIGURE_LABELS[figure]} on ${
        asset.order_number || asset.counterparty
      }${periodLabel ? ` — ${periodLabel}` : ""}`,
      caption: `What this placement earned${
        from ? ` between ${formatDate(from)} and ${formatDate(to)}` : ` up to ${formatDate(to)}`
      }, and how it divided.`,
      breakdown: <ProfitWaterfall assets={[asset]} perspective="client" />,
      params: from ? { order_id: asset.order_id, from, to } : { order_id: asset.order_id, to },
    });

  const columns: Column<ClientPeriodRow>[] = [
    {
      header: "",
      cell: (row) => (
        <span className="muted" aria-hidden>
          {openPeriod === row.period ? "▾" : "▸"}
        </span>
      ),
    },
    { header: "Period", cell: (row) => row.label },
    {
      header: "Opening",
      cell: (row) => (
        <Figure
          value={row.opening}
          onOpen={() => openBalance(row.start, `opening ${row.label}`, row.opening, true)}
        />
      ),
      align: "right",
    },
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
        <Figure
          value={row.profit_earned}
          onOpen={() =>
            setProfitDetail({
              title: `Profit earned — ${row.label}`,
              caption: `What this client's placements earned between ${formatDate(
                row.start,
              )} and ${formatDate(row.end)}, by asset class and by placement — gross profit less tax, custody fee and SIBK's own share comes to the ${formatNumber(
                row.profit_earned,
              )} left for the client.`,
              from: row.start,
              to: row.end,
              assetClasses: row.asset_classes,
              assets: row.assets,
            })
          }
        />
      ),
      align: "right",
    },
    {
      header: "Fees",
      cell: (row) => <Figure value={row.fees} onOpen={() => openMovement(row, "FEE", "Fees", row.fees)} />,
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
      cell: (row) => (
        <Figure
          value={row.closing}
          onOpen={() => openBalance(row.end, `closing ${row.label}`, row.closing, false)}
        />
      ),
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
          return (
            <>
              <Grid cols={4}>
                <KpiCard
                  label="Opening balance"
                  value={
                    <Figure
                      value={statement.opening}
                      format={formatKsh}
                      onOpen={() =>
                        openBalance(statement.from, "opening the range", statement.opening, true)
                      }
                    />
                  }
                />
                <KpiCard
                  label="Profit earned"
                  value={
                    <Figure
                      value={statement.profit_earned}
                      format={formatKsh}
                      onOpen={() =>
                        setProfitDetail({
                          title: "Profit earned — whole range",
                          caption: `What this client's placements earned over the whole range, by asset class and by placement — gross profit less tax, custody fee and SIBK's own share comes to the ${formatNumber(
                            statement.profit_earned,
                          )} left for the client.`,
                          from: statement.from,
                          to: statement.to,
                          assetClasses: statement.asset_classes,
                          assets: statement.assets,
                        })
                      }
                    />
                  }
                  tone="positive"
                  hint={`Across ${statement.asset_classes.length} asset class(es)`}
                />
                <KpiCard
                  label="Withdrawals"
                  value={formatKsh(-statement.withdrawals)}
                  tone="negative"
                />
                <KpiCard
                  label="Closing balance"
                  value={
                    <Figure
                      value={statement.closing}
                      format={formatKsh}
                      onOpen={() =>
                        openBalance(statement.to, "closing the range", statement.closing, false)
                      }
                    />
                  }
                />
              </Grid>

              <div className="mt-3.5">
                <DataTable
                  columns={columns}
                  rows={statement.rows}
                  rowKey={(row) => row.period}
                  selectedKey={openPeriod}
                  expandedKey={openPeriod}
                  onRowClick={(row) =>
                    setOpenPeriod(row.period === openPeriod ? null : row.period)
                  }
                  empty="Nothing posted in this range."
                  renderExpanded={(row) => (
                    <PeriodDetail
                      title={`What earned the ${formatNumber(row.profit_earned)} in ${row.label}`}
                      empty="Nothing was earned in this period."
                      hasContent={row.asset_classes.length > 0}
                    >
                      <ProfitWaterfall assets={row.assets} perspective="client" />
                      {/*
                        The balance runs from what the period opened on, so
                        every line shows where the client stood once that
                        asset class's profit had been taken in.
                      */}
                      <p className="label mt-4 mb-2">By asset class</p>
                      <AssetClassTable
                        classes={row.asset_classes}
                        opening={row.opening}
                        empty="No asset class earned anything in this period."
                      />
                      <p className="label mt-4 mb-2">The placements behind it</p>
                      <AssetProfitTable
                        assets={row.assets}
                        showClient={wholeBook}
                        opening={row.opening}
                        onOpen={(asset, figure) =>
                          openAsset(asset, figure, row.start, row.end, row.label)
                        }
                        empty="No placement earned anything in this period."
                      />
                    </PeriodDetail>
                  )}
                />
              </div>

              <Card className="mt-3.5" title="Profit by asset class — whole range">
                <p className="muted mt-0">
                  How the {formatNumber(statement.profit_earned)} earned over the whole range was
                  arrived at, then what each asset class in it contributed. Expand a period above
                  to see it month by month.
                </p>
                <ProfitWaterfall assets={statement.assets} perspective="client" />
                <p className="label mt-4 mb-2">By asset class</p>
                <AssetClassTable
                  classes={statement.asset_classes}
                  empty="No asset class earned anything in this range."
                />
              </Card>
            </>
          );
        }}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
      <BalanceBreakdownModal
        request={balanceBreakdown.request}
        onClose={balanceBreakdown.close}
        onOpenAsset={(asset, figure, asOf) => openAsset(asset, figure, "", asOf, "")}
      />
      <Modal
        open={profitDetail !== null}
        onClose={() => setProfitDetail(null)}
        size="full"
        title={profitDetail?.title ?? "Profit earned"}
        footer={
          <button type="button" className="btn-secondary" onClick={() => setProfitDetail(null)}>
            Close
          </button>
        }
      >
        {profitDetail ? (
          <>
            <p className="muted mt-0">{profitDetail.caption}</p>
            <ProfitDetail
              assetClasses={profitDetail.assetClasses}
              assets={profitDetail.assets}
              showClient={wholeBook}
              onOpenAsset={(asset, figure) =>
                openAsset(asset, figure, profitDetail.from, profitDetail.to, "")
              }
            />
          </>
        ) : null}
      </Modal>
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
export function ClientStatementsPanel({
  portfolios,
  accounts,
}: {
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
}) {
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
        <StatementsPanel portfolios={portfolios} accounts={accounts} />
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
      // The firm's share is what is left of the gross once tax, custody
      // fees and the client's own share have come off it — so the credit
      // legs below are the figure, and this is where it came from.
      breakdown: <ProfitWaterfall assets={row.assets} perspective="firm" />,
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

  /**
   * The firm's balance on its fee-payable account as at a date. An opening
   * balance reads up to the day before the period starts — the same figure
   * the period before it closed on.
   */
  const openBalance = (boundary: string, label: string, value: number, isOpening: boolean) => {
    const upTo = isOpening ? dayBefore(boundary) : boundary;
    drilldown.open({
      title: `Balance ${label}`,
      caption: `Everything posted on ${account} up to ${formatDate(
        upTo,
      )}, which is the ${formatNumber(value)} still owed to the firm${
        isOpening ? " as the period opens — what the period before it closed on." : "."
      }`,
      params: { account, to: upTo },
    });
  };

  const openClient = (client: FirmClientProfit, from: string, to: string, label: string) =>
    drilldown.open({
      title: `${client.client_name} — ${label}`,
      caption: `What this client's holdings earned SIBK between ${formatDate(from)} and ${formatDate(
        to,
      )}, coming to ${formatNumber(client.earned)}.`,
      params: { account, side: "CREDIT", client_id: client.client_id, from, to },
    });

  /** One placement's arithmetic from the firm's side, and the legs behind it. */
  const openAsset = (
    asset: AssetProfitLine,
    figure: ProfitFigure,
    from: string,
    to: string,
    label: string,
  ) =>
    drilldown.open({
      title: `${PROFIT_FIGURE_LABELS[figure]} on ${
        asset.order_number || asset.counterparty
      } — ${label}`,
      caption: `What this placement earned between ${formatDate(from)} and ${formatDate(
        to,
      )}, and how it divided.`,
      breakdown: <ProfitWaterfall assets={[asset]} perspective="firm" />,
      params: { order_id: asset.order_id, from, to },
    });

  const periodColumns: Column<FirmPeriodRow>[] = [
    {
      header: "",
      cell: (row) => (
        <span className="muted" aria-hidden>
          {openPeriod === row.period ? "▾" : "▸"}
        </span>
      ),
    },
    { header: "Period", cell: (row) => row.label },
    {
      header: "Opening",
      cell: (row) => (
        <Figure
          value={row.opening}
          onOpen={() => openBalance(row.start, `opening ${row.label}`, row.opening, true)}
        />
      ),
      align: "right",
    },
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
      cell: (row) => (
        <Figure
          value={row.closing}
          onOpen={() => openBalance(row.end, `closing ${row.label}`, row.closing, false)}
        />
      ),
      align: "right",
    },
    { header: "Clients", cell: (row) => row.clients.length || "—", align: "right" },
  ];

  /**
   * Pass an `opening` to carry a running balance down the clients, which is
   * what the firm's position stood at as each client's profit came in. The
   * whole-range table has no single period to open from, so it leaves the
   * column off.
   */
  const clientColumns = (from: string, to: string, label: string, opening?: number) =>
    [
      { header: "Client", cell: (row: FirmClientProfit) => row.client_name || "—" },
      {
        header: "Profit to SIBK",
        cell: (row: FirmClientProfit) => (
          <Figure value={row.earned} onOpen={() => openClient(row, from, to, label)} />
        ),
        align: "right" as const,
      },
      {
        header: "Transferred out",
        cell: (row: FirmClientProfit) => formatNumber(row.settled),
        align: "right" as const,
      },
      ...(opening === undefined
        ? []
        : [
            {
              header: "Balance",
              cell: (row: FirmClientProfit & { balance: number }) => formatNumber(row.balance),
              align: "right" as const,
            },
          ]),
    ] as Column<FirmClientProfit & { balance: number }>[];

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
                  expandedKey={openPeriod}
                  onRowClick={(row) =>
                    setOpenPeriod(row.period === openPeriod ? null : row.period)
                  }
                  empty="The firm earned nothing in this range."
                  renderExpanded={(row) => (
                    <PeriodDetail
                      title={`What earned SIBK the ${formatNumber(row.earned)} in ${row.label}`}
                      empty="The firm earned nothing in this period."
                      hasContent={row.clients.length > 0 || row.asset_classes.length > 0}
                    >
                      {/* What the firm's own share is left of, before the
                          lines that make it up are set out below. */}
                      <ProfitWaterfall assets={row.assets} perspective="firm" />
                      <p className="label mt-4 mb-2">By client</p>
                      {/*
                        On the firm's own statement the balance runs on what
                        the firm earned, not on the client's share — it is
                        SIBK's position these lines build up to.
                      */}
                      <DataTable
                        columns={clientColumns(row.start, row.end, row.label, row.opening)}
                        rows={withRunning(row.clients, row.opening, (client) => client.earned)}
                        rowKey={(client, index) => `${client.client_id}-${index}`}
                        empty="No client earned the firm anything in this period."
                      />
                      <p className="label mt-4 mb-2">By asset class</p>
                      <AssetClassTable
                        classes={row.asset_classes}
                        opening={row.opening}
                        balanceOn={(entry) => entry.firm_share}
                        empty="No asset class earned the firm anything in this period."
                      />
                      <p className="label mt-4 mb-2">The placements behind it</p>
                      <AssetProfitTable
                        assets={row.assets}
                        showClient
                        opening={row.opening}
                        balanceOn={(asset) => asset.firm_share}
                        onOpen={(asset, figure) =>
                          openAsset(asset, figure, row.start, row.end, row.label)
                        }
                        empty="No placement earned the firm anything in this period."
                      />
                    </PeriodDetail>
                  )}
                />
              </div>

              <Card className="mt-3.5" title="Profit by client — whole range">
                <p className="muted mt-0">
                  What each client&apos;s holdings earned the firm over the whole range. Expand a
                  period above to see it month by month.
                </p>
                <DataTable
                  columns={clientColumns(statement.from, statement.to, "whole range")}
                  rows={withRunning(statement.clients, statement.opening, (row) => row.earned)}
                  rowKey={(row, index) => `${row.client_id}-${index}`}
                  empty="No client earned the firm anything in this range."
                />
              </Card>

              <Card className="mt-3.5" title="Profit by asset class — whole range">
                <p className="muted mt-0">
                  Which asset classes earned the firm its profit-share, and what the same
                  placements left for their clients.
                </p>
                <AssetClassTable
                  classes={statement.asset_classes}
                  empty="No asset class earned the firm anything in this range."
                />
              </Card>

              <Card className="mt-3.5" title="Profit by placement — whole range">
                <p className="muted mt-0">
                  How the firm&apos;s profit-share over the whole range was arrived at, then every
                  placement behind it, largest first. The client share beside each one is what the
                  same placement left for its owner.
                </p>
                <ProfitWaterfall assets={statement.assets} perspective="firm" />
                <p className="label mt-4 mb-2">By placement</p>
                <AssetProfitTable
                  assets={statement.assets}
                  showClient
                  onOpen={(asset, figure) =>
                    openAsset(asset, figure, statement.from, statement.to, "whole range")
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
      {/* A total sits against its figures on the right, not out at the margin. */}
      <td className="whitespace-nowrap text-right">{label}</td>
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
