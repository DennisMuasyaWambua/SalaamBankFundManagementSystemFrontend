"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { correctTransaction, getDrilldown } from "@/lib/api/accounting";
import { ApiError } from "@/lib/api/http";
import { listCustodyCashAccounts } from "@/lib/api/operations";
import { dateOnly, formatDate, formatNumber } from "@/lib/format";
import type { CustodyCashAccountOption, Drilldown, DrilldownEntry } from "@/lib/types";
import { usePanelData } from "./use-panel-data";

/**
 * Drilling into a figure.
 *
 * Every total on a statement is the sum of postings that are already in the
 * ledger, so no figure here needs explaining in prose: clicking it asks the
 * server for the entries behind it and shows them. The filters compound —
 * an account and a period answer "what made up this trial balance row", a
 * client and a period answer "what moved this client's funds", the firm's fee
 * account and a client answer "what did this client earn SIBK".
 *
 * The entries come from the journal, which is what the trial balance and the
 * income statement are netted from, so what is listed always adds up to the
 * figure that was clicked.
 */

export interface DrilldownParams {
  account?: string;
  /** A figure summed across more than one account at once — "Cash by
   *  custodian"'s own total for one bank, say. Ignored once account is set. */
  accounts?: string[];
  side?: string;
  /** Narrows to one posting's own two legs — see CashStatementLine.transaction_id. */
  transaction_id?: string;
  client_id?: string;
  portfolio_id?: string;
  order_id?: string;
  type?: string;
  from?: string;
  to?: string;
}

export interface DrilldownRequest {
  title: string;
  /** The figure drilled into, restated above the entries that make it up. */
  caption?: ReactNode;
  /**
   * The arithmetic behind the figure, where the figure is one the ledger
   * does not hold outright — a profit share after its deductions, say.
   * Shown above the postings, which are then the evidence for it rather
   * than a list the reader has to do the sums on themselves.
   */
  breakdown?: ReactNode;
  params: DrilldownParams;
}

/** Holds whichever figure is currently open. */
export function useDrilldown() {
  const [request, setRequest] = useState<DrilldownRequest | null>(null);
  const close = useCallback(() => setRequest(null), []);
  return { request, open: setRequest, close };
}

/**
 * An amount that opens the postings behind it.
 *
 * A figure of nothing is left as plain text: there is no posting to show, and
 * a control that opens an empty list reads as though something went missing.
 */
export function Figure({
  value,
  onOpen,
  format = formatNumber,
  className = "",
}: {
  value: number;
  onOpen?: () => void;
  format?: (value: number) => string;
  className?: string;
}) {
  const text = value === 0 ? "—" : format(value);
  if (!onOpen || value === 0) {
    return <span className={className}>{text}</span>;
  }
  return (
    <button
      type="button"
      className={`underline decoration-dotted underline-offset-4 hover:text-[#24504a] ${className}`}
      title="Show the postings behind this figure"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      {text}
    </button>
  );
}

export function DrilldownModal({
  request,
  onClose,
}: {
  request: DrilldownRequest | null;
  onClose: () => void;
}) {
  // Where the reader has drilled to. A figure opens the first level; every
  // posting in it can be opened in turn — into the transaction it is one
  // leg of, the placement that raised it, the account on either side of it —
  // so following a figure to its origin is a walk rather than a dead end.
  const [trail, setTrail] = useState<DrilldownRequest[]>([]);
  const [opened, setOpened] = useState<DrilldownRequest | null>(null);

  // A newly opened figure starts a fresh trail. Adjusting state during the
  // render that first sees it, rather than in an effect, so the body below
  // never renders one frame against the previous figure's trail.
  if (request !== opened) {
    setOpened(request);
    setTrail(request ? [request] : []);
  }

  // Fetched once for the modal's whole lifetime, not per posting — every
  // CorrectPostingButton offers the same four accounts to redirect a
  // custody leg onto.
  const [custodyAccounts, setCustodyAccounts] = useState<CustodyCashAccountOption[]>([]);
  useEffect(() => {
    if (!request) return;
    listCustodyCashAccounts()
      .then((rows) => setCustodyAccounts(rows ?? []))
      .catch(() => undefined);
  }, [request]);

  const current = trail[trail.length - 1] ?? request;

  return (
    <Modal
      open={request !== null}
      onClose={onClose}
      size="full"
      title={current?.title ?? "Behind this figure"}
      description="Every posting the figure is the sum of, newest first. Open any posting to follow it further back."
      footer={
        <div className="flex items-center gap-2">
          {trail.length > 1 ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setTrail((steps) => steps.slice(0, -1))}
            >
              ← Back
            </button>
          ) : null}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      {trail.length > 1 ? (
        <nav className="muted mb-3 flex flex-wrap items-center gap-1">
          {trail.map((step, index) => (
            <span key={`${step.title}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <span aria-hidden>›</span> : null}
              {index === trail.length - 1 ? (
                <span className="font-semibold">{step.title}</span>
              ) : (
                <button
                  type="button"
                  className="underline decoration-dotted underline-offset-4"
                  onClick={() => setTrail((steps) => steps.slice(0, index + 1))}
                >
                  {step.title}
                </button>
              )}
            </span>
          ))}
        </nav>
      ) : null}

      {current ? (
        <DrilldownBody
          key={JSON.stringify(current.params)}
          request={current}
          custodyAccounts={custodyAccounts}
          onDrill={(next) => setTrail((steps) => [...steps, next])}
        />
      ) : null}
    </Modal>
  );
}

/** One posting with the balance as it stood once that posting was made. */
interface DrilldownRow extends DrilldownEntry {
  balance: number;
}

/**
 * Fixes a posted figure without rewriting it.
 *
 * Opens onto the one posting it was clicked from, pre-filled with what is
 * already on record so an unchanged field stays unchanged — only what is
 * actually typed over moves. Submitting reverses the original (a linked
 * contra entry, never an edit in place) and captures its replacement
 * pending a checker other than whoever requested this, the same separation
 * an ordinary capture already carries. The two postings this leaves behind
 * are shown back so the reversal's own reference is on hand if it is ever
 * asked after.
 */
function CorrectPostingButton({
  row,
  custodyAccounts,
  onCorrected,
}: {
  row: DrilldownRow;
  custodyAccounts: CustodyCashAccountOption[];
  onCorrected: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(row.amount));
  const [txnDate, setTxnDate] = useState(dateOnly(row.date));
  const [narration, setNarration] = useState(row.narrative || "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ reversalRef: string; replacementRef: string } | null>(null);

  if (!row.transaction_id) return null;

  // Which side of this posting is which — the correction moves the amount,
  // never which accounts it runs between, so showing both here (not just
  // the one this row happens to be the leg of) is what tells a reader
  // whether they are about to correct the custody account they meant to.
  const [debitCode, debitName, creditCode, creditName] =
    row.side === "DEBIT"
      ? [row.account_code, row.account_name, row.contra_account_code, row.contra_account_name]
      : [row.contra_account_code, row.contra_account_name, row.account_code, row.account_name];

  // Whichever side is a custody cash account is the one a correction may
  // redirect — never the asset, income or client-funds side a posting also
  // carries, which the server refuses the same way if asked to move it.
  const isCustody = (code: string | undefined) =>
    Boolean(code) && custodyAccounts.some((option) => option.code === code);
  const custodySide: "debit" | "credit" | null = isCustody(debitCode)
    ? "debit"
    : isCustody(creditCode)
      ? "credit"
      : null;
  const originalCashCode = custodySide === "debit" ? debitCode : custodySide === "credit" ? creditCode : "";
  const [cashAccount, setCashAccount] = useState(originalCashCode);

  async function submit() {
    setError(null);
    const newAmount = Number(amount);
    if (!amount || Number.isNaN(newAmount) || newAmount <= 0) {
      return setError("Enter a valid amount");
    }
    const changedAmount = newAmount !== row.amount;
    const changedDate = txnDate !== dateOnly(row.date);
    const changedNarration = narration.trim() !== (row.narrative || "");
    const changedCashAccount = custodySide !== null && cashAccount !== originalCashCode;
    if (!changedAmount && !changedDate && !changedNarration && !changedCashAccount) {
      return setError("Change the amount, date, narration, or custody account before correcting");
    }

    setSaving(true);
    try {
      const result = await correctTransaction(row.transaction_id, {
        amount: changedAmount ? newAmount : undefined,
        txn_date: changedDate ? txnDate : undefined,
        narration: changedNarration ? narration.trim() : undefined,
        cash_account: changedCashAccount ? cashAccount : undefined,
        reason: reason.trim() || undefined,
      });
      setDone({
        reversalRef: result.reversal.reference,
        replacementRef: result.replacement.reference,
      });
      onCorrected();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not correct this posting");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="underline decoration-dotted underline-offset-4 hover:text-[#24504a] text-xs"
        title="Reverse this posting and capture its replacement, pending a checker's post"
        onClick={() => setOpen(true)}
      >
        Correct
      </button>
      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={`Correct ${row.reference || row.entry_no}`}
          description={
            done
              ? "Reversed and replaced. The replacement still needs a checker other than you to post it before it reaches the books."
              : "Reverses this posting with a linked contra entry and captures its replacement — nothing here is edited in place."
          }
          footer={
            done ? (
              <button type="button" className="btn-primary" onClick={() => setOpen(false)}>
                Close
              </button>
            ) : (
              <>
                <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                  Cancel
                </button>
                <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
                  {saving ? "Correcting…" : "Correct"}
                </button>
              </>
            )
          }
        >
          {done ? (
            <p className="m-0">
              Reversal posted as <b>{done.reversalRef}</b>; replacement captured as{" "}
              <b>{done.replacementRef}</b>, pending.
            </p>
          ) : (
            <>
              <FormError message={error} />
              <p className="muted mt-0 mb-3.5">
                Dr {custodySide === "debit" ? <b>{cashAccount}</b> : <b>{debitCode}</b>}
                {custodySide === "debit"
                  ? ` · ${custodyAccounts.find((option) => option.code === cashAccount)?.name ?? ""}`
                  : debitName
                    ? ` · ${debitName}`
                    : ""}{" "}
                / Cr {custodySide === "credit" ? <b>{cashAccount}</b> : <b>{creditCode}</b>}
                {custodySide === "credit"
                  ? ` · ${custodyAccounts.find((option) => option.code === cashAccount)?.name ?? ""}`
                  : creditName
                    ? ` · ${creditName}`
                    : ""}
              </p>
              {custodySide ? (
                <Field
                  label="Custody account"
                  full
                  hint="Redirects only this side of the posting — the asset, income, or client-funds side it also carries is left exactly as it is."
                >
                  <Select value={cashAccount} onChange={(event) => setCashAccount(event.target.value)}>
                    {custodyAccounts.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.code} · {option.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <FormGrid>
                <Field label="Amount">
                  <AmountInput value={amount} onChange={(event) => setAmount(event.target.value)} />
                </Field>
                <Field label="Date">
                  <Input type="date" value={txnDate} onChange={(event) => setTxnDate(event.target.value)} />
                </Field>
                <Field label="Narration" full>
                  <Input value={narration} onChange={(event) => setNarration(event.target.value)} />
                </Field>
                <Field label="Reason for the correction" full hint="Recorded on the reversal, for the audit trail.">
                  <Input value={reason} onChange={(event) => setReason(event.target.value)} />
                </Field>
              </FormGrid>
            </>
          )}
        </Modal>
      ) : null}
    </>
  );
}

/**
 * The running balance, accumulated oldest-first and then read back in the
 * order the entries are listed — a statement's own column, rather than a
 * total that only makes sense at the bottom. The newest row's balance is
 * therefore the net the footer states, which is the figure drilled into.
 */
function withBalances(entries: DrilldownEntry[]): DrilldownRow[] {
  const rows = new Array<DrilldownRow>(entries.length);
  let running = 0;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    running = Math.round((running + entries[index].signed) * 100) / 100;
    rows[index] = { ...entries[index], balance: running };
  }
  return rows;
}

/**
 * Loads once per request. Mounted only while the modal is open and keyed by
 * the request itself, so reopening a different figure refetches rather than
 * showing the last one's entries.
 */
function DrilldownBody({
  request,
  custodyAccounts,
  onDrill,
}: {
  request: DrilldownRequest;
  custodyAccounts: CustodyCashAccountOption[];
  onDrill: (next: DrilldownRequest) => void;
}) {
  const key = JSON.stringify(request.params);
  const load = useCallback(() => getDrilldown(request.params), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = usePanelData<Drilldown>(load);

  // The window the current level was read over, carried into any account
  // drilled from it: opening an account from a period's figure should show
  // that period, not the account's whole history.
  const { from, to } = request.params;

  /** A control that opens the next level down, or plain text with nothing
   *  behind it — an entry whose transaction is gone has no origin left. */
  const drillTo = (label: string, next: DrilldownRequest | null, title?: string) => {
    if (!next) return <span className="muted">{label}</span>;
    return (
      <button
        type="button"
        className="underline decoration-dotted underline-offset-4 hover:text-[#24504a] text-left"
        title={title}
        onClick={() => onDrill(next)}
      >
        {label}
      </button>
    );
  };

  const columns: Column<DrilldownRow>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    {
      // The entry opens the whole transaction it is one leg of: both sides
      // together, in the transaction's own currency. That is the nearest
      // thing to "where this figure came from" the ledger holds.
      header: "JE No.",
      cell: (row) =>
        drillTo(
          row.entry_no,
          row.transaction_id
            ? {
                title: `Transaction ${row.reference || row.entry_no}`,
                caption: row.narrative || undefined,
                params: { transaction_id: row.transaction_id },
              }
            : null,
          "Show both sides of this transaction",
        ),
    },
    { header: "Reference", cell: (row) => row.reference || "—" },
    {
      // An entry whose transaction has since been removed keeps its place in
      // the ledger — and so in this list — but has no movement left to name.
      header: "Type",
      cell: (row) =>
        row.txn_type ? <Pill tone="grey">{row.txn_type}</Pill> : <span className="muted">—</span>,
    },
    {
      header: "Account",
      cell: (row) =>
        drillTo(
          `${row.account_code}${row.account_name ? ` · ${row.account_name}` : ""}`,
          row.account_code
            ? {
                title: `Account ${row.account_code}${row.account_name ? ` · ${row.account_name}` : ""}`,
                params: { account: row.account_code, from, to },
              }
            : null,
          "Show every posting on this account",
        ),
    },
    {
      // Which way the money actually went. A leg on its own gives an amount
      // and one account; the account on the other side is what makes it a
      // movement — and it opens too, so the money can be followed onward.
      header: "Movement",
      cell: (row) => {
        const arrow = row.side === "DEBIT" ? "←" : "→";
        const label = row.contra_account_code
          ? `${arrow} ${row.contra_account_code}${row.contra_account_name ? ` · ${row.contra_account_name}` : ""}`
          : "—";
        return drillTo(
          label,
          row.contra_account_code
            ? {
                title: `Account ${row.contra_account_code}${row.contra_account_name ? ` · ${row.contra_account_name}` : ""}`,
                params: { account: row.contra_account_code, from, to },
              }
            : null,
          row.side === "DEBIT"
            ? "Money came from this account — show every posting on it"
            : "Money went to this account — show every posting on it",
        );
      },
    },
    { header: "Narrative", cell: (row) => row.narrative || "—" },
    {
      header: "Client",
      cell: (row) =>
        drillTo(
          row.client_name || "—",
          row.client_id
            ? {
                title: row.client_name || "Client",
                params: { client_id: row.client_id, from, to },
              }
            : null,
          "Show every posting for this client",
        ),
    },
    {
      // The placement that raised the posting in the first place — the
      // origin a figure is usually being traced back to.
      header: "Placement",
      cell: (row) =>
        drillTo(
          row.order_number || row.counterparty || "—",
          row.order_id
            ? {
                title: `Placement ${row.order_number || row.counterparty}`,
                caption: "Every posting this placement has ever caused.",
                params: { order_id: row.order_id },
              }
            : null,
          "Show every posting this placement caused",
        ),
    },
    {
      header: "Debit",
      cell: (row) => (row.side === "DEBIT" ? formatNumber(row.amount) : "—"),
      align: "right",
    },
    {
      header: "Credit",
      cell: (row) => (row.side === "CREDIT" ? formatNumber(row.amount) : "—"),
      align: "right",
    },
    {
      header: "Balance",
      cell: (row) => formatNumber(row.balance),
      align: "right",
    },
    {
      header: "",
      cell: (row) => (
        <CorrectPostingButton row={row} custodyAccounts={custodyAccounts} onCorrected={state.reload} />
      ),
      align: "right",
    },
  ];

  if (state.forbidden) return <ApiErrorPanel error={state.error} forbidden />;

  return (
    <>
      <ApiErrorPanel error={state.error} />

      {request.caption ? <p className="muted mt-0">{request.caption}</p> : null}

      {request.breakdown ? <div className="mb-3.5">{request.breakdown}</div> : null}

      {state.pending && !state.data ? (
        <p className="muted text-center py-10 m-0">Loading…</p>
      ) : state.data ? (
        <>
          {request.breakdown ? <p className="label mt-0 mb-2">The postings behind it</p> : null}
          <DataTable
            columns={columns}
            rows={withBalances(state.data.entries)}
            rowKey={(row, index) => `${row.entry_no}-${row.account_code}-${index}`}
            empty="Nothing was posted against this figure in the period."
          />

          {/*
            The totals sit against the columns they total, on the right, and
            the count stays on the left where it reads as a caption rather
            than as another figure.

            The last of them is the one that answers "and so what do these
            come to" — which of the two sides that is depends on how the
            list was narrowed, so the server says both which figure and what
            to call it (see movementOf). Debits less credits is deliberately
            not shown: both legs of every transaction are listed unless an
            account or a side was named, and netting them is then always
            nought, which is what made this footer read as though the figure
            above it had nothing to do with the postings below.
          */}
          <div className="flex flex-wrap items-end justify-between gap-3 mt-3.5 pt-3 border-t border-line">
            <span className="muted">
              {state.data.count} posting{state.data.count === 1 ? "" : "s"} ·{" "}
              {state.data.currency}
            </span>
            <div className="flex gap-6 text-right">
              <span>
                <span className="label block">Total debit</span>
                <b className="block">{formatNumber(state.data.total_debit)}</b>
              </span>
              <span>
                <span className="label block">Total credit</span>
                <b className="block">{formatNumber(state.data.total_credit)}</b>
              </span>
              <span>
                <span className="label block">{state.data.movement_label}</span>
                <b className="block">{formatNumber(state.data.movement)}</b>
              </span>
            </div>
          </div>

          {/* Not a footnote: when a list is capped, the totals printed
              directly above it are of what is listed and not of the figure
              the reader clicked to get here. Saying that quietly is how a
              drill-down comes to be trusted for a number it never had. */}
          {state.data.truncated ? (
            <p className="alert-line mt-3 mb-0 text-negative">
              <span>
                Showing the first {state.data.limit.toLocaleString()} postings only — there are
                more behind this figure. The totals above are of what is listed here, not of the
                figure this was opened from. Narrow the dates or the account to see the rest.
              </span>
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
