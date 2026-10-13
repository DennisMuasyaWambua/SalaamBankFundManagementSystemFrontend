"use client";

import { useCallback, useMemo, useState } from "react";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, Toolbar } from "@/components/ui/toolbar";
import {
  createLedgerAccount,
  deleteLedgerAccount,
  getAccountMovements,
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
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  AccountMovementRow,
  AccountMovements,
  BalanceSheet,
  GeneralLedgerRow,
  LedgerAccount,
  ProfitAndLoss,
  StatementRow,
  TrialBalance,
  TrialBalanceRow,
} from "@/lib/types";
import { ExportBar, MetricLine, Panel } from "./panel-shell";
import { usePanelData } from "./use-panel-data";

const ACCOUNT_TYPES = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"];

function amount(value: number): string {
  return value === 0 ? "—" : formatNumber(value);
}

const today = () => new Date().toISOString().slice(0, 10);
const startOfYear = () => `${new Date().getFullYear()}-01-01`;
const startOfMonth = () => `${new Date().toISOString().slice(0, 7)}-01`;

/** The first and last day of the month before this one. */
function lastMonth(): [string, string] {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  return [first.toISOString().slice(0, 10), last.toISOString().slice(0, 10)];
}

/** One figure in the movement columns; nothing posted reads as a dash
 *  rather than a misleading zero. */
function Figure({ value, emphasis = false }: { value?: number; emphasis?: boolean }) {
  if (value === undefined || value === 0) return <span className="muted">—</span>;
  return <span className={emphasis ? "font-semibold" : ""}>{formatNumber(value)}</span>;
}

function RangeChip({ label, onPick }: { label: string; onPick: () => void }) {
  return (
    <button type="button" className="btn-secondary !py-1 !px-2" onClick={onPick}>
      {label}
    </button>
  );
}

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
    { header: "Amount", cell: (row) => formatNumber(row.amount), align: "right" },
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
    </>
  );
}

/* ---- Profit and loss ---- */

export function ProfitAndLossPanel() {
  const [from, setFrom] = useState(startOfYear());
  const [to, setTo] = useState(today());

  const load = useCallback(() => getProfitAndLoss({ from, to }), [from, to]);
  const state = usePanelData<ProfitAndLoss>(load);

  return (
    <Panel
      title="Profit & Loss"
      description="Income and expenses recognised in the period, from posted journal entries."
      state={state}
      actions={
        <ExportBar
          onCsv={() => {
            if (!state.data) return;
            downloadCsv(
              "profit-and-loss.csv",
              ["Account", "Line", "Amount (KES)"],
              [
                ...state.data.income.map((row) => [row.code, row.name, row.amount]),
                ...state.data.expenses.map((row) => [row.code, row.name, -row.amount]),
                ["", "Net profit", state.data.net_profit],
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
          <Grid cols={3}>
            <KpiCard label="Total income" value={formatKsh(report.total_income)} tone="positive" />
            <KpiCard label="Total expenses" value={formatKsh(report.total_expense)} />
            <KpiCard
              label="Net profit"
              value={formatKsh(report.net_profit)}
              tone={report.net_profit >= 0 ? "positive" : "negative"}
            />
          </Grid>

          <SplitGrid className="mt-3.5">
            <Card title="Income">
              {report.income.length === 0 ? (
                <p className="muted m-0">No income posted in this period.</p>
              ) : (
                report.income.map((row) => (
                  <MetricLine
                    key={row.code}
                    label={`${row.code} · ${row.name}`}
                    value={formatNumber(row.amount)}
                  />
                ))
              )}
              <MetricLine label={<b>Total income</b>} value={formatNumber(report.total_income)} />
            </Card>

            <Card title="Expenses">
              {report.expenses.length === 0 ? (
                <p className="muted m-0">No expenses posted in this period.</p>
              ) : (
                report.expenses.map((row) => (
                  <MetricLine
                    key={row.code}
                    label={`${row.code} · ${row.name}`}
                    value={<span className="text-negative">({formatNumber(row.amount)})</span>}
                  />
                ))
              )}
              <MetricLine label={<b>Total expenses</b>} value={formatNumber(report.total_expense)} />
            </Card>
          </SplitGrid>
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

  const columns: Column<TrialBalanceRow>[] = [
    { header: "Account", cell: (row) => `${row.code} · ${row.name}` },
    { header: "Type", cell: (row) => row.type },
    { header: "Debit", cell: (row) => amount(row.debit), align: "right" },
    { header: "Credit", cell: (row) => amount(row.credit), align: "right" },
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
          />

          <div className="flex flex-wrap items-center justify-between gap-3 mt-3.5 pt-3 border-t border-line">
            <div className="flex gap-6">
              <span>
                <span className="label">Total debit</span>
                <b className="block">{formatNumber(trialBalance.total_debit)}</b>
              </span>
              <span>
                <span className="label">Total credit</span>
                <b className="block">{formatNumber(trialBalance.total_credit)}</b>
              </span>
            </div>
            {trialBalance.balanced ? (
              <Pill tone="green">Balanced</Pill>
            ) : (
              <Pill tone="red">
                Out by {formatNumber(trialBalance.total_debit - trialBalance.total_credit)}
              </Pill>
            )}
          </div>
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

  return (
    <Panel
      title="Balance Sheet"
      description="The position as at a date. The period's result is carried into equity as its own line, before any year-end close."
      state={state}
      actions={
        <ExportBar
          onCsv={() => {
            if (!state.data) return;
            downloadCsv(
              "balance-sheet.csv",
              ["Section", "Account", "Line", "Amount (KES)"],
              [
                ...state.data.assets.map((row) => ["Assets", row.code, row.name, row.amount]),
                ["Assets", "", "Total assets", state.data.total_assets],
                ...state.data.liabilities.map((row) => ["Liabilities", row.code, row.name, row.amount]),
                ...state.data.equity.map((row) => ["Equity", row.code, row.name, row.amount]),
                ["", "", "Total liabilities & equity", state.data.total_liabilities_equity],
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
              <Section rows={sheet.assets} empty="No assets posted." />
              <MetricLine label={<b>Total assets</b>} value={<b>{formatNumber(sheet.total_assets)}</b>} />
            </Card>

            <Card title="Liabilities & equity">
              <Section rows={sheet.liabilities} empty="No liabilities posted." />
              <MetricLine
                label={<b>Total liabilities</b>}
                value={formatNumber(sheet.total_liabilities)}
              />
              <Section rows={sheet.equity} empty="No equity posted." />
              <MetricLine label={<b>Total equity</b>} value={formatNumber(sheet.total_equity)} />
              <MetricLine
                label={<b>Total liabilities &amp; equity</b>}
                value={<b>{formatNumber(sheet.total_liabilities_equity)}</b>}
              />
            </Card>
          </SplitGrid>

          <div className="mt-3.5 flex justify-end">
            {sheet.balanced ? (
              <Pill tone="green">Assets equal liabilities and equity</Pill>
            ) : (
              <Pill tone="red">
                Out by {formatNumber(sheet.total_assets - sheet.total_liabilities_equity)}
              </Pill>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

function Section({ rows, empty }: { rows: StatementRow[]; empty: string }) {
  if (rows.length === 0) return <p className="muted m-0">{empty}</p>;
  return (
    <>
      {rows.map((row, index) => (
        <MetricLine
          key={`${row.code}-${index}`}
          label={row.code ? `${row.code} · ${row.name}` : row.name}
          value={formatNumber(row.amount)}
        />
      ))}
    </>
  );
}

/* ---- Chart of accounts ---- */

export function ChartOfAccountsPanel({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.accountingWrite);
  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(today());
  // Most of a full chart never moves in a given month; showing every dormant
  // account would bury the handful that did.
  const [hideZeroRows, setHideZeroRows] = useState(true);

  // The accounts themselves and their figures for the range are loaded
  // together: the table needs the full account to edit or delete a row, and
  // the movement report alone does not carry sub-ledger, currency or status.
  const load = useCallback(async () => {
    const [accounts, movements] = await Promise.all([
      listLedgerAccounts(),
      getAccountMovements({ from, to }),
    ]);
    return { accounts, movements };
  }, [from, to]);
  const state = usePanelData<{ accounts: LedgerAccount[]; movements: AccountMovements }>(load);

  const figures = useMemo(() => {
    const byCode = new Map<string, AccountMovementRow>();
    for (const row of state.data?.movements.rows ?? []) byCode.set(row.code, row);
    return byCode;
  }, [state.data]);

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
    {
      header: "Opening",
      align: "right",
      cell: (row) => <Figure value={figures.get(row.code)?.opening} />,
    },
    {
      header: "Debits",
      align: "right",
      cell: (row) => <Figure value={figures.get(row.code)?.debits} />,
    },
    {
      header: "Credits",
      align: "right",
      cell: (row) => <Figure value={figures.get(row.code)?.credits} />,
    },
    {
      header: "Movement",
      align: "right",
      cell: (row) => <Figure value={figures.get(row.code)?.movement} emphasis />,
    },
    {
      header: "Closing",
      align: "right",
      cell: (row) => <Figure value={figures.get(row.code)?.closing} emphasis />,
    },
    { header: "Sub-ledger", cell: (row) => row.sub_ledger || "—" },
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
        description="Every account the posting rules and statements address, with what moved through each over the range. Headings total the accounts beneath them."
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
                  `chart-of-accounts-${from}-to-${to}.csv`,
                  ["Code", "Account", "Type", "Normal", "Opening", "Debits", "Credits", "Movement", "Closing", "Sub-ledger", "Status"],
                  (state.data?.accounts ?? []).map((row) => {
                    const figure = figures.get(row.code);
                    return [
                      row.code,
                      row.name,
                      row.type,
                      row.normal_balance ?? "",
                      figure?.opening ?? 0,
                      figure?.debits ?? 0,
                      figure?.credits ?? 0,
                      figure?.movement ?? 0,
                      figure?.closing ?? 0,
                      row.sub_ledger ?? "",
                      row.is_active ? "Active" : "Inactive",
                    ];
                  }),
                )
              }
            />
          </>
        }
        toolbar={
          <Toolbar>
            <label className="muted">From</label>
            <input
              type="date"
              className="input w-auto"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
            <label className="muted">To</label>
            <input
              type="date"
              className="input w-auto"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
            <RangeChip label="This month" onPick={() => { setFrom(startOfMonth()); setTo(today()); }} />
            <RangeChip label="Last month" onPick={() => { const [start, end] = lastMonth(); setFrom(start); setTo(end); }} />
            <RangeChip label="YTD" onPick={() => { setFrom(startOfYear()); setTo(today()); }} />
            <label className="muted flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={hideZeroRows}
                onChange={(event) => setHideZeroRows(event.target.checked)}
              />
              Hide dormant accounts
            </label>
          </Toolbar>
        }
      >
        {(data) => {
          const rows = hideZeroRows
            ? data.accounts.filter((account) => {
                const figure = figures.get(account.code);
                return (
                  figure !== undefined &&
                  (figure.opening !== 0 || figure.debits !== 0 || figure.credits !== 0 || figure.closing !== 0)
                );
              })
            : data.accounts;

          return (
            <>
              <FormError message={deleteError} />
              {!data.movements.balanced ? (
                <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
                  Debits of {formatNumber(data.movements.total_debits)} do not equal credits of{" "}
                  {formatNumber(data.movements.total_credits)} over this range — the ledger does not
                  balance.
                </p>
              ) : null}
              <DataTable
                columns={columns}
                rows={rows}
                rowKey={(row) => row.code}
                empty={
                  hideZeroRows
                    ? "Nothing moved through any account over this range."
                    : "No accounts."
                }
              />
              <p className="muted mt-3 mb-0">
                Opening, movement and closing read on each account&apos;s own natural side, so a
                credit-normal account in credit shows positive. Opening runs from the start of the
                ledger: nothing closes income and expense into 3120 yet, so there is no
                financial-year reset.
              </p>
            </>
          );
        }}
      </Panel>

      <AddAccountModal
        open={open}
        onClose={() => setOpen(false)}
        onSaved={() => {
          state.reload();
          onChanged();
        }}
        accounts={state.data?.accounts ?? []}
      />

      <EditAccountModal
        account={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          state.reload();
          onChanged();
        }}
        accounts={state.data?.accounts ?? []}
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
