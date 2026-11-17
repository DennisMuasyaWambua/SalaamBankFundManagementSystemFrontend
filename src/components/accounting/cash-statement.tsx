"use client";

import { useMemo, useState } from "react";
import { DrilldownModal, Figure, useDrilldown } from "@/app/(app)/accounting/drilldown";
import { AmountInput } from "@/components/ui/amount-input";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { createTransaction } from "@/lib/api/accounting";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { api, ApiError } from "@/lib/api/http";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney } from "@/lib/format";
import type { CashAccountStatement, CashStatementLine } from "@/lib/types";

/** Asset-side suspense — "must clear to zero at month-end" — the nearest
 *  honest home for a cash account's own unreconciled opening difference
 *  until someone works out where it truly belongs. The same account
 *  ledger_backfill.go parks a migration's own unrecoverable cost basis in. */
const SUSPENSE_ACCOUNT = "1390";

/**
 * Adjusts a custody cash account's own opening balance to what it should
 * read.
 *
 * The opening balance is not itself a posting — it is the running total of
 * everything already posted before the statement's own start date — so
 * there is no single transaction to reverse and recapture the way an
 * ordinary posting's CorrectPostingButton does. What this does instead is
 * post one new entry, dated at the statement's own start, for just the
 * difference: into Suspense if the account needs crediting, out of it if
 * debiting — exactly the plug a reconciling difference gets anywhere else
 * in this ledger, left pending for a checker to post. Never a rewrite of
 * whatever postings the real opening balance is made of; those stay
 * findable (and individually correctable) through the opening lines this
 * statement's own drilldown already shows.
 */
function EditOpeningBalanceButton({
  statement,
  custodyAccounts,
  onAdjusted,
}: {
  statement: CashAccountStatement;
  custodyAccounts: CashAccountStatement[];
  onAdjusted: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Which account this adjustment is against — not fixed to the card it
  // was opened from. A reader fixing an opening balance rarely has only
  // the one account open on screen in mind, so switching here (rather
  // than having to close this, switch tabs, and reopen it there) is what
  // "select which custody account to edit" actually asks for.
  const [accountCode, setAccountCode] = useState(statement.account_code);
  const [accountName, setAccountName] = useState(statement.account_name);
  const [currency, setCurrency] = useState(statement.currency);
  // The statement's own "from", where one is already set on the page — but
  // a reader landing on the Cash segment for the first time has no date
  // range at all, so "Opening balance" there always reads 0 (there is
  // nothing before an unset start) and there would be nothing to click.
  // The control stays visible either way; picking a date here is what
  // decides which day the balance is read as at.
  const [asAtDate, setAsAtDate] = useState(statement.from ?? "");
  const [baseline, setBaseline] = useState<number | null>(statement.from ? statement.opening_balance : null);
  const [loadingBaseline, setLoadingBaseline] = useState(false);
  const [value, setValue] = useState(statement.from ? String(statement.opening_balance) : "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function loadBaseline(code: string, date: string) {
    if (!date) {
      setBaseline(null);
      setValue("");
      return;
    }
    setLoadingBaseline(true);
    setError(null);
    try {
      const read = await fetchCashStatement(code, date, date);
      setBaseline(read.opening_balance);
      setValue(String(read.opening_balance));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not read the balance as at that date");
      setBaseline(null);
    } finally {
      setLoadingBaseline(false);
    }
  }

  async function submit() {
    setError(null);
    if (!asAtDate) {
      return setError("Pick the date to adjust the opening balance as at");
    }
    if (baseline === null) {
      return setError("Still reading the balance as at that date — try again in a moment");
    }
    const target = Number(value);
    if (value === "" || Number.isNaN(target)) {
      return setError("Enter a valid amount");
    }
    const delta = Math.round((target - baseline) * 100) / 100;
    if (delta === 0) {
      return setError("Enter a different opening balance to adjust it");
    }

    setSaving(true);
    try {
      const raising = delta > 0;
      const transaction = await createTransaction({
        txn_type: "JOURNAL",
        txn_date: asAtDate,
        currency,
        amount: Math.abs(delta),
        debit_account: raising ? accountCode : SUSPENSE_ACCOUNT,
        credit_account: raising ? SUSPENSE_ACCOUNT : accountCode,
        narration:
          `Opening balance adjustment for ${accountName} as at ${asAtDate} — ` +
          `adjusted from ${baseline.toLocaleString("en-KE")} to ${target.toLocaleString("en-KE")} ${currency}; ` +
          `counter-entry parked in Suspense (${SUSPENSE_ACCOUNT}) ${reason.trim() ? `— ${reason.trim()}` : "pending reclassification"}.`,
      });
      setDone(transaction.reference);
      onAdjusted();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not capture this adjustment");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="underline decoration-dotted underline-offset-4 hover:text-[#24504a]"
        title="Adjust a custody account's own opening balance with a plug into Suspense"
        onClick={() => {
          // Seeded fresh on every open: a date-range change updates
          // `statement` in the parent without remounting this button, so a
          // value set only once at mount would go stale the moment the
          // reader picked a different "from" — and the statement may not
          // have had one at all yet.
          const date = statement.from ?? "";
          setAccountCode(statement.account_code);
          setAccountName(statement.account_name);
          setCurrency(statement.currency);
          setAsAtDate(date);
          setBaseline(date ? statement.opening_balance : null);
          setValue(date ? String(statement.opening_balance) : "");
          setReason("");
          setError(null);
          setDone(null);
          setOpen(true);
        }}
      >
        Edit
      </button>
      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title="Opening balance"
          description={
            done
              ? "Captured, pending a checker's post."
              : "Posts the difference against Suspense, dated as at the date chosen below — the postings the current figure is made of are left exactly as they are."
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
                <button
                  type="button"
                  className="btn-primary"
                  onClick={submit}
                  disabled={saving || loadingBaseline || !asAtDate}
                >
                  {saving ? "Capturing…" : "Capture adjustment"}
                </button>
              </>
            )
          }
        >
          {done ? (
            <p className="m-0">
              Adjustment captured as <b>{done}</b>, pending.
            </p>
          ) : (
            <>
              <FormError message={error} />
              {(() => {
                const target = Number(value);
                if (baseline === null || value === "" || Number.isNaN(target)) return null;
                const delta = Math.round((target - baseline) * 100) / 100;
                if (delta === 0) return null;
                const raising = delta > 0;
                const debit = raising ? accountCode : SUSPENSE_ACCOUNT;
                const debitName = raising ? accountName : "Suspense Account";
                const credit = raising ? SUSPENSE_ACCOUNT : accountCode;
                const creditName = raising ? "Suspense Account" : accountName;
                return (
                  <p className="muted mt-0 mb-3.5">
                    Dr <b>{debit}</b> · {debitName} / Cr <b>{credit}</b> · {creditName}
                  </p>
                );
              })()}
              <FormGrid>
                <Field label="Custody account" full>
                  <Select
                    value={accountCode}
                    onChange={(event) => {
                      const option = custodyAccounts.find((row) => row.account_code === event.target.value);
                      if (!option) return;
                      setAccountCode(option.account_code);
                      setAccountName(option.account_name);
                      setCurrency(option.currency);
                      void loadBaseline(option.account_code, asAtDate);
                    }}
                  >
                    {custodyAccounts.map((option) => (
                      <option key={option.account_code} value={option.account_code}>
                        {option.account_code} · {option.account_name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Opening balance as at"
                  hint={
                    !asAtDate
                      ? "Pick a date — the account's opening balance across all history is always nought, so there is nothing to adjust without one."
                      : loadingBaseline
                        ? "Reading…"
                        : baseline !== null
                          ? `Currently ${baseline.toLocaleString("en-KE")} ${currency}`
                          : undefined
                  }
                >
                  <Input
                    type="date"
                    value={asAtDate}
                    onChange={(event) => {
                      const date = event.target.value;
                      setAsAtDate(date);
                      void loadBaseline(accountCode, date);
                    }}
                  />
                </Field>
                <Field label="Should read">
                  <AmountInput
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    allowNegative
                    disabled={!asAtDate || loadingBaseline}
                  />
                </Field>
                <Field label="Reason" full hint="Recorded on the adjustment, for the audit trail.">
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
 * One custody cash account's statement — the investment universe's Cash
 * segment: an opening balance, every posting since in date order with a
 * running balance after each, and the period's totals.
 *
 * Debit and Credit read exactly as our own books post them, not flipped for
 * a reader: a deposit, a placement, and every fee is a Credit — the custody
 * cash asset falling; a liquidation and profit received are a Debit — the
 * asset rising. See CashStatementLine on the Go side.
 *
 * This is read off the general ledger, not off the simpler figure the
 * custodian-balance cards elsewhere on this page use (AUM less what has
 * been invested). The two are not always the same number: this is the
 * line-by-line record the other is only a running total of, and a gap
 * between them is exactly what Custody & Reconciliation exists to surface,
 * not a bug in either.
 */

function fetchCashStatement(account: string, from: string, to: string) {
  return api.get<CashAccountStatement>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.cashStatements({ account, from, to })),
  );
}

function CashAccountCard({
  initial,
  custodyAccounts,
  onOpenLine,
}: {
  initial: CashAccountStatement;
  custodyAccounts: CashAccountStatement[];
  onOpenLine: (line: CashStatementLine) => void;
}) {
  const [statement, setStatement] = useState(initial);
  const [from, setFrom] = useState(initial.from ?? "");
  const [to, setTo] = useState(initial.to ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const money = (value: number) => formatMoney(value, statement.currency);

  async function applyRange(nextFrom: string, nextTo: string) {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCashStatement(statement.account_code, nextFrom, nextTo);
      setStatement(result);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The statement could not be read");
    } finally {
      setLoading(false);
    }
  }

  function exportCsv() {
    downloadCsv(
      `cash-statement-${statement.account_code}.csv`,
      ["Date", "ID", "Category", "Details", "Debit", "Credit", "Balance"],
      [
        ["", "", "", "Opening balance", "", "", statement.opening_balance],
        ...statement.lines.map((line) => [
          line.date,
          line.entry_no,
          line.category,
          line.details,
          line.debit,
          line.credit,
          line.balance,
        ]),
        ["", "", "", "Total", statement.total_debit, statement.total_credit, statement.closing_balance],
      ],
    );
  }

  return (
    <Card
      title={`${statement.account_name} (${statement.currency})`}
      action={
        <div className="flex flex-wrap items-end gap-2">
          <Field label="From">
            <Input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              onBlur={() => void applyRange(from, to)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              onBlur={() => void applyRange(from, to)}
            />
          </Field>
          <button type="button" className="btn-secondary" onClick={exportCsv}>
            Excel
          </button>
        </div>
      }
    >
      <FormError message={error} />
      <div className="flex flex-wrap gap-4 mb-3 muted">
        <span>
          Opening balance <b>{money(statement.opening_balance)}</b>{" "}
          <EditOpeningBalanceButton
            statement={statement}
            custodyAccounts={custodyAccounts}
            onAdjusted={() => void applyRange(from, to)}
          />
        </span>
        <span>
          Closing balance <b>{money(statement.closing_balance)}</b>
        </span>
        {loading ? <span>Loading…</span> : null}
      </div>

      <div className="overflow-x-auto">
        <table className="table table-dense">
          <thead>
            <tr>
              <th>Date</th>
              <th>ID</th>
              <th>Category</th>
              <th>Details</th>
              <th className="text-right">Debit</th>
              <th className="text-right">Credit</th>
              <th className="text-right">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={6} className="font-semibold">
                Opening balance
              </td>
              <td className="text-right font-semibold whitespace-nowrap">
                {money(statement.opening_balance)}
              </td>
            </tr>
            {statement.lines.map((line, index) => (
              <tr key={`${line.entry_no}-${index}`}>
                <td className="whitespace-nowrap">{formatDate(line.date)}</td>
                <td className="whitespace-nowrap">{line.entry_no}</td>
                <td className="whitespace-nowrap">
                  <Pill tone="grey">{line.category}</Pill>
                </td>
                <td>{line.details}</td>
                <td className="text-right whitespace-nowrap">
                  {line.debit ? (
                    <Figure value={line.debit} format={money} onOpen={() => onOpenLine(line)} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-right whitespace-nowrap">
                  {line.credit ? (
                    <Figure value={line.credit} format={money} onOpen={() => onOpenLine(line)} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="text-right whitespace-nowrap">{money(line.balance)}</td>
              </tr>
            ))}
            {statement.lines.length === 0 ? (
              <tr>
                <td colSpan={7} className="muted text-center">
                  No postings against this account in the period.
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={4}>Total ({statement.lines.length} posting(s))</td>
              <td className="text-right whitespace-nowrap">{money(statement.total_debit)}</td>
              <td className="text-right whitespace-nowrap">{money(statement.total_credit)}</td>
              <td className="text-right whitespace-nowrap">{money(statement.closing_balance)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

export function CashStatements({ statements }: { statements: CashAccountStatement[] }) {
  // Opens on the account with the most activity, so a desk lands straight on
  // the live account rather than on, say, the house account most books never
  // post to — not the first one alphabetically, which would be arbitrary.
  const defaultCode = useMemo(() => {
    const active = [...statements].sort((a, b) => b.lines.length - a.lines.length)[0];
    return active?.account_code ?? statements[0]?.account_code ?? "";
  }, [statements]);
  const [code, setCode] = useState(defaultCode);
  const active = statements.find((statement) => statement.account_code === code) ?? statements[0];
  const drilldown = useDrilldown();

  // Follows one line straight to its origination: both legs of the exact
  // transaction it is one side of, together with whichever order, portfolio
  // and client caused them — not every posting that ever touched the
  // account, which is what filtering on the account alone would show.
  const openLine = (line: CashStatementLine) =>
    drilldown.open({
      title: `${line.category} · ${formatDate(line.date)}`,
      caption: line.details || undefined,
      params: { transaction_id: line.transaction_id },
    });

  if (!active) {
    return <p className="muted">No custody cash account is on file.</p>;
  }

  return (
    <>
      <div className="seg mb-3.5" role="group" aria-label="Custody cash account">
        {statements.map((statement) => (
          <button
            key={statement.account_code}
            type="button"
            data-active={statement.account_code === active.account_code}
            aria-pressed={statement.account_code === active.account_code}
            onClick={() => setCode(statement.account_code)}
          >
            {statement.account_name}
            {statement.lines.length > 0 ? ` (${statement.lines.length})` : ""}
          </button>
        ))}
      </div>
      <CashAccountCard
        key={active.account_code}
        initial={active}
        custodyAccounts={statements}
        onOpenLine={openLine}
      />
      <p className="muted mt-3 mb-0 no-print">
        Click any debit or credit to see where it came from — its order, portfolio and client.
      </p>
      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}
