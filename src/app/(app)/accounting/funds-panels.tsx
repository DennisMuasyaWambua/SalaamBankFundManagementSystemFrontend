"use client";

import { useCallback, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/toolbar";
import {
  getClientStatement,
  getFundsLedger,
  listTransactions,
  postTransaction,
  reverseTransaction,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type { FundsLedger, FundsLedgerRow, StatementLine, TransactionSummary } from "@/lib/types";
import { ExportBar, Formula, Panel } from "./panel-shell";
import { usePanelData } from "./use-panel-data";

/** A ledger column shows a blank rather than a zero for movements it did not carry. */
function amount(value: number): string {
  return value === 0 ? "—" : formatNumber(value);
}

const TXN_TYPES = [
  "All Types",
  "RECEIPT",
  "INVESTMENT",
  "PROFIT",
  "PROFIT_RECEIVED",
  "FEE",
  "WITHDRAWAL",
  "TRANSFER",
  "JOURNAL",
];
const TXN_STATUSES = ["All Status", "PENDING", "POSTED", "REVERSED"];

function selected(value: string): string | undefined {
  return value.startsWith("All ") ? undefined : value;
}

export interface PortfolioOption {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
}

/* ---- Client funds ledger ---- */

export function FundsLedgerPanel({ portfolios }: { portfolios: PortfolioOption[] }) {
  const [portfolio, setPortfolio] = useState("All Portfolios");
  const [type, setType] = useState("All Types");

  const portfolioId = portfolios.find((option) => option.name === portfolio)?.id;
  const load = useCallback(
    () => getFundsLedger({ portfolio_id: portfolioId, type: selected(type) }),
    [portfolioId, type],
  );
  const state = usePanelData<FundsLedger>(load);

  const columns: Column<FundsLedgerRow>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Client", cell: (row) => row.client_name || "—" },
    { header: "Portfolio", cell: (row) => row.portfolio_name || "—" },
    { header: "Type", cell: (row) => <StatusPill status={row.txn_type} /> },
    { header: "Reference", cell: (row) => row.reference },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Receipts", cell: (row) => amount(row.receipts), align: "right" },
    { header: "Investments", cell: (row) => amount(row.investments), align: "right" },
    { header: "Profit", cell: (row) => amount(row.profit), align: "right" },
    { header: "Fees", cell: (row) => amount(row.fees), align: "right" },
    { header: "Withdrawals", cell: (row) => amount(row.withdrawals), align: "right" },
    { header: "Transfers", cell: (row) => amount(row.transfers), align: "right" },
    { header: "Closing", cell: (row) => formatNumber(row.closing), align: "right" },
  ];

  return (
    <>
      <Panel
        title="Client Funds Ledger"
        description="Every posted movement of client money, with the running balance of its portfolio."
        state={state}
        actions={<ExportBar reportKind="client-funds" />}
        toolbar={
          <Toolbar>
            <FilterSelect
              label="Portfolio"
              options={["All Portfolios", ...portfolios.map((option) => option.name)]}
              value={portfolio}
              onChange={setPortfolio}
            />
            <FilterSelect label="Transaction type" options={TXN_TYPES} value={type} onChange={setType} />
          </Toolbar>
        }
      >
        {(ledger) => (
          <>
            <DataTable
              columns={columns}
              rows={ledger.rows}
              rowKey={(row, index) => `${row.transaction_id}-${row.portfolio_id}-${index}`}
              empty="No posted movements yet. Capture a transaction and have a checker post it."
            />
            <Grid cols={6} className="mt-3.5">
              <KpiCard label="Receipts" value={formatKsh(ledger.totals.receipts)} tone="positive" />
              <KpiCard label="Investments" value={formatKsh(ledger.totals.investments)} />
              <KpiCard label="Profit" value={formatKsh(ledger.totals.profit)} tone="positive" />
              <KpiCard label="Fees" value={formatKsh(ledger.totals.fees)} />
              <KpiCard label="Withdrawals" value={formatKsh(ledger.totals.withdrawals)} tone="negative" />
              <KpiCard label="Closing funds" value={formatKsh(ledger.totals.closing)} />
            </Grid>
          </>
        )}
      </Panel>

      <div className="card mt-3.5">
        <h3 className="card-title">Client funds control formula</h3>
        <Formula>
          Opening funds + receipts − investments + profit − fees − withdrawals ± transfers = closing
          funds
        </Formula>
        <p className="muted mt-3 mb-0">
          Calculated per portfolio from posted transactions only. A captured movement waiting on a
          checker is deliberately absent from this ledger — it has not reached the books yet.
        </p>
      </div>
    </>
  );
}

/* ---- Transaction ledger ---- */

export function TransactionLedgerPanel({
  portfolios,
  onChanged,
}: {
  portfolios: PortfolioOption[];
  onChanged: () => void;
}) {
  const { can, user } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);

  const [search, setSearch] = useState("");
  const [type, setType] = useState("All Types");
  const [status, setStatus] = useState("All Status");
  const [portfolio, setPortfolio] = useState("All Portfolios");
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const portfolioId = portfolios.find((option) => option.name === portfolio)?.id;
  const load = useCallback(
    () =>
      listTransactions({
        type: selected(type),
        status: selected(status),
        portfolio_id: portfolioId,
      }),
    [type, status, portfolioId],
  );
  const state = usePanelData<TransactionSummary[]>(load);

  async function run(action: () => Promise<unknown>, id: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await action();
      state.reload();
      onChanged();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : "The action did not complete");
    } finally {
      setBusyId(null);
    }
  }

  const term = search.trim().toLowerCase();
  const rows = (state.data ?? []).filter((row) =>
    term
      ? [row.id, row.reference, row.client_name, row.portfolio_name, row.narration, row.txn_type]
          .join(" ")
          .toLowerCase()
          .includes(term)
      : true,
  );

  const columns: Column<TransactionSummary>[] = [
    { header: "Reference", cell: (row) => row.reference },
    { header: "Date", cell: (row) => formatDate(row.txn_date) },
    { header: "Client", cell: (row) => row.client_name || "—" },
    { header: "Portfolio", cell: (row) => row.portfolio_name || "House" },
    { header: "Type", cell: (row) => <StatusPill status={row.txn_type} /> },
    { header: "Narration", cell: (row) => row.narration || "—" },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Amount", cell: (row) => formatNumber(row.amount), align: "right" },
    {
      header: "GL",
      cell: (row) => (
        <span title="Debit / credit account">
          {row.debit_account} / {row.credit_account}
        </span>
      ),
    },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Maker / Checker",
      cell: (row) => `${row.maker_name || "—"} / ${row.checker_name || "—"}`,
    },
    { header: "Action", cell: (row) => <RowActions row={row} /> },
  ];

  function RowActions({ row }: { row: TransactionSummary }) {
    const busy = busyId === row.id;

    if (row.status === "PENDING") {
      // The service refuses a maker posting their own capture; saying so on the
      // button is clearer than letting the click fail.
      const ownCapture = row.maker_id === user.id;
      const blocked = !canPost || ownCapture;
      return (
        <button
          type="button"
          className="btn-secondary text-[10px] px-2 py-1"
          disabled={blocked || busy}
          title={
            !canPost
              ? `Requires the ${PERMISSIONS.accountingPost} permission`
              : ownCapture
                ? "You captured this transaction, so you cannot post it"
                : undefined
          }
          onClick={() => run(() => postTransaction(row.id), row.id)}
        >
          {busy ? "Posting…" : "Post"}
        </button>
      );
    }

    if (row.status === "POSTED" && !row.reversal_of_id) {
      return (
        <button
          type="button"
          className="btn-secondary text-[10px] px-2 py-1"
          disabled={!canPost || busy}
          title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
          onClick={() => run(() => reverseTransaction(row.id), row.id)}
        >
          {busy ? "Reversing…" : "Reverse"}
        </button>
      );
    }

    return <span className="muted">—</span>;
  }

  return (
    <Panel
      title="Central Transaction Ledger"
      description="One capture per movement. Posting writes the journal entries; a reversal adds a linked contra entry rather than editing history."
      state={state}
      actions={
        <ExportBar
          onCsv={() =>
            downloadCsv(
              "transaction-ledger.csv",
              ["Reference", "Date", "Client", "Portfolio", "Type", "Narration", "Currency", "Amount", "Debit", "Credit", "Status", "Maker", "Checker"],
              rows.map((row) => [
                row.reference,
                row.txn_date,
                row.client_name,
                row.portfolio_name,
                row.txn_type,
                row.narration ?? "",
                row.currency,
                row.amount,
                row.debit_account,
                row.credit_account,
                row.status,
                row.maker_name,
                row.checker_name,
              ]),
            )
          }
        />
      }
      toolbar={
        <>
          <Toolbar>
            <SearchInput
              placeholder="Search reference, client, narration"
              value={search}
              onChange={setSearch}
            />
            <FilterSelect label="Type" options={TXN_TYPES} value={type} onChange={setType} />
            <FilterSelect label="Status" options={TXN_STATUSES} value={status} onChange={setStatus} />
            <FilterSelect
              label="Portfolio"
              options={["All Portfolios", ...portfolios.map((option) => option.name)]}
              value={portfolio}
              onChange={setPortfolio}
            />
          </Toolbar>
          {actionError ? (
            <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
              {actionError}
            </p>
          ) : null}
        </>
      }
    >
      {() => (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          empty="No transactions match these filters."
        />
      )}
    </Panel>
  );
}

/* ---- Client statements ---- */

export function StatementsPanel({ portfolios }: { portfolios: PortfolioOption[] }) {
  const clients = dedupeClients(portfolios);
  const [clientId, setClientId] = useState(clients[0]?.clientId ?? "");
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(
    () =>
      clientId ? getClientStatement({ client_id: clientId, from, to }) : Promise.resolve(null),
    [clientId, from, to],
  );
  const state = usePanelData(load);

  const columns: Column<StatementLine>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Transaction", cell: (row) => row.transaction },
    { header: "Reference", cell: (row) => row.reference },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Debit", cell: (row) => amount(row.debit), align: "right" },
    { header: "Credit", cell: (row) => amount(row.credit), align: "right" },
    { header: "Balance", cell: (row) => formatNumber(row.balance), align: "right" },
  ];

  if (clients.length === 0) {
    return (
      <Card title="Client Statements">
        <p className="muted text-center py-10 m-0">
          A statement needs a client with a portfolio. Create one under Funds / Portfolios first.
        </p>
      </Card>
    );
  }

  return (
    <Panel
      title="Client Statements"
      description="The control formula stated for one client over a period, with the movements behind it."
      state={state}
      actions={
        <ExportBar
          onCsv={() => {
            if (!state.data) return;
            downloadCsv(
              `statement-${state.data.client_name.replace(/\s+/g, "-").toLowerCase()}.csv`,
              ["Date", "Transaction", "Reference", "Currency", "Debit", "Credit", "Balance"],
              state.data.lines.map((line) => [
                line.date,
                line.transaction,
                line.reference,
                line.currency,
                line.debit,
                line.credit,
                line.balance,
              ]),
            );
          }}
        />
      }
      toolbar={
        <Toolbar>
          <select
            className="select w-auto"
            aria-label="Client"
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
          >
            {clients.map((client) => (
              <option key={client.clientId} value={client.clientId}>
                {client.clientName}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="input w-auto"
            aria-label="From"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
          <input
            type="date"
            className="input w-auto"
            aria-label="To"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Toolbar>
      }
    >
      {(statement) =>
        statement ? (
          <>
            <Grid cols={4}>
              <KpiCard label="Opening funds" value={formatKsh(statement.opening)} />
              <KpiCard label="Receipts" value={formatKsh(statement.receipts)} tone="positive" />
              <KpiCard label="Investments" value={formatKsh(-statement.investments)} />
              <KpiCard label="Profit" value={formatKsh(statement.profit)} tone="positive" />
              <KpiCard label="Fees" value={formatKsh(-statement.fees)} />
              <KpiCard label="Withdrawals" value={formatKsh(-statement.withdrawals)} tone="negative" />
              <KpiCard label="Transfers" value={formatKsh(statement.transfers)} />
              <KpiCard label="Closing funds" value={formatKsh(statement.closing)} />
            </Grid>

            <div className="mt-3.5">
              <Formula>
                {formatNumber(statement.opening)} + {formatNumber(statement.receipts)} −{" "}
                {formatNumber(statement.investments)} + {formatNumber(statement.profit)} −{" "}
                {formatNumber(statement.fees)} − {formatNumber(statement.withdrawals)} ±{" "}
                {formatNumber(statement.transfers)} = <b>{formatNumber(statement.closing)}</b>{" "}
                {statement.currency}
              </Formula>
            </div>

            <div className="mt-3.5">
              <DataTable
                columns={columns}
                rows={statement.lines}
                rowKey={(row, index) => `${row.reference}-${index}`}
                empty="No movements in this period."
              />
            </div>
          </>
        ) : null
      }
    </Panel>
  );
}

/** The statement picker lists clients, which are reachable through portfolios. */
export function dedupeClients(portfolios: PortfolioOption[]): PortfolioOption[] {
  const seen = new Map<string, PortfolioOption>();
  for (const portfolio of portfolios) {
    if (portfolio.clientId && !seen.has(portfolio.clientId)) seen.set(portfolio.clientId, portfolio);
  }
  return [...seen.values()];
}
