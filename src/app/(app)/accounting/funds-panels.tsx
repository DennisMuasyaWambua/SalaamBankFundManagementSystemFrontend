"use client";

import { useCallback, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/toolbar";
import {
  deleteTransaction,
  getClientStatement,
  getFundsLedger,
  listTransactions,
  postTransaction,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useMakerChecker } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  FundsLedger,
  FundsLedgerRow,
  LedgerAccount,
  StatementLine,
  TransactionSummary,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import { JournalDetailModal } from "./journal-detail";
import { ExportBar, Formula, Panel } from "./panel-shell";
import { PortfolioOption } from "./portfolio-option";
import { TransactionModal } from "./transaction-modal";
import { usePanelData } from "./use-panel-data";

export type { PortfolioOption };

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
const TXN_STATUSES = ["All Status", "DRAFT", "PENDING", "POSTED", "REVERSED", "REJECTED"];

function selected(value: string): string | undefined {
  return value.startsWith("All ") ? undefined : value;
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
  const drilldown = useDrilldown();

  // One row is a single posted movement, so each of its columns opens that
  // movement's own day on its own portfolio — what else landed beside it.
  const openRow = (row: FundsLedgerRow, label: string, value: number) =>
    drilldown.open({
      title: `${label} — ${row.reference}`,
      caption: `Posted on ${formatDate(row.date)} against ${
        row.portfolio_name || "this portfolio"
      }, coming to ${formatNumber(value)}.`,
      params: {
        portfolio_id: row.portfolio_id,
        type: row.txn_type,
        from: row.date,
        to: row.date,
      },
    });

  const movement = (label: string, pick: (row: FundsLedgerRow) => number): Column<FundsLedgerRow> => ({
    header: label,
    cell: (row) => <Figure value={pick(row)} onOpen={() => openRow(row, label, pick(row))} />,
    align: "right",
  });

  const columns: Column<FundsLedgerRow>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Client", cell: (row) => row.client_name || "—" },
    { header: "Portfolio", cell: (row) => row.portfolio_name || "—" },
    { header: "Type", cell: (row) => <StatusPill status={row.txn_type} /> },
    { header: "Reference", cell: (row) => row.reference },
    { header: "CCY", cell: (row) => row.currency },
    movement("Receipts", (row) => row.receipts),
    movement("Investments", (row) => row.investments),
    movement("Profit", (row) => row.profit),
    movement("Fees", (row) => row.fees),
    movement("Withdrawals", (row) => row.withdrawals),
    movement("Transfers", (row) => row.transfers),
    {
      // The running balance of the portfolio, not a movement — so it opens
      // everything posted on that portfolio up to and including this day.
      header: "Closing",
      cell: (row) => (
        <Figure
          value={row.closing}
          onOpen={() =>
            drilldown.open({
              title: `Balance — ${row.portfolio_name || "portfolio"}`,
              caption: `Everything posted on this portfolio up to ${formatDate(
                row.date,
              )}, which is the ${formatNumber(row.closing)} it stood at.`,
              params: { portfolio_id: row.portfolio_id, to: row.date },
            })
          }
        />
      ),
      align: "right",
    },
  ];

  const totalChip = (label: string, value: number, type?: string) => (
    <KpiCard
      label={label}
      value={
        <Figure
          value={value}
          format={formatKsh}
          onOpen={
            type
              ? () =>
                  drilldown.open({
                    title: label,
                    caption: `Every ${label.toLowerCase()} posting behind this total.`,
                    params: { portfolio_id: portfolioId, type },
                  })
              : undefined
          }
        />
      }
      tone={label === "Withdrawals" ? "negative" : label === "Receipts" || label === "Profit" ? "positive" : undefined}
    />
  );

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
              {totalChip("Receipts", ledger.totals.receipts, "RECEIPT")}
              {totalChip("Investments", ledger.totals.investments, "INVESTMENT")}
              {totalChip("Profit", ledger.totals.profit, "PROFIT")}
              {totalChip("Fees", ledger.totals.fees, "FEE")}
              {totalChip("Withdrawals", ledger.totals.withdrawals, "WITHDRAWAL")}
              {totalChip("Closing funds", ledger.totals.closing)}
            </Grid>
          </>
        )}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />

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
  accounts,
  onChanged,
}: {
  portfolios: PortfolioOption[];
  /** Needed by the edit form, which lets a journal name both its accounts. */
  accounts: LedgerAccount[];
  onChanged: () => void;
}) {
  const { can, user } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);
  const canWrite = can(PERMISSIONS.accountingWrite);
  const makerChecker = useMakerChecker();
  const [viewing, setViewing] = useState<{ id: string; mode: "view" | "reject" | "reverse" } | null>(
    null,
  );

  const [search, setSearch] = useState("");
  const [type, setType] = useState("All Types");
  const [status, setStatus] = useState("All Status");
  const [portfolio, setPortfolio] = useState("All Portfolios");
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<TransactionSummary | null>(null);
  const [deleting, setDeleting] = useState<TransactionSummary | null>(null);
  const drilldown = useDrilldown();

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
    {
      header: "Amount",
      cell: (row) => (
        <Figure
          value={row.amount}
          onOpen={
            // Only a posted movement has reached the journal; a pending
            // capture has nothing behind it to show yet.
            row.status === "POSTED"
              ? () =>
                  drilldown.open({
                    title: `${row.reference} — ${row.txn_type}`,
                    caption: `What this movement posted on ${formatDate(row.txn_date)}.`,
                    params: { from: row.txn_date, to: row.txn_date, type: row.txn_type },
                  })
              : undefined
          }
        />
      ),
      align: "right",
    },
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
    // A capture is the maker's own to correct until it posts; approving it
    // is someone else's while maker-checker is on. The service enforces both
    // whatever this screen offers.
    const own = row.maker_id === user.id;
    const small = "btn-secondary text-[10px] px-2 py-1";
    const open = row.status === "PENDING" || row.status === "DRAFT";
    return (
      <div className="flex gap-1 justify-end flex-wrap">
        <button type="button" className={small} onClick={() => setViewing({ id: row.id, mode: "view" })}>
          View
        </button>
        {open && own && (row.lines?.length ?? 2) <= 2 ? (
          <>
            <button
              type="button"
              className={small}
              disabled={busy}
              title="Correct this capture before it posts"
              onClick={() => setEditing(row)}
            >
              Edit
            </button>
            <button
              type="button"
              className={small}
              disabled={busy}
              title="Discard this capture — it has not reached the ledger"
              onClick={() => setDeleting(row)}
            >
              Delete
            </button>
          </>
        ) : null}
        {row.status === "PENDING" ? (
          <button
            type="button"
            className={small}
            disabled={!canPost || (makerChecker && own) || busy}
            title={
              !canPost
                ? `Requires the ${PERMISSIONS.accountingPost} permission`
                : makerChecker && own
                  ? "You captured this transaction, so a different person must approve it"
                  : undefined
            }
            onClick={() => run(() => postTransaction(row.id), row.id)}
          >
            {busy ? "Posting…" : "Approve & post"}
          </button>
        ) : null}
        {open && (own || canPost) ? (
          <button type="button" className={small} onClick={() => setViewing({ id: row.id, mode: "reject" })}>
            {own && !canPost ? "Withdraw" : "Reject"}
          </button>
        ) : null}
        {row.status === "POSTED" && !row.reversal_of_id && (canWrite || canPost) ? (
          <button type="button" className={small} onClick={() => setViewing({ id: row.id, mode: "reverse" })}>
            Reverse
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <Panel
        title="Central Transaction Ledger"
        description="One journal per movement. A pending capture is the maker's own to correct and a checker's to approve or reject; posting writes its lines to the ledger, after which a reversal — itself approved — backs it out rather than editing history."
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

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />

      <JournalDetailModal
        key={viewing ? `${viewing.id}-${viewing.mode}` : "no-journal"}
        journalId={viewing?.id ?? null}
        initialMode={viewing?.mode}
        onClose={() => setViewing(null)}
        onChanged={() => {
          state.reload();
          onChanged();
        }}
      />

      {/* Keyed on the row so opening a different capture reseeds the form. */}
      <TransactionModal
        key={editing?.id ?? "none"}
        open={editing !== null}
        editing={editing}
        portfolios={portfolios}
        accounts={accounts}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          state.reload();
          onChanged();
        }}
      />

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete ${deleting.reference}?` : "Delete capture"}
        description="Nothing has been posted against this capture, so discarding it leaves no trace in the ledger. The audit trail keeps a record that it was raised and discarded."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busyId !== null}
              onClick={() => {
                const target = deleting;
                if (!target) return;
                setDeleting(null);
                void run(() => deleteTransaction(target.id), target.id);
              }}
            >
              Delete capture
            </button>
          </>
        }
      >
        {deleting ? (
          <p className="m-0">
            {deleting.txn_type} · {deleting.currency} {formatNumber(deleting.amount)} · Dr{" "}
            {deleting.debit_account} / Cr {deleting.credit_account}
            {deleting.narration ? ` — ${deleting.narration}` : ""}
          </p>
        ) : null}
      </Modal>
    </>
  );
}

/* ---- Client statements ---- */

export function StatementsPanel({
  portfolios,
  accounts,
}: {
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
}) {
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
  const drilldown = useDrilldown();

  // The client's own Client Trust Funds account (the 2100 group — one per
  // client, provisioned on its first movement). Opening/closing are point-
  // in-time balances on this one account, not a sum of the movement rows
  // below, so they open differently from those rows.
  const clientFundsCode = accounts.find(
    (account) => account.client_id === clientId && account.parent_code === "2100",
  )?.code;

  const openBalance = (label: string, value: number, asAt: string) => {
    if (!clientFundsCode) return;
    drilldown.open({
      title: `${label} — ${clients.find((client) => client.clientId === clientId)?.clientName ?? ""}`,
      caption: `Every posting on this client's own Client Trust Funds account up to ${formatDate(
        asAt,
      )}, netting to ${formatNumber(value)}.`,
      params: { account: clientFundsCode, to: asAt },
    });
  };

  // "Opening" is the balance of everything strictly before `from` — so its
  // own drilldown has to stop the day before, not on `from` itself, or it
  // would include that day's postings and no longer net to the figure shown.
  const dayBefore = (date: string) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - 1);
    return day.toISOString().slice(0, 10);
  };

  const openLine = (row: StatementLine, label: string, value: number) =>
    drilldown.open({
      title: `${label} — ${row.reference}`,
      caption: `${row.transaction} posted on ${formatDate(row.date)}, coming to ${formatNumber(
        value,
      )}.`,
      params: { client_id: clientId, from: row.date, to: row.date },
    });

  const columns: Column<StatementLine>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Transaction", cell: (row) => row.transaction },
    { header: "Reference", cell: (row) => row.reference },
    { header: "CCY", cell: (row) => row.currency },
    {
      header: "Debit",
      cell: (row) => <Figure value={row.debit} onOpen={() => openLine(row, "Debit", row.debit)} />,
      align: "right",
    },
    {
      header: "Credit",
      cell: (row) => (
        <Figure value={row.credit} onOpen={() => openLine(row, "Credit", row.credit)} />
      ),
      align: "right",
    },
    {
      // The running balance, so it opens everything up to that day rather
      // than the single movement on it.
      header: "Balance",
      cell: (row) => (
        <Figure
          value={row.balance}
          onOpen={() =>
            drilldown.open({
              title: "Balance",
              caption: `Everything posted on this client's funds up to ${formatDate(
                row.date,
              )}, which is the ${formatNumber(row.balance)} it stood at.`,
              params: { client_id: clientId, to: row.date },
            })
          }
        />
      ),
      align: "right",
    },
  ];

  const statementTotal = (
    label: string,
    value: number,
    type?: string,
    tone?: "positive" | "negative",
    onOpen?: () => void,
  ) => (
    <KpiCard
      key={label}
      label={label}
      tone={tone}
      value={
        <Figure
          value={value}
          format={formatKsh}
          onOpen={
            onOpen ??
            (type
              ? () =>
                  drilldown.open({
                    title: label,
                    caption: `Every ${label.toLowerCase()} posting on this client between ${formatDate(
                      from,
                    )} and ${formatDate(to)}.`,
                    params: { client_id: clientId, type, from, to },
                  })
              : undefined)
          }
        />
      }
    />
  );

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
              {statementTotal(
                "Opening funds",
                statement.opening,
                undefined,
                undefined,
                clientFundsCode
                  ? () => openBalance("Opening funds", statement.opening, dayBefore(statement.from))
                  : undefined,
              )}
              {statementTotal("Receipts", statement.receipts, "RECEIPT", "positive")}
              {statementTotal("Investments", -statement.investments, "INVESTMENT")}
              {statementTotal("Profit", statement.profit, "PROFIT", "positive")}
              {statementTotal("Fees", -statement.fees, "FEE")}
              {statementTotal("Withdrawals", -statement.withdrawals, "WITHDRAWAL", "negative")}
              {statementTotal("Transfers", statement.transfers, "TRANSFER")}
              {statementTotal(
                "Closing funds",
                statement.closing,
                undefined,
                undefined,
                clientFundsCode
                  ? () => openBalance("Closing funds", statement.closing, statement.to)
                  : undefined,
              )}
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

            <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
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
