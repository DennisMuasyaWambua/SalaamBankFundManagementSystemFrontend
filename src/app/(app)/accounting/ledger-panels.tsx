"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Card, KpiCard, SplitGrid } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, Toolbar } from "@/components/ui/toolbar";
import {
  createLedgerAccount,
  deleteLedgerAccount,
  getBalanceSheet,
  getGeneralLedger,
  getProfitAndLoss,
  getTrialBalance,
  listLedgerAccounts,
  updateLedgerAccount,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatNumber } from "@/lib/format";
import type {
  BalanceSheet,
  GeneralLedgerRow,
  LedgerAccount,
  ProfitAndLoss,
  StatementRow,
  TrialBalance,
  TrialBalanceRow,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import { ExportBar, MetricLine, Panel } from "./panel-shell";
import { usePanelData } from "./use-panel-data";

const ACCOUNT_TYPES = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"];

const today = () => new Date().toISOString().slice(0, 10);
const startOfYear = () => `${new Date().getFullYear()}-01-01`;

/* ---- General ledger ---- */

export function GeneralLedgerPanel({
  accounts,
  onAddJournal,
}: {
  accounts: LedgerAccount[];
  onAddJournal: () => void;
}) {
  const { can } = useAuth();
  const [account, setAccount] = useState("All Accounts");
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());

  const code = account.startsWith("All ") ? undefined : account.split(" · ")[0];
  const load = useCallback(() => getGeneralLedger({ account: code, from, to }), [code, from, to]);
  const state = usePanelData<GeneralLedgerRow[]>(load);
  const drilldown = useDrilldown();

  // An entry is already the lowest level the ledger goes to, so its amount
  // opens the day it was posted on the account it hit — what else landed
  // alongside it, which is the question a single entry raises.
  const openEntry = (row: GeneralLedgerRow) =>
    drilldown.open({
      title: `${row.entry_no} · ${formatDate(row.entry_date)}`,
      caption: `Everything posted on ${row.debit_account} and ${row.credit_account} that day.`,
      params: { from: row.entry_date, to: row.entry_date },
    });

  const columns: Column<GeneralLedgerRow>[] = [
    { header: "Date", cell: (row) => formatDate(row.entry_date) },
    { header: "JE No.", cell: (row) => row.entry_no },
    { header: "Narrative", cell: (row) => row.narrative || "—" },
    {
      header: "Debit Account",
      cell: (row) => `${row.debit_account} · ${row.debit_name}`,
    },
    {
      header: "Credit Account",
      cell: (row) => `${row.credit_account} · ${row.credit_name}`,
    },
    {
      header: "Amount",
      cell: (row) => <Figure value={row.amount} onOpen={() => openEntry(row)} />,
      align: "right",
    },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  ];

  return (
    <>
      <Panel
        title="General Ledger"
        description="Posted double-entry journals, newest first. Both legs of an entry share its number."
        state={state}
        actions={
          <>
            <button
              type="button"
              className="btn-primary"
              onClick={onAddJournal}
              disabled={!can(PERMISSIONS.accountingWrite)}
              title={
                can(PERMISSIONS.accountingWrite)
                  ? undefined
                  : `Requires the ${PERMISSIONS.accountingWrite} permission`
              }
            >
              ＋ Add Journal Entry
            </button>
            <ExportBar reportKind="general-ledger" />
          </>
        }
        toolbar={
          <Toolbar>
            <FilterSelect
              label="Account"
              options={["All Accounts", ...accounts.map((item) => `${item.code} · ${item.name}`)]}
              value={account}
              onChange={setAccount}
            />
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
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.entry_no}
            empty="No journal entries in this period. Capture a transaction and post it."
          />
        )}
      </Panel>

      <p className="muted mt-3 mb-0">
        A maker&apos;s capture stays pending and affects the financial statements only once a checker
        posts it. Reversing a posted entry writes a linked contra journal — posted history is never
        overwritten.
      </p>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/* ---- Profit and loss ---- */

/**
 * One line of the vertical income statement: an account, or a total.
 *
 * Totals are left as plain text. Every other line opens the postings behind
 * it, netted over the same period the statement was read for — a total spans
 * accounts, and there is no single account to drill into.
 */
function StatementLineRow({
  label,
  value,
  onOpen,
  level = "line",
}: {
  label: ReactNode;
  value: number;
  onOpen?: () => void;
  level?: "line" | "total" | "net";
}) {
  const negative = level === "net" && value < 0;
  const emphasis =
    level === "line"
      ? ""
      : level === "total"
        ? "font-semibold border-t border-line"
        : "font-semibold border-t-2 border-[#24504a] text-[15px]";

  return (
    <tr className={emphasis}>
      {/* A total sits against its figures on the right, not out at the margin. */}
      <td className={level === "line" ? "pl-6" : "text-right"}>{label}</td>
      <td className={`text-right whitespace-nowrap ${negative ? "text-negative" : ""}`}>
        <Figure value={value} onOpen={onOpen} blankZero={level === "line"} />
      </td>
    </tr>
  );
}

function StatementSectionRow({ title }: { title: string }) {
  return (
    <tr>
      <td colSpan={2} className="label pt-4">
        {title}
      </td>
    </tr>
  );
}

/**
 * The sum behind a total that landed on exactly zero.
 *
 * A bare "0" reads as though the figure was never computed — a dash left
 * blank, a row nothing posted to. Restating the arithmetic that got there
 * says instead that it was worked out and genuinely came to nothing, which a
 * reader has no way to tell apart from "not computed" otherwise.
 */
function ZeroArithmeticFootnote({ minuend, subtrahend }: { minuend: number; subtrahend: number }) {
  if (minuend !== subtrahend) return null;
  return (
    <tr>
      <td colSpan={2} className="muted pb-2 text-right text-[12px]">
        {formatNumber(minuend)} − {formatNumber(subtrahend)} = 0
      </td>
    </tr>
  );
}

/** The account code(s) a statement row is backed by, as drilldown params —
 * `accounts` for a row summed across more than one account, `account` for a
 * single one, undefined when the row has no account of its own (a movement
 * total, or a per-client share). */
function rowAccountParams(row: StatementRow): { account?: string; accounts?: string[] } | undefined {
  if (row.codes?.length) return { accounts: row.codes };
  if (row.code) return { account: row.code };
  return undefined;
}

function rowLabel(row: StatementRow): string {
  return row.code ? `${row.code} · ${row.name}` : row.name;
}

export function ProfitAndLossPanel() {
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());
  const drilldown = useDrilldown();

  const load = useCallback(() => getProfitAndLoss({ from, to }), [from, to]);
  const state = usePanelData<ProfitAndLoss>(load);

  const openAccount = (row: StatementRow, section: string) => {
    const accountParams = rowAccountParams(row);
    if (!accountParams) return;
    drilldown.open({
      title: rowLabel(row),
      caption: `${section} recognised between ${formatDate(from)} and ${formatDate(to)}, netting to ${formatNumber(row.amount)}.`,
      params: { ...accountParams, from, to },
    });
  };

  return (
    <Panel
      title="Profit & Loss"
      description="Income by asset class, what a period's profit accrual carves off, and what is left for clients — from posted journal entries."
      state={state}
      actions={
        <ExportBar
          onCsv={() => {
            if (!state.data) return;
            downloadCsv(
              "profit-and-loss.csv",
              ["Account", "Line", "Amount (KES)"],
              [
                ...state.data.income.map((row) => [row.code ?? "", row.name, row.amount]),
                ["", "Total income", state.data.total_income],
                ...state.data.deductions.map((row) => [row.code ?? "", row.name, -row.amount]),
                ["", "Net income attributable to clients", state.data.net_income_attributable_to_clients],
                ...state.data.direct_expenses.map((row) => [row.code ?? "", row.name, -row.amount]),
                ["", "PROFIT TO CLIENTS", state.data.profit_to_clients],
                ...state.data.client_shares.map((share) => [
                  "",
                  `  of which ${share.client_name}`,
                  share.amount,
                ]),
              ],
            );
          }}
        />
      }
      toolbar={
        <Toolbar>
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
      {(report) => (
        <>
          {/*
            The statement runs down a single column in the order the money
            moves — what was earned, what came off it, what is left — rather
            than setting income and expenses side by side, where the reader
            has to do the subtraction across the page themselves.
          */}
          <div className="max-w-2xl">
            <table className="table">
              <thead>
                <tr>
                  <th>
                    {formatDate(report.from)} → {formatDate(report.to)}
                  </th>
                  <th className="text-right">{report.currency}</th>
                </tr>
              </thead>
              <tbody>
                <StatementSectionRow title="Income" />
                {report.income.map((row) => (
                  <StatementLineRow
                    key={row.code ?? row.name}
                    label={rowLabel(row)}
                    value={row.amount}
                    onOpen={() => openAccount(row, "Income")}
                  />
                ))}
                <StatementLineRow label="Total income" value={report.total_income} level="total" />

                <StatementSectionRow title="Deductions" />
                {report.deductions.map((row) => (
                  <StatementLineRow
                    key={row.code ?? row.name}
                    label={rowLabel(row)}
                    value={-row.amount}
                    onOpen={() => openAccount(row, "Deductions")}
                  />
                ))}
                <StatementLineRow
                  label="Net income attributable to clients"
                  value={report.net_income_attributable_to_clients}
                  level="total"
                />
                <ZeroArithmeticFootnote minuend={report.total_income} subtrahend={report.total_deductions} />

                <StatementSectionRow title="Direct expenses borne by clients" />
                {report.direct_expenses.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="muted pl-6">
                      None posted in this period.
                    </td>
                  </tr>
                ) : (
                  report.direct_expenses.map((row) => (
                    <StatementLineRow
                      key={row.code ?? row.name}
                      label={rowLabel(row)}
                      value={-row.amount}
                      onOpen={() => openAccount(row, "Direct expenses")}
                    />
                  ))
                )}
                <StatementLineRow label="PROFIT TO CLIENTS" value={report.profit_to_clients} level="net" />
                <ZeroArithmeticFootnote
                  minuend={report.net_income_attributable_to_clients}
                  subtrahend={report.total_direct_expenses}
                />
              </tbody>
            </table>
          </div>

          {/*
            What clients actually get is the point of the whole statement, so
            it gets its own card rather than sitting as a quiet sub-section at
            the foot of the account-by-account table above.
          */}
          <Card title="What clients get" className="mt-3.5 max-w-2xl">
            <KpiCard
              label={`PROFIT TO CLIENTS (${report.currency})`}
              value={formatNumber(report.profit_to_clients)}
            />
            {report.client_shares.length > 0 ? (
              <div className="mt-3.5">
                {report.client_shares.map((share) => (
                  <MetricLine
                    key={share.client_id}
                    label={share.client_name}
                    value={formatNumber(share.amount)}
                  />
                ))}
              </div>
            ) : (
              <p className="muted mt-3 mb-0">No profit was credited to a client in this period.</p>
            )}
            <p className="muted mt-3 mb-0 no-print">
              The per-client split approximates PROFIT TO CLIENTS from posted profit transactions
              in the period — direct expenses are booked at firm level, not against a specific
              client, so the two figures can differ slightly.
            </p>
          </Card>

          <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
        </>
      )}
    </Panel>
  );
}

/* ---- Trial balance ---- */

export function TrialBalancePanel() {
  const [to, setTo] = useState(today());
  const load = useCallback(() => getTrialBalance({ to }), [to]);
  const state = usePanelData<TrialBalance>(load);
  const drilldown = useDrilldown();

  /*
    A row's figure is the account's net, not the sum of one side's postings,
    so the drill-down asks for the account whole rather than filtering to
    debits or credits: the entries it lists net to exactly the figure that
    was clicked, which a one-sided list would not.
  */
  const openAccount = (row: TrialBalanceRow) =>
    drilldown.open({
      title: `${row.code} · ${row.name}`,
      caption: `Every posting on this account up to ${formatDate(to)}. They net to ${formatNumber(
        row.debit || row.credit,
      )} on the ${row.debit ? "debit" : "credit"} side.`,
      params: { account: row.code, to },
    });

  // The column total is every row's own figure summed, so it opens the same
  // postings — every account on the trial balance, narrowed to the side the
  // column is actually for.
  const openTotal = (side: "DEBIT" | "CREDIT", total: number) => {
    const codes = state.data?.rows.map((row) => row.code) ?? [];
    if (codes.length === 0) return;
    drilldown.open({
      title: `Total ${side === "DEBIT" ? "debit" : "credit"}`,
      caption: `Every posting on every account up to ${formatDate(to)}, on the ${side.toLowerCase()} side, coming to ${formatNumber(total)}.`,
      params: { accounts: codes, side, to },
    });
  };

  const columns: Column<TrialBalanceRow>[] = [
    { header: "Account", cell: (row) => `${row.code} · ${row.name}` },
    { header: "Type", cell: (row) => row.type },
    {
      header: "Debit",
      cell: (row) => <Figure value={row.debit} onOpen={() => openAccount(row)} />,
      align: "right",
    },
    {
      header: "Credit",
      cell: (row) => <Figure value={row.credit} onOpen={() => openAccount(row)} />,
      align: "right",
    },
  ];

  return (
    <Panel
      title="Trial Balance"
      description="Each account's net on its natural side. Every posting writes an equal debit and credit, so the columns agree."
      state={state}
      actions={<ExportBar reportKind="trial-balance" />}
      toolbar={
        <Toolbar>
          <input
            type="date"
            className="input w-auto"
            aria-label="As at"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Toolbar>
      }
    >
      {(trialBalance) => (
        <>
          <DataTable
            columns={columns}
            rows={trialBalance.rows}
            rowKey={(row) => row.code}
            empty="Nothing posted yet."
            footer={
              <tr className="font-semibold">
                <td />
                <td className="text-right">Total</td>
                <td className="text-right whitespace-nowrap">
                  <Figure
                    value={trialBalance.total_debit}
                    onOpen={() => openTotal("DEBIT", trialBalance.total_debit)}
                  />
                </td>
                <td className="text-right whitespace-nowrap">
                  <Figure
                    value={trialBalance.total_credit}
                    onOpen={() => openTotal("CREDIT", trialBalance.total_credit)}
                  />
                </td>
              </tr>
            }
          />

          <div className="flex flex-wrap items-center justify-end gap-3 mt-3.5">
            {trialBalance.balanced ? (
              <Pill tone="green">Balanced</Pill>
            ) : (
              <Pill tone="red">
                Out by {formatNumber(trialBalance.total_debit - trialBalance.total_credit)}
              </Pill>
            )}
          </div>

          <p className="muted mt-3 mb-0 no-print">
            Click any debit or credit to see the postings it is the sum of.
          </p>

          <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
        </>
      )}
    </Panel>
  );
}

/* ---- Balance sheet ---- */

export function BalanceSheetPanel() {
  const [asAt, setAsAt] = useState(today());
  const load = useCallback(() => getBalanceSheet(asAt), [asAt]);
  const state = usePanelData<BalanceSheet>(load);
  const drilldown = useDrilldown();

  // Funded-by and other-equity rows cumulative-since-inception movement
  // totals and firm-equity accounts respectively carry no account — a
  // movement total has nothing posted directly to it, and there is nothing
  // for either to drill into.
  const openAccount = (row: StatementRow) => {
    const accountParams = rowAccountParams(row);
    if (!accountParams) return;
    drilldown.open({
      title: rowLabel(row),
      caption: `Every posting on this account up to ${formatDate(asAt)}, netting to ${formatNumber(
        row.amount,
      )}.`,
      params: { ...accountParams, to: asAt },
    });
  };

  // A section's own total is the sum of the rows just above it, so it opens
  // the same way: every account across the whole section, not a new figure.
  const openSection = (rows: StatementRow[], label: string, total: number) => {
    const codes = rows.flatMap((row) => {
      const params = rowAccountParams(row);
      if (!params) return [];
      return params.accounts ?? (params.account ? [params.account] : []);
    });
    if (codes.length === 0) return;
    drilldown.open({
      title: label,
      caption: `Every posting across ${label.toLowerCase()} up to ${formatDate(asAt)}, netting to ${formatNumber(total)}.`,
      params: { accounts: codes, to: asAt },
    });
  };

  return (
    <Panel
      title="Balance Sheet"
      description="Assets by type, netted against what is owed outright to reach the assets under management, then how that AUM is funded by client money."
      state={state}
      actions={
        <ExportBar
          onCsv={() => {
            if (!state.data) return;
            downloadCsv(
              "balance-sheet.csv",
              ["Section", "Account", "Line", "Amount (KES)"],
              [
                ...state.data.assets.map((row) => ["Assets", row.code ?? "", row.name, row.amount]),
                ["Assets", "", "Total assets", state.data.total_assets],
                ...state.data.liabilities.map((row) => [
                  "Liabilities",
                  row.code ?? "",
                  row.name,
                  row.amount,
                ]),
                ["Liabilities", "", "Total liabilities", state.data.total_liabilities],
                ["", "", "NET ASSETS (AUM)", state.data.net_assets_aum],
                ...state.data.funded_by.map((row) => ["Funded by", "", row.name, row.amount]),
                ["Funded by", "", "CLIENT FUNDS", state.data.client_funds],
                ...state.data.other_equity.map((row) => [
                  "Other equity",
                  row.code ?? "",
                  row.name,
                  row.amount,
                ]),
              ],
            );
          }}
        />
      }
      toolbar={
        <Toolbar>
          <input
            type="date"
            className="input w-auto"
            aria-label="As at"
            value={asAt}
            onChange={(event) => setAsAt(event.target.value)}
          />
        </Toolbar>
      }
    >
      {(sheet) => (
        <>
          <SplitGrid>
            <Card title="Assets">
              <Section rows={sheet.assets} empty="No assets posted." onOpen={openAccount} />
              <MetricLine
                total
                label="Total assets"
                value={
                  <Figure
                    value={sheet.total_assets}
                    onOpen={() => openSection(sheet.assets, "Total assets", sheet.total_assets)}
                  />
                }
              />
            </Card>

            <Card title="Liabilities & funded by">
              <Section rows={sheet.liabilities} empty="No liabilities posted." onOpen={openAccount} />
              <MetricLine
                total
                label="Total liabilities"
                value={
                  <Figure
                    value={sheet.total_liabilities}
                    onOpen={() => openSection(sheet.liabilities, "Total liabilities", sheet.total_liabilities)}
                  />
                }
              />
              <MetricLine
                total
                label="NET ASSETS (AUM)"
                value={
                  <Figure
                    value={sheet.net_assets_aum}
                    onOpen={() =>
                      openSection(
                        [...sheet.assets, ...sheet.liabilities],
                        "Net assets (AUM)",
                        sheet.net_assets_aum,
                      )
                    }
                  />
                }
              />

              <Section rows={sheet.funded_by} empty="No client funds movement posted." onOpen={openAccount} />
              <MetricLine
                total
                label="CLIENT FUNDS"
                value={
                  <Figure
                    value={sheet.client_funds}
                    onOpen={() => openSection(sheet.funded_by, "Client funds", sheet.client_funds)}
                  />
                }
              />

              {sheet.other_equity.length > 0 ? (
                <>
                  <Section rows={sheet.other_equity} empty="" onOpen={openAccount} />
                  <MetricLine
                    total
                    label="Total other equity"
                    value={
                      <Figure
                        value={sheet.total_other_equity}
                        onOpen={() =>
                          openSection(sheet.other_equity, "Total other equity", sheet.total_other_equity)
                        }
                      />
                    }
                  />
                </>
              ) : null}
            </Card>
          </SplitGrid>

          <div className="mt-3.5 flex flex-wrap items-center justify-end gap-3">
            {sheet.balanced ? (
              <Pill tone="green">Net assets equal client funds and other equity</Pill>
            ) : (
              <Pill tone="red">
                Out by {formatNumber(sheet.net_assets_aum - (sheet.client_funds_ledger + sheet.total_other_equity))}
              </Pill>
            )}
            {sheet.difference_matched ? (
              <Pill tone="green">Client funds control matched</Pill>
            ) : (
              <Pill tone="red">Client funds control out by {formatNumber(sheet.difference)}</Pill>
            )}
          </div>

          <p className="muted mt-3 mb-0 no-print">
            Client funds control checks the Client Trust Funds ledger (2100) against the
            capital/profit movements above; a difference means a hand-written journal reached it
            outside the usual transaction types.
          </p>

          <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
        </>
      )}
    </Panel>
  );
}

function Section({
  rows,
  empty,
  onOpen,
}: {
  rows: StatementRow[];
  empty: string;
  onOpen: (row: StatementRow) => void;
}) {
  if (rows.length === 0) return empty ? <p className="muted m-0">{empty}</p> : null;
  return (
    <>
      {rows.map((row, index) => (
        <MetricLine
          key={`${row.code ?? row.name}-${index}`}
          label={rowLabel(row)}
          value={
            <Figure value={row.amount} onOpen={rowAccountParams(row) ? () => onOpen(row) : undefined} />
          }
        />
      ))}
    </>
  );
}

/* ---- Chart of accounts ---- */

export function ChartOfAccountsPanel({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.accountingWrite);
  const load = useCallback(() => listLedgerAccounts(), []);
  const state = usePanelData<LedgerAccount[]>(load);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LedgerAccount | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onDelete(account: LedgerAccount) {
    setDeleteError(null);
    setDeletingCode(account.code);
    try {
      await deleteLedgerAccount(account.code);
      state.reload();
      onChanged();
    } catch (cause) {
      setDeleteError(cause instanceof ApiError ? cause.message : "Could not delete the account");
    } finally {
      setDeletingCode(null);
    }
  }

  const columns: Column<LedgerAccount>[] = [
    { header: "Code", cell: (row) => row.code },
    {
      header: "Account",
      cell: (row) => (
        <span
          style={{ paddingLeft: row.level === "GROUP" ? 14 : row.level === "ACCOUNT" ? 28 : 0 }}
          className="inline-flex items-center gap-2"
          title={row.notes || undefined}
        >
          <span className={row.level === "CLASS" || row.level === "GROUP" ? "font-semibold" : ""}>
            {row.name}
          </span>
          {row.notes ? <span className="muted">ⓘ</span> : null}
        </span>
      ),
    },
    {
      header: "Level",
      cell: (row) => (
        <Pill tone={row.level === "CLASS" ? "amber" : row.level === "GROUP" ? "blue" : "grey"}>
          {row.level || "ACCOUNT"}
        </Pill>
      ),
    },
    { header: "Type", cell: (row) => row.type },
    { header: "Normal", cell: (row) => row.normal_balance || "—" },
    { header: "Statement", cell: (row) => row.statement || "—" },
    { header: "Sub-ledger", cell: (row) => row.sub_ledger || "—" },
    { header: "Currency", cell: (row) => row.currency || "MULTI" },
    {
      header: "Status",
      cell: (row) => (row.is_active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Inactive</Pill>),
    },
    {
      header: "",
      cell: (row) => (
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={!canWrite}
            title={canWrite ? undefined : `Requires the ${PERMISSIONS.accountingWrite} permission`}
            onClick={(event) => {
              event.stopPropagation();
              setEditing(row);
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={!canWrite || deletingCode === row.code}
            title={
              canWrite
                ? "Only an account nothing has ever posted against can be deleted"
                : `Requires the ${PERMISSIONS.accountingWrite} permission`
            }
            onClick={(event) => {
              event.stopPropagation();
              void onDelete(row);
            }}
          >
            {deletingCode === row.code ? "Deleting…" : "Delete"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <Panel
        title="Chart of Accounts"
        description="Every account the posting rules and statements address. Codes are the key journal entries reference."
        state={state}
        actions={
          <>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setOpen(true)}
              disabled={!canWrite}
              title={canWrite ? undefined : `Requires the ${PERMISSIONS.accountingWrite} permission`}
            >
              ＋ Add Account
            </button>
            <ExportBar
              onCsv={() =>
                downloadCsv(
                  "chart-of-accounts.csv",
                  ["Code", "Account", "Type", "Sub-ledger", "Currency", "Status"],
                  (state.data ?? []).map((row) => [
                    row.code,
                    row.name,
                    row.type,
                    row.sub_ledger ?? "",
                    row.currency ?? "",
                    row.is_active ? "Active" : "Inactive",
                  ]),
                )
              }
            />
          </>
        }
      >
        {(accounts) => (
          <>
            <FormError message={deleteError} />
            <DataTable columns={columns} rows={accounts} rowKey={(row) => row.code} empty="No accounts." />
          </>
        )}
      </Panel>

      <AddAccountModal
        open={open}
        onClose={() => setOpen(false)}
        onSaved={() => {
          state.reload();
          onChanged();
        }}
        accounts={state.data ?? []}
      />

      <EditAccountModal
        account={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          state.reload();
          onChanged();
        }}
        accounts={state.data ?? []}
      />
    </>
  );
}

const ACCOUNT_LEVELS = ["ACCOUNT", "GROUP", "CLASS"];
const NORMAL_BALANCES = ["DR", "CR"];
const STATEMENTS = ["BS", "IS"];

/** Class and Group rows — the only valid parents for a new heading or leaf. */
function headingOptions(accounts: LedgerAccount[]): LedgerAccount[] {
  return accounts.filter((a) => a.level === "CLASS" || a.level === "GROUP");
}

function AddAccountModal({
  open,
  onClose,
  onSaved,
  accounts,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  accounts: LedgerAccount[];
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState(ACCOUNT_TYPES[0]);
  const [level, setLevel] = useState("ACCOUNT");
  const [parentCode, setParentCode] = useState("");
  const [normalBalance, setNormalBalance] = useState("");
  const [statement, setStatement] = useState("");
  const [subLedger, setSubLedger] = useState("");
  const [currency, setCurrency] = useState("MULTI");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const headings = headingOptions(accounts);

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      await createLedgerAccount({
        code,
        name,
        type,
        level,
        parent_code: level === "CLASS" ? undefined : parentCode || undefined,
        normal_balance: normalBalance || undefined,
        statement: statement || undefined,
        sub_ledger: subLedger || undefined,
        currency: currency || undefined,
        notes: notes || undefined,
      });
      setCode("");
      setName("");
      setSubLedger("");
      setNotes("");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Ledger Account"
      description="The code becomes addressable by journal entries and appears in the statements it belongs to."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || !code.trim() || !name.trim()}
          >
            {pending ? "Saving…" : "Save Account"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Account code">
          <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="6000" />
        </Field>
        <Field label="Account name">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Custody fees"
          />
        </Field>
        <Field label="Type">
          <Select value={type} onChange={(event) => setType(event.target.value)}>
            {ACCOUNT_TYPES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Level" hint="A Class or Group is a heading — only an Account is ever posted to.">
          <Select value={level} onChange={(event) => setLevel(event.target.value)}>
            {ACCOUNT_LEVELS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        {level !== "CLASS" ? (
          <Field label="Parent" hint="The Class or Group heading this sits under.">
            <Select value={parentCode} onChange={(event) => setParentCode(event.target.value)}>
              <option value="">Select a heading…</option>
              {headings.map((heading) => (
                <option key={heading.code} value={heading.code}>
                  {heading.code} — {heading.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Normal balance" hint="Left blank, defaults from Type.">
          <Select value={normalBalance} onChange={(event) => setNormalBalance(event.target.value)}>
            <option value="">Default for this type</option>
            {NORMAL_BALANCES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Statement" hint="Left blank, defaults from Type.">
          <Select value={statement} onChange={(event) => setStatement(event.target.value)}>
            <option value="">Default for this type</option>
            {STATEMENTS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Sub-ledger" hint="Optional grouping used by the statements.">
          <Input value={subLedger} onChange={(event) => setSubLedger(event.target.value)} />
        </Field>
        <Field label="Currency" hint="MULTI where the account holds more than one.">
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {["MULTI", "USD", "KES", "GBP", "EUR"].map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Notes" hint="What the account is for, what clears it.">
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

/**
 * Fixes an account already in use — name, type, sub-ledger, currency — in
 * place. The code is read-only here: it is the key journal entries and
 * posting rules already address the account by, so renaming it is the only
 * way to put right an account like Cash (1000) that was ever mis-labelled,
 * since it can never be deleted and recreated.
 */
function EditAccountModal({
  account,
  onClose,
  onSaved,
  accounts,
}: {
  account: LedgerAccount | null;
  onClose: () => void;
  onSaved: () => void;
  accounts: LedgerAccount[];
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState(ACCOUNT_TYPES[0]);
  const [level, setLevel] = useState("ACCOUNT");
  const [parentCode, setParentCode] = useState("");
  const [normalBalance, setNormalBalance] = useState("");
  const [statement, setStatement] = useState("");
  const [subLedger, setSubLedger] = useState("");
  const [currency, setCurrency] = useState("MULTI");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loadedCode, setLoadedCode] = useState<string | null>(null);

  // Reseed the form whenever a different account is opened for editing.
  if (account && account.code !== loadedCode) {
    setLoadedCode(account.code);
    setName(account.name);
    setType(account.type);
    setLevel(account.level || "ACCOUNT");
    setParentCode(account.parent_code ?? "");
    setNormalBalance(account.normal_balance ?? "");
    setStatement(account.statement ?? "");
    setSubLedger(account.sub_ledger ?? "");
    setCurrency(account.currency || "MULTI");
    setNotes(account.notes ?? "");
    setError(null);
  }

  const headings = headingOptions(accounts).filter((heading) => heading.code !== account?.code);

  async function onSubmit() {
    if (!account) return;
    setError(null);
    setPending(true);
    try {
      await updateLedgerAccount(account.code, {
        name,
        type,
        level,
        parent_code: level === "CLASS" ? undefined : parentCode || undefined,
        normal_balance: normalBalance || undefined,
        statement: statement || undefined,
        sub_ledger: subLedger || undefined,
        currency: currency || undefined,
        notes: notes || undefined,
      });
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={account !== null}
      onClose={onClose}
      title={account ? `Edit Account — ${account.code}` : "Edit Account"}
      description="The code stays as it is — everything already posted addresses the account by it."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || !name.trim()}
          >
            {pending ? "Saving…" : "Save Changes"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Account code">
          <Input value={account?.code ?? ""} disabled />
        </Field>
        <Field label="Account name">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Custody fees"
          />
        </Field>
        <Field label="Type">
          <Select value={type} onChange={(event) => setType(event.target.value)}>
            {ACCOUNT_TYPES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Level" hint="A Class or Group is a heading — only an Account is ever posted to.">
          <Select value={level} onChange={(event) => setLevel(event.target.value)}>
            {ACCOUNT_LEVELS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        {level !== "CLASS" ? (
          <Field label="Parent" hint="The Class or Group heading this sits under.">
            <Select value={parentCode} onChange={(event) => setParentCode(event.target.value)}>
              <option value="">Select a heading…</option>
              {headings.map((heading) => (
                <option key={heading.code} value={heading.code}>
                  {heading.code} — {heading.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Normal balance" hint="Left blank, defaults from Type.">
          <Select value={normalBalance} onChange={(event) => setNormalBalance(event.target.value)}>
            <option value="">Default for this type</option>
            {NORMAL_BALANCES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Statement" hint="Left blank, defaults from Type.">
          <Select value={statement} onChange={(event) => setStatement(event.target.value)}>
            <option value="">Default for this type</option>
            {STATEMENTS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Sub-ledger" hint="Optional grouping used by the statements.">
          <Input value={subLedger} onChange={(event) => setSubLedger(event.target.value)} />
        </Field>
        <Field label="Currency" hint="MULTI where the account holds more than one.">
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {["MULTI", "USD", "KES", "GBP", "EUR"].map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Notes" hint="What the account is for, what clears it.">
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}
