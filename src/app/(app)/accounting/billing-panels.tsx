"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import {
  createBill,
  createInvoice,
  deleteTransaction,
  getBankMovements,
  getBillingOverview,
  getOutstandingPayables,
  listBills,
  listInvoices,
  listTransactions,
  payBill,
  getJournal,
  postTransaction,
  receiveInvoicePayment,
  settleProfitSharePayables,
  submitTransaction,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useMakerChecker } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  BankMovement,
  Bill,
  BillingOverview,
  Invoice,
  JournalView,
  LedgerAccount,
  PayableBalance,
  TransactionSummary,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import { JournalDetailModal } from "./journal-detail";
import { JournalModal } from "./journal-modal";
import { ExportBar, MetricLine, Panel } from "./panel-shell";
import type { PortfolioOption } from "./portfolio-option";
import { usePanelData } from "./use-panel-data";

const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

function balance(row: { amount: number; paid: number }): number {
  return Math.max(0, row.amount - row.paid);
}

/** The document currency is only annotated when it is not the base currency. */
function amountLabel(value: number, currency: string): string {
  return currency && currency !== "USD" ? `${formatNumber(value)} ${currency}` : formatKsh(value);
}

function accountLabel(accounts: LedgerAccount[], code: string): string {
  const match = accounts.find((account) => account.code === code);
  return match ? `${match.code} · ${match.name}` : code;
}

/* ---------------- Overview ---------------- */

export function AccountingOverviewPanel({
  accounts,
  onOpenTab,
  onCreate,
}: {
  accounts: LedgerAccount[];
  onOpenTab: (tab: "banking" | "receivables" | "payables" | "journals") => void;
  onCreate: (kind: "invoice" | "receipt" | "bill" | "billpayment" | "journal") => void;
}) {
  const load = useCallback(() => getBillingOverview(), []);
  const state = usePanelData<BillingOverview>(load);

  const actions: Array<[string, string, () => void]> = [
    ["Create invoice", "Rent, fees & receivables", () => onCreate("invoice")],
    ["Receive payment", "Allocate to an invoice", () => onCreate("receipt")],
    ["Enter bill", "Property & operating costs", () => onCreate("bill")],
    ["Pay bill", "Supplier / expense payment", () => onCreate("billpayment")],
    ["Journal entry", "Adjustments & accruals", () => onCreate("journal")],
  ];

  return (
    <Panel
      title="Accounting overview"
      description="Receivables, payables and the controls that need attention, from one place."
      state={state}
    >
      {(overview) => (
        <>
          <Grid cols={3} className="mb-3.5">
            <div className="card">
              <div className="label">Get things done</div>
              <div className="mt-2 grid grid-cols-1 gap-2">
                {actions.map(([label, hint, run]) => (
                  <button
                    key={label}
                    type="button"
                    className="text-left border border-line bg-[#fbfcfc] rounded-lg px-3 py-2 hover:bg-[#f4faf7]"
                    onClick={run}
                  >
                    <b className="block text-[12px]">＋ {label}</b>
                    <span className="muted">{hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="label">Receivables</div>
              <div className="value">{formatKsh(overview.receivables.outstanding)}</div>
              <MetricLine label="Open invoices" value={overview.receivables.open_count} />
              <MetricLine label="Current" value={formatKsh(overview.receivables.current)} />
              <MetricLine label="1–30 days" value={formatKsh(overview.receivables.days_1_30)} />
              <MetricLine
                label="90+ days"
                value={
                  <span className={overview.receivables.days_90_plus > 0 ? "text-negative" : ""}>
                    {formatKsh(overview.receivables.days_90_plus)}
                  </span>
                }
              />
              <button
                type="button"
                className="btn-secondary mt-3"
                onClick={() => onOpenTab("receivables")}
              >
                Open receivables
              </button>
            </div>

            <div className="card">
              <div className="label">Payables</div>
              <div className="value">{formatKsh(overview.payables.outstanding)}</div>
              <MetricLine label="Open bills" value={overview.payables.open_count} />
              <MetricLine label="Current" value={formatKsh(overview.payables.current)} />
              <MetricLine label="1–30 days" value={formatKsh(overview.payables.days_1_30)} />
              <MetricLine
                label="90+ days"
                value={
                  <span className={overview.payables.days_90_plus > 0 ? "text-negative" : ""}>
                    {formatKsh(overview.payables.days_90_plus)}
                  </span>
                }
              />
              <button
                type="button"
                className="btn-secondary mt-3"
                onClick={() => onOpenTab("payables")}
              >
                Open payables
              </button>
            </div>
          </Grid>

          <Grid cols={3}>
            <KpiCard
              label="Journals awaiting approval"
              value={overview.journals_pending}
              tone={overview.journals_pending > 0 ? "negative" : "neutral"}
              hint={<button type="button" className="btn-secondary mt-2" onClick={() => onOpenTab("journals")}>Review journals</button>}
            />
            <KpiCard label="Bank / custodian accounts" value={overview.bank_accounts} />
            <KpiCard
              label="Bank movements"
              value={overview.bank_movements}
              hint={<button type="button" className="btn-secondary mt-2" onClick={() => onOpenTab("banking")}>View banking</button>}
            />
          </Grid>

          <p className="muted mt-3">Accounts available for coding: {accounts.length}.</p>
        </>
      )}
    </Panel>
  );
}

/**
 * Settling the payables a profit-share accrual raises: SIBK's own
 * management fee, the custodian's fee and the final withholding tax due to
 * KRA — each cleared out of cash, Dr the payable / Cr cash, the same shape
 * PayBill already uses. The client's own share is never settled here: it
 * already landed on the client's Client Trust Funds balance the moment it
 * accrued, so paying it out is the ordinary Withdrawal flow, not a second
 * path invented here.
 */
// Which SettlePayablesPayload field clears a given payable account — the
// backend still takes all three in one call, so paying one at a time means
// sending the other two as zero rather than calling a different endpoint.
const PAYABLE_FIELD: Record<string, "custody_fee" | "final_wht" | "sibk_share"> = {
  "2330": "custody_fee",
  "2360": "final_wht",
  "2320": "sibk_share",
};

function ProfitSharePayablesCard({ accounts }: { accounts: LedgerAccount[] }) {
  const { can } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);
  const load = useCallback(() => getOutstandingPayables(), []);
  const state = usePanelData<PayableBalance[]>(load);
  const [payTarget, setPayTarget] = useState<PayableBalance | null>(null);

  const rows = state.data ?? [];
  const total = rows.reduce((sum, row) => sum + row.balance, 0);

  return (
    <>
      <Card title="Profit-share payables" className="mt-3.5">
        <p className="muted mt-0">
          What is currently owed to the custodian, to KRA and to SIBK itself out of a fixed
          deposit&apos;s own profit-share accrual, still sitting in custody cash. Each is its own
          decision to pay — settling one leaves the other two exactly where they were.
        </p>
        <table className="table mt-2">
          <tbody>
            {rows.map((row) => (
              <tr key={row.account_code}>
                <td>{row.account_name}</td>
                <td className="text-right">{formatKsh(row.balance)}</td>
                <td className="text-right" style={{ width: 90 }}>
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-2"
                    disabled={!canPost || row.balance <= 0}
                    title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                    onClick={() => setPayTarget(row)}
                  >
                    Pay
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <MetricLine label="Total outstanding" value={formatKsh(total)} />
      </Card>

      <PayOnePayableModal
        target={payTarget}
        accounts={accounts}
        onClose={() => setPayTarget(null)}
        onPaid={() => {
          setPayTarget(null);
          state.reload();
        }}
      />
    </>
  );
}

function PayOnePayableModal({
  target,
  accounts,
  onClose,
  onPaid,
}: {
  target: PayableBalance | null;
  accounts: LedgerAccount[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const [amount, setAmount] = useState("0");
  const [cashAccount, setCashAccount] = useState("");
  const [narration, setNarration] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Re-seeds to the payable just clicked each time a fresh one is opened,
  // rather than whatever was left typed in for the last one paid.
  const [seededFor, setSeededFor] = useState<string | null>(null);
  const key = target ? `${target.account_code}:${target.balance}` : null;
  if (target && key !== seededFor) {
    setSeededFor(key);
    setAmount(String(target.balance));
    setCashAccount("");
    setNarration("");
    setError(null);
  }

  // Custody fee is cleared fixed deposit by fixed deposit out of each
  // placement's own custody cash — see SettleOutstandingCustodyFees — so
  // the amount here is shown, not typed: Pay always clears whatever is
  // actually outstanding, which may have moved since the balance was read.
  const isCustodyFee = target?.account_code === "2330";

  async function submit() {
    if (!target) return;
    setError(null);
    const field = PAYABLE_FIELD[target.account_code];
    if (!field) {
      setError("This payable is not one Pay can clear from here");
      return;
    }
    const value = isCustodyFee ? target.balance : Number(amount) || 0;
    if (value <= 0) {
      return setError("Give a positive amount to settle");
    }
    setSaving(true);
    try {
      await settleProfitSharePayables({
        custody_fee: 0,
        final_wht: 0,
        sibk_share: 0,
        [field]: value,
        cash_account: cashAccount || undefined,
        narration: narration.trim() || undefined,
      });
      onPaid();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not settle this payable");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target ? `Pay ${target.account_name}` : "Pay payable"}
      description="Clears this one payable out of cash — the client's own share is already on their Client Trust Funds balance and is paid out through Withdrawal instead."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Paying…" : "Pay"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        {isCustodyFee ? (
          <Field label="Outstanding balance" hint="Settles whatever is actually owed when Pay is pressed, not this figure.">
            <AmountInput value={String(target?.balance ?? 0)} onChange={() => {}} disabled />
          </Field>
        ) : (
          <Field label="Amount">
            <AmountInput value={amount} onChange={(event) => setAmount(event.target.value)} />
          </Field>
        )}
        <Field label="Cash account" hint="Blank uses SIBK's own house account.">
          <Select value={cashAccount} onChange={(event) => setCashAccount(event.target.value)}>
            <option value="">Cash — SIBK Office Account (default)</option>
            {accounts
              .filter((account) => account.level === "ACCOUNT" && account.type === "ASSET")
              .map((account) => (
                <option key={account.code} value={account.code}>
                  {account.code} · {account.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Narration" full>
          <Input value={narration} onChange={(event) => setNarration(event.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

/* ---------------- Banking ---------------- */

export function BankingPanel({ onDeposit }: { onDeposit: () => void }) {
  const load = useCallback(() => getBankMovements(), []);
  const state = usePanelData<BankMovement[]>(load);
  const drilldown = useDrilldown();

  const openMovement = (row: BankMovement, label: string, value: number) =>
    drilldown.open({
      title: `${label} — ${row.account}`,
      caption: `Posted on ${formatDate(row.date)} as entry ${row.entry_no}, coming to ${formatKsh(
        value,
      )}.`,
      params: { account: row.account, from: row.date, to: row.date },
    });

  const columns: Column<BankMovement>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "Entry", cell: (row) => row.entry_no },
    { header: "Account", cell: (row) => row.account },
    { header: "Description", cell: (row) => row.narrative || "—" },
    { header: "CCY", cell: (row) => row.currency },
    {
      header: "Money In",
      align: "right",
      cell: (row) => (
        <Figure
          value={row.money_in}
          format={formatKsh}
          onOpen={() => openMovement(row, "Money in", row.money_in)}
        />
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

  return (
    <>
      <Panel
        title="Banking & custodian movements"
        description="Every posting against a cash account, presented the way a bank statement reads."
        state={state}
        actions={
        <>
          <button type="button" className="btn-secondary" onClick={onDeposit}>
            ＋ Record Deposit
          </button>
          <ExportBar
            onCsv={() =>
              downloadCsv(
                "banking.csv",
                ["Date", "Entry", "Account", "Description", "CCY", "Money In", "Money Out"],
                (state.data ?? []).map((row) => [
                  row.date,
                  row.entry_no,
                  row.account,
                  row.narrative,
                  row.currency,
                  row.money_in || "",
                  row.money_out || "",
                ]),
              )
            }
          />
        </>
      }
    >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row, index) => `${row.entry_no}-${index}`}
            empty="No cash movements yet."
          />
        )}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/* ---------------- Receivables ---------------- */

export function ReceivablesPanel({ accounts }: { accounts: LedgerAccount[] }) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.accountingWrite);
  const load = useCallback(() => listInvoices(), []);
  const state = usePanelData<Invoice[]>(load);
  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);

  const incomeAccounts = accounts.filter((account) => account.type === "INCOME");

  const columns: Column<Invoice>[] = [
    { header: "Invoice", cell: (row) => row.number },
    { header: "Customer / Client", cell: (row) => row.customer },
    { header: "Type", cell: (row) => row.kind || "—" },
    { header: "Due", cell: (row) => formatDate(row.due_date) || "—" },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Amount", align: "right", cell: (row) => amountLabel(row.amount, row.currency) },
    { header: "Paid", align: "right", cell: (row) => amountLabel(row.paid, row.currency) },
    { header: "Balance", align: "right", cell: (row) => amountLabel(balance(row), row.currency) },
    { header: "Status", cell: (row) => <StatusPill status={row.status.replace("_", " ")} /> },
    {
      header: "Action",
      cell: (row) =>
        balance(row) > 0 ? (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={!canWrite}
            onClick={() => setPayTarget(row)}
          >
            Receive
          </button>
        ) : (
          "—"
        ),
    },
  ];

  const totals = useMemo(() => summariseBilling(state.data ?? []), [state.data]);

  return (
    <>
      <Panel
        title="Accounts receivable"
        description="Invoices for rent, management fees and other income. Raising one accrues income; receiving payment clears it to cash."
        state={state}
        actions={
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={!canWrite}
              title={canWrite ? undefined : `Requires the ${PERMISSIONS.accountingWrite} permission`}
              onClick={() => setCreateOpen(true)}
            >
              ＋ New Invoice
            </button>
            <ExportBar
              onCsv={() =>
                downloadCsv(
                  "receivables.csv",
                  ["Invoice", "Customer", "Type", "Due", "CCY", "Amount", "Paid", "Balance", "Status"],
                  (state.data ?? []).map((row) => [
                    row.number,
                    row.customer,
                    row.kind,
                    row.due_date,
                    row.currency,
                    row.amount,
                    row.paid,
                    balance(row),
                    row.status,
                  ]),
                )
              }
            />
          </>
        }
      >
        {(invoices) => (
          <>
            <Grid cols={4} className="mb-3.5">
              <KpiCard label="Open invoices" value={totals.openCount} />
              <KpiCard label="Outstanding" value={formatKsh(totals.outstanding)} />
              <KpiCard label="Billed" value={formatKsh(totals.billed)} />
              <KpiCard label="Collected" value={formatKsh(totals.paid)} tone="positive" />
            </Grid>
            <DataTable columns={columns} rows={invoices} rowKey={(row) => row.id} empty="No invoices yet." />
          </>
        )}
      </Panel>

      <InvoiceModal
        open={createOpen}
        incomeAccounts={incomeAccounts}
        onClose={() => setCreateOpen(false)}
        onSaved={() => state.reload()}
      />
      <PaymentModal
        target={payTarget}
        kind="invoice"
        cashAccounts={accounts.filter((a) => a.type === "ASSET")}
        onClose={() => setPayTarget(null)}
        onSaved={() => state.reload()}
      />
    </>
  );
}

/* ---------------- Payables ---------------- */

export function PayablesPanel({ accounts }: { accounts: LedgerAccount[] }) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.accountingWrite);
  const load = useCallback(() => listBills(), []);
  const state = usePanelData<Bill[]>(load);
  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Bill | null>(null);

  const expenseAccounts = accounts.filter((account) => account.type === "EXPENSE");

  const columns: Column<Bill>[] = [
    { header: "Bill", cell: (row) => row.number },
    { header: "Supplier", cell: (row) => row.supplier },
    { header: "Category", cell: (row) => row.category || "—" },
    { header: "Due", cell: (row) => formatDate(row.due_date) || "—" },
    { header: "CCY", cell: (row) => row.currency },
    { header: "Amount", align: "right", cell: (row) => amountLabel(row.amount, row.currency) },
    { header: "Paid", align: "right", cell: (row) => amountLabel(row.paid, row.currency) },
    { header: "Balance", align: "right", cell: (row) => amountLabel(balance(row), row.currency) },
    { header: "Status", cell: (row) => <StatusPill status={row.status === "OPEN" ? "Due" : row.status.replace("_", " ")} /> },
    {
      header: "Action",
      cell: (row) =>
        balance(row) > 0 ? (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={!canWrite}
            onClick={() => setPayTarget(row)}
          >
            Pay
          </button>
        ) : (
          "—"
        ),
    },
  ];

  const totals = useMemo(() => summariseBilling(state.data ?? []), [state.data]);

  return (
    <>
      <Panel
        title="Accounts payable & bills"
        description="Supplier and operating costs. Entering a bill accrues the expense; paying it clears the payable from cash."
        state={state}
        actions={
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={!canWrite}
              title={canWrite ? undefined : `Requires the ${PERMISSIONS.accountingWrite} permission`}
              onClick={() => setCreateOpen(true)}
            >
              ＋ Enter Bill
            </button>
            <ExportBar
              onCsv={() =>
                downloadCsv(
                  "payables.csv",
                  ["Bill", "Supplier", "Category", "Due", "CCY", "Amount", "Paid", "Balance", "Status"],
                  (state.data ?? []).map((row) => [
                    row.number,
                    row.supplier,
                    row.category,
                    row.due_date,
                    row.currency,
                    row.amount,
                    row.paid,
                    balance(row),
                    row.status,
                  ]),
                )
              }
            />
          </>
        }
      >
        {(bills) => (
          <>
            <Grid cols={4} className="mb-3.5">
              <KpiCard label="Open bills" value={totals.openCount} />
              <KpiCard label="Outstanding" value={formatKsh(totals.outstanding)} tone={totals.outstanding > 0 ? "negative" : "neutral"} />
              <KpiCard label="Billed" value={formatKsh(totals.billed)} />
              <KpiCard label="Paid" value={formatKsh(totals.paid)} />
            </Grid>
            <DataTable columns={columns} rows={bills} rowKey={(row) => row.id} empty="No bills yet." />
          </>
        )}
      </Panel>

      {/*
        Fixed-deposit profit-share payables — custody fee, KRA's final
        withholding tax, SIBK's own management fee — are a different kind of
        payable from a supplier bill above (raised by the profit accrual
        engine, not entered by hand), but a reader looking for "what is
        payable" on this tab should not have to know that split, or go
        hunting on Overview for it.
      */}
      <ProfitSharePayablesCard accounts={accounts} />

      <BillModal
        open={createOpen}
        expenseAccounts={expenseAccounts}
        onClose={() => setCreateOpen(false)}
        onSaved={() => state.reload()}
      />
      <PaymentModal
        target={payTarget}
        kind="bill"
        cashAccounts={accounts.filter((a) => a.type === "ASSET")}
        onClose={() => setPayTarget(null)}
        onSaved={() => state.reload()}
      />
    </>
  );
}

/* ---------------- Journal Entries ---------------- */

export function JournalEntriesPanel({
  accounts,
  portfolios,
  onChanged,
}: {
  accounts: LedgerAccount[];
  /** The capture form needs them; a house journal names none. */
  portfolios: PortfolioOption[];
  onChanged: () => void;
}) {
  const { can, user } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);
  const canWrite = can(PERMISSIONS.accountingWrite);
  const makerChecker = useMakerChecker();
  const load = useCallback(() => listTransactions({ type: "JOURNAL" }), []);
  const state = usePanelData<TransactionSummary[]>(load);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<JournalView | null>(null);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<{ id: string; mode: "view" | "reject" | "reverse" } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<TransactionSummary[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const drilldown = useDrilldown();

  const rows = state.data ?? [];

  /**
   * Only a pending entry the caller raised can be edited or deleted: once a
   * checker posts it, it is in the ledger, and the ledger is corrected by
   * reversal rather than rewritten.
   */
  const amendable = (row: TransactionSummary) =>
    (row.status === "PENDING" || row.status === "DRAFT") && row.maker_id === user.id && canWrite;

  /** Edits open the multi-line journal form, seeded from the journal's lines. */
  async function openEdit(row: TransactionSummary) {
    setError(null);
    try {
      setEditing(await getJournal(row.id));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The journal could not be opened");
    }
  }

  const chosen = rows.filter((row) => selected.has(row.id));
  const chosenAmendable = chosen.filter(amendable);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function run(action: () => Promise<unknown>, id: string, failure: string) {
    setError(null);
    setBusy(id);
    try {
      await action();
      state.reload();
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : failure);
    } finally {
      setBusy(null);
    }
  }

  /** Deletes one at a time, so one refusal does not hide the rest. */
  async function deleteChosen(targets: TransactionSummary[]) {
    setError(null);
    setBusy("bulk");
    const refused: string[] = [];
    for (const target of targets) {
      try {
        await deleteTransaction(target.id);
      } catch (cause) {
        refused.push(
          `${target.reference}: ${cause instanceof ApiError ? cause.message : "could not be deleted"}`,
        );
      }
    }
    setSelected(new Set());
    setBusy(null);
    if (refused.length > 0) setError(refused.join(" · "));
    state.reload();
    onChanged();
  }

  const allAmendable = rows.filter(amendable);
  const allChosen = allAmendable.length > 0 && allAmendable.every((row) => selected.has(row.id));

  const columns: Column<TransactionSummary>[] = [
    {
      // Only what can actually be acted on is selectable; a checkbox that
      // selects a posted entry would promise an action that does not exist.
      header: "",
      cell: (row) =>
        amendable(row) ? (
          <input
            type="checkbox"
            aria-label={`Select ${row.reference}`}
            checked={selected.has(row.id)}
            onChange={() => toggle(row.id)}
          />
        ) : (
          <span className="muted" title="Posted entries cannot be edited or deleted">
            —
          </span>
        ),
    },
    { header: "Journal", cell: (row) => row.reference },
    { header: "Date", cell: (row) => formatDate(row.txn_date) },
    { header: "Narration", cell: (row) => row.narration || "—" },
    {
      header: "Debit",
      cell: (row) =>
        (row.lines?.length ?? 0) > 2
          ? `${row.lines?.length} lines`
          : accountLabel(accounts, row.debit_account),
    },
    {
      header: "Credit",
      cell: (row) =>
        (row.lines?.length ?? 0) > 2 ? "—" : accountLabel(accounts, row.credit_account),
    },
    {
      header: "Amount",
      align: "right",
      cell: (row) => (
        <Figure
          value={row.amount}
          format={(value) => amountLabel(value, row.currency)}
          onOpen={
            // A pending capture has not been written to the journal yet, so
            // there is nothing behind it to show until a checker posts it.
            row.status !== "POSTED" && row.status !== "REVERSED"
              ? undefined
              : () =>
                  drilldown.open({
                    title: `${row.reference} — journal`,
                    caption: `Both legs of this entry, posted on ${formatDate(row.txn_date)}.`,
                    params: { from: row.txn_date, to: row.txn_date, type: "JOURNAL" },
                  })
          }
        />
      ),
    },
    { header: "Prepared", cell: (row) => row.maker_name || "—" },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Action",
      cell: (row) => <JournalActions row={row} />,
    },
  ];

  /**
   * What can be done to an entry depends entirely on where it is in its
   * life. A draft or pending journal is the maker's own to correct or
   * discard, and a checker's to approve or reject; a posted one is history,
   * corrected only by a reversal that is itself approved, which leaves both
   * entries on record.
   */
  function JournalActions({ row }: { row: TransactionSummary }) {
    const working = busy === row.id;
    const own = row.maker_id === user.id;
    const small = "btn-secondary !py-1 !px-2";
    return (
      <div className="flex gap-1 justify-end flex-wrap">
        <button type="button" className={small} onClick={() => setViewing({ id: row.id, mode: "view" })}>
          View
        </button>
        {amendable(row) ? (
          <>
            <button type="button" className={small} disabled={working} onClick={() => void openEdit(row)}>
              Edit
            </button>
            <button type="button" className={small} disabled={working} onClick={() => setDeleting([row])}>
              Delete
            </button>
          </>
        ) : null}
        {row.status === "DRAFT" && canWrite ? (
          <button
            type="button"
            className={small}
            disabled={working}
            onClick={() => run(() => submitTransaction(row.id), row.id, "Could not submit the journal")}
          >
            {makerChecker ? "Submit" : "Submit & post"}
          </button>
        ) : null}
        {row.status === "PENDING" ? (
          <button
            type="button"
            className={small}
            disabled={!canPost || (makerChecker && own) || working}
            title={
              !canPost
                ? `Requires the ${PERMISSIONS.accountingPost} permission`
                : makerChecker && own
                  ? "You prepared this journal, so a different person must approve it"
                  : undefined
            }
            onClick={() => run(() => postTransaction(row.id), row.id, "Could not post the journal")}
          >
            {working ? "Posting…" : "Approve & post"}
          </button>
        ) : null}
        {(row.status === "PENDING" || row.status === "DRAFT") && (own || canPost) ? (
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
        title="Journal entries"
        description="Every module posts here. A draft or pending journal can be corrected by its maker, or approved or rejected by a checker; a posted journal is corrected only by a reversal, and the original stays visible with its audit trail."
        state={state}
        actions={
        <>
          <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
            ＋ New Journal
          </button>
          <ExportBar
            onCsv={() =>
              downloadCsv(
                "journal-entries.csv",
                ["Journal", "Date", "Narration", "Debit", "Credit", "Amount", "Prepared", "Status"],
                (state.data ?? []).map((row) => [
                  row.reference,
                  row.txn_date,
                  row.narration ?? "",
                  row.debit_account,
                  row.credit_account,
                  row.base_amount,
                  row.maker_name,
                  row.status,
                ]),
              )
            }
          />
        </>
      }
    >
        {(entries) => (
          <>
            <FormError message={error} />

            {/*
              The bar appears only once something is selected, so the table
              reads normally until there is a bulk action to take. Editing is
              per-entry by nature — each has its own accounts and amount — so
              it opens the one selected rather than pretending to amend many.
            */}
            {chosen.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 mb-3 rounded-lg border border-line bg-[#fafcfc] px-3 py-2">
                <span className="font-semibold">
                  {chosen.length} selected
                  {chosen.length !== chosenAmendable.length
                    ? ` · ${chosenAmendable.length} can be amended`
                    : ""}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  className="btn-secondary !py-1 !px-2"
                  disabled={chosenAmendable.length !== 1 || busy !== null}
                  title={
                    chosenAmendable.length === 1
                      ? "Edit the selected entry"
                      : "Select exactly one entry to edit — an entry's accounts and amount are its own"
                  }
                  onClick={() => void openEdit(chosenAmendable[0])}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-danger !py-1 !px-2"
                  disabled={chosenAmendable.length === 0 || busy !== null}
                  title={
                    chosenAmendable.length > 0
                      ? "Discard the selected entries"
                      : "None of the selected entries can be deleted"
                  }
                  onClick={() => setDeleting(chosenAmendable)}
                >
                  {busy === "bulk" ? "Deleting…" : `Delete ${chosenAmendable.length}`}
                </button>
                <button
                  type="button"
                  className="btn-secondary !py-1 !px-2"
                  onClick={() => setSelected(new Set())}
                >
                  Clear
                </button>
              </div>
            ) : null}

            {allAmendable.length > 0 ? (
              <label className="muted flex items-center gap-2 mb-2 no-print">
                <input
                  type="checkbox"
                  checked={allChosen}
                  onChange={() =>
                    setSelected(allChosen ? new Set() : new Set(allAmendable.map((row) => row.id)))
                  }
                />
                Select all {allAmendable.length} entr{allAmendable.length === 1 ? "y" : "ies"} you
                can amend
              </label>
            ) : null}

            <DataTable
              columns={columns}
              rows={entries}
              rowKey={(row) => row.id}
              empty="No journal entries yet."
            />
          </>
        )}
      </Panel>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />

      {/* Keyed on the journal so opening a different entry reseeds the form. */}
      {editing || creating ? (
        <JournalModal
          key={editing?.id ?? "new"}
          open
          editing={editing}
          accounts={accounts}
          portfolios={portfolios}
          onClose={() => {
            setEditing(null);
            setCreating(false);
          }}
          onSaved={() => {
            state.reload();
            onChanged();
          }}
        />
      ) : null}

      <JournalDetailModal
        key={viewing ? `${viewing.id}-${viewing.mode}` : "no-journal"}
        journalId={viewing?.id ?? null}
        initialMode={viewing?.mode}
        onClose={() => setViewing(null)}
        onChanged={() => {
          state.reload();
          onChanged();
        }}
        onEdit={(journal) => {
          setViewing(null);
          setEditing(journal);
        }}
      />

      <Modal
        open={deleting.length > 0}
        onClose={() => setDeleting([])}
        title={
          deleting.length === 1
            ? `Delete ${deleting[0].reference}?`
            : `Delete ${deleting.length} journal entries?`
        }
        description="None of these have been posted, so discarding them leaves no trace in the ledger. The audit trail keeps a record that each was raised and discarded."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleting([])}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busy !== null}
              onClick={() => {
                const targets = deleting;
                setDeleting([]);
                void deleteChosen(targets);
              }}
            >
              {deleting.length === 1 ? "Delete entry" : `Delete ${deleting.length} entries`}
            </button>
          </>
        }
      >
        <ul className="m-0 pl-4">
          {deleting.map((entry) => (
            <li key={entry.id}>
              <b>{entry.reference}</b> · {amountLabel(entry.amount, entry.currency)} · Dr{" "}
              {accountLabel(accounts, entry.debit_account)} / Cr{" "}
              {accountLabel(accounts, entry.credit_account)}
              {entry.narration ? ` — ${entry.narration}` : ""}
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

function summariseBilling(rows: Array<{ amount: number; paid: number; status: string }>) {
  return rows.reduce(
    (acc, row) => {
      acc.billed += row.amount;
      acc.paid += row.paid;
      const owed = Math.max(0, row.amount - row.paid);
      acc.outstanding += owed;
      if (owed > 0) acc.openCount += 1;
      return acc;
    },
    { billed: 0, paid: 0, outstanding: 0, openCount: 0 },
  );
}

/* ---------------- Modals ---------------- */

function InvoiceModal({
  open,
  incomeAccounts,
  onClose,
  onSaved,
}: {
  open: boolean;
  incomeAccounts: LedgerAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [number, setNumber] = useState("");
  const [customer, setCustomer] = useState("");
  const [kind, setKind] = useState("");
  const [income, setIncome] = useState(incomeAccounts[0]?.code ?? "");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      await createInvoice({
        number: number || undefined,
        customer,
        kind: kind || undefined,
        income_account: income || undefined,
        currency,
        amount: Number(amount) || 0,
        due_date: dueDate || undefined,
        description: description || undefined,
      });
      setNumber("");
      setCustomer("");
      setAmount("");
      setDescription("");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the invoice");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Invoice"
      description="Raising an invoice accrues income against Accounts Receivable."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || !customer.trim() || !(Number(amount) > 0)}
          >
            {pending ? "Saving…" : "Save Invoice"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Invoice number" hint="Left blank, one is generated.">
          <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="INV-2026-085" />
        </Field>
        <Field label="Customer / Client">
          <Input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Ulesson Ltd" />
        </Field>
        <Field label="Type">
          <Input value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Rent / Management Fee" />
        </Field>
        <Field label="Income account">
          <Select value={income} onChange={(e) => setIncome(e.target.value)}>
            {incomeAccounts.length === 0 ? <option value="">No income accounts</option> : null}
            {incomeAccounts.map((account) => (
              <option key={account.code} value={account.code}>
                {account.code} · {account.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Amount">
          <AmountInput value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        </Field>
        <Field label="Due date">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Description" full>
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function BillModal({
  open,
  expenseAccounts,
  onClose,
  onSaved,
}: {
  open: boolean;
  expenseAccounts: LedgerAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [number, setNumber] = useState("");
  const [supplier, setSupplier] = useState("");
  const [category, setCategory] = useState("");
  const [expense, setExpense] = useState(expenseAccounts[0]?.code ?? "");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // disabled={pending} on the button below still leaves a gap between a
  // click and the re-render that actually disables it — wide enough for a
  // fast double-click to fire onSubmit twice, which is exactly how a bill
  // gets double-posted. A ref updates the instant this runs, no render
  // needed, so the second call sees it and bails before calling createBill.
  const submitting = useRef(false);

  async function onSubmit() {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    setPending(true);
    try {
      await createBill({
        number: number || undefined,
        supplier,
        category: category || undefined,
        expense_account: expense || undefined,
        currency,
        amount: Number(amount) || 0,
        due_date: dueDate || undefined,
        description: description || undefined,
      });
      setNumber("");
      setSupplier("");
      setAmount("");
      setDescription("");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not enter the bill");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Enter Bill"
      description="Entering a bill accrues the expense against Payables."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || !supplier.trim() || !(Number(amount) > 0)}
          >
            {pending ? "Saving…" : "Save Bill"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Bill number" hint="Left blank, one is generated.">
          <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="BILL-2026-045" />
        </Field>
        <Field label="Supplier">
          <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Property Manager" />
        </Field>
        <Field label="Category">
          <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Property Management" />
        </Field>
        <Field label="Expense account">
          <Select value={expense} onChange={(e) => setExpense(e.target.value)}>
            {expenseAccounts.length === 0 ? <option value="">No expense accounts</option> : null}
            {expenseAccounts.map((account) => (
              <option key={account.code} value={account.code}>
                {account.code} · {account.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Amount">
          <AmountInput value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        </Field>
        <Field label="Due date">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <Field label="Description" full>
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function PaymentModal({
  target,
  kind,
  cashAccounts,
  onClose,
  onSaved,
}: {
  target: Invoice | Bill | null;
  kind: "invoice" | "bill";
  cashAccounts: LedgerAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const outstanding = target ? Math.max(0, target.amount - target.paid) : 0;
  const [amount, setAmount] = useState("");
  const [bankAccount, setBankAccount] = useState(cashAccounts[0]?.code ?? "1000");
  const [paymentDate, setPaymentDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit() {
    if (!target) return;
    setError(null);
    setPending(true);
    try {
      const payload = {
        amount: Number(amount) || 0,
        bank_account: bankAccount || undefined,
        payment_date: paymentDate || undefined,
      };
      if (kind === "invoice") {
        await receiveInvoicePayment(target.id, payload);
      } else {
        await payBill(target.id, payload);
      }
      setAmount("");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not record the payment");
    } finally {
      setPending(false);
    }
  }

  const label = kind === "invoice" ? "Receive Payment" : "Pay Bill";
  const reference =
    target && "customer" in target ? target.number : target ? (target as Bill).number : "";

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={label}
      description={
        target
          ? `${reference} · outstanding ${amountLabel(outstanding, target.currency)}`
          : undefined
      }
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || !(Number(amount) > 0)}
          >
            {pending ? "Saving…" : label}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Amount" hint={target ? `Up to ${amountLabel(outstanding, target.currency)}` : undefined}>
          <AmountInput value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
        </Field>
        <Field label={kind === "invoice" ? "Deposit account" : "Pay from account"}>
          <Select value={bankAccount} onChange={(e) => setBankAccount(e.target.value)}>
            {cashAccounts.map((account) => (
              <option key={account.code} value={account.code}>
                {account.code} · {account.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Payment date">
          <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}
