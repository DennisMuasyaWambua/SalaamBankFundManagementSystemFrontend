"use client";

import { useCallback, useMemo, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import {
  createBill,
  createInvoice,
  getBankMovements,
  getBillingOverview,
  listBills,
  listInvoices,
  listTransactions,
  payBill,
  postTransaction,
  receiveInvoicePayment,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatKsh, formatNumber } from "@/lib/format";
import type {
  BankMovement,
  Bill,
  BillingOverview,
  Invoice,
  LedgerAccount,
  TransactionSummary,
} from "@/lib/types";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import { ExportBar, MetricLine, Panel } from "./panel-shell";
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
  onAddJournal,
}: {
  accounts: LedgerAccount[];
  onAddJournal: () => void;
}) {
  const { can } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);
  const load = useCallback(() => listTransactions({ type: "JOURNAL" }), []);
  const state = usePanelData<TransactionSummary[]>(load);
  const [posting, setPosting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function post(id: string) {
    setError(null);
    setPosting(id);
    try {
      await postTransaction(id);
      state.reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not post the journal");
    } finally {
      setPosting(null);
    }
  }

  const columns: Column<TransactionSummary>[] = [
    { header: "Journal", cell: (row) => row.reference },
    { header: "Date", cell: (row) => formatDate(row.txn_date) },
    { header: "Narration", cell: (row) => row.narration || "—" },
    { header: "Debit", cell: (row) => accountLabel(accounts, row.debit_account) },
    { header: "Credit", cell: (row) => accountLabel(accounts, row.credit_account) },
    { header: "Amount", align: "right", cell: (row) => amountLabel(row.amount, row.currency) },
    { header: "Prepared", cell: (row) => row.maker_name || "—" },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Action",
      cell: (row) =>
        row.status === "PENDING" ? (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={!canPost || posting === row.id}
            title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
            onClick={() => post(row.id)}
          >
            {posting === row.id ? "Posting…" : "Post"}
          </button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <Panel
      title="Journal entries"
      description="Manual adjustments and accruals. A maker captures the entry; a different person posts it to the ledger."
      state={state}
      actions={
        <>
          <button type="button" className="btn-primary" onClick={onAddJournal}>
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
      {(rows) => (
        <>
          <FormError message={error} />
          <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} empty="No journal entries yet." />
        </>
      )}
    </Panel>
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

  async function onSubmit() {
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
