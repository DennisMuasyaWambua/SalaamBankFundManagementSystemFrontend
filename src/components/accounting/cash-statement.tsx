"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { DrilldownModal, Figure, useDrilldown } from "@/app/(app)/accounting/drilldown";
import { PortfolioClientFilter } from "@/components/accounting/portfolio-client-filter";
import { AmountInput } from "@/components/ui/amount-input";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { createTransaction, listLedgerAccounts } from "@/lib/api/accounting";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { api, ApiError } from "@/lib/api/http";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney } from "@/lib/format";
import type { AccountOption, CashAccountStatement, CashStatementLine } from "@/lib/types";

export type { AccountOption };

/** Asset-side suspense — "must clear to zero at month-end" — the nearest
 *  honest home for a cash account's own unreconciled opening difference
 *  until someone works out where it truly belongs, when no breakdown is
 *  given. The same account ledger_backfill.go parks a migration's own
 *  unrecoverable cost basis in. */
const SUSPENSE_ACCOUNT = "1390";

let breakdownRowSeq = 0;
function nextBreakdownRowId() {
  breakdownRowSeq += 1;
  return `row-${breakdownRowSeq}`;
}

/**
 * Adjusts any chart-of-accounts account's own opening balance to what it
 * should read.
 *
 * The opening balance is not itself a posting — it is the running total of
 * everything already posted before the statement's own start date — so
 * there is no single transaction to reverse and recapture the way an
 * ordinary posting's EditPostingButton does. What this does instead is
 * post one or more new entries, dated at the statement's own start, for
 * just the difference — either a single plug into Suspense (the quick
 * path, when no one has yet worked out where a reconciling difference
 * truly belongs), or, once a breakdown is added, one entry per line
 * against the real accounts it belongs to, each a balanced Dr/Cr pair in
 * its own right. The lines must add up to the same total either way; what
 * changes is only which account stands on the other side. Left pending
 * for a checker to post, the same separation an ordinary capture carries.
 * Never a rewrite of whatever postings the real opening balance is made
 * of; those stay findable (and individually correctable) through the
 * opening lines this statement's own drilldown already shows.
 */
export function EditOpeningBalanceButton({
  accounts,
  defaultAccountCode,
  defaultDate,
  onAdjusted,
}: {
  accounts: AccountOption[];
  defaultAccountCode: string;
  defaultDate: string;
  onAdjusted: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Which account this adjustment is against — not fixed to wherever it
  // was opened from. A reader fixing an opening balance rarely has only
  // the one account in mind, and it need not even be a custody cash
  // account — any account in the chart can be read and adjusted the same
  // way.
  const [accountCode, setAccountCode] = useState(defaultAccountCode);
  const [accountName, setAccountName] = useState(
    accounts.find((option) => option.code === defaultAccountCode)?.name ?? "",
  );
  const [currency, setCurrency] = useState("USD");
  // Defaults to wherever the page already stood (a statement's own "from",
  // or a control account's own "as at") — but a reader landing fresh has
  // no date at all, so opening balance there always reads 0 (there is
  // nothing before an unset start) and there would be nothing to click.
  // The control stays visible either way; picking a date here is what
  // decides which day the balance is read as at.
  const [asAtDate, setAsAtDate] = useState(defaultDate);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [loadingBaseline, setLoadingBaseline] = useState(false);
  const [value, setValue] = useState("");
  // Empty means the quick path: one plug into Suspense for the whole
  // difference. Adding a row switches to posting against the real
  // accounts instead — the rows must then add up to exactly the
  // difference, checked before anything is captured.
  const [breakdown, setBreakdown] = useState<
    { id: string; code: string; side: "debit" | "credit"; amount: string }[]
  >([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string[] | null>(null);

  async function loadBaseline(code: string, date: string) {
    if (!code || !date) {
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
      setCurrency(read.currency);
      setAccountName(read.account_name);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not read the balance as at that date");
      setBaseline(null);
    } finally {
      setLoadingBaseline(false);
    }
  }

  const target = Number(value);
  const delta =
    baseline !== null && value !== "" && !Number.isNaN(target)
      ? Math.round((target - baseline) * 100) / 100
      : null;
  const raising = delta !== null && delta > 0;
  // The account's own line joins the same two totals, on the side it has
  // always held — a breakdown only ever redistributes what sits opposite
  // it, never the account's own side. Showing it as part of one Dr/Cr
  // check is what makes "does this balance" read the way an ordinary
  // journal voucher does.
  const accountSide = raising ? "debit" : "credit";
  const deltaForTotals = delta !== null ? Math.abs(delta) : 0;
  const breakdownDebitTotal = breakdown.reduce(
    (sum, row) => sum + (row.side === "debit" ? Number(row.amount) || 0 : 0),
    accountSide === "debit" ? deltaForTotals : 0,
  );
  const breakdownCreditTotal = breakdown.reduce(
    (sum, row) => sum + (row.side === "credit" ? Number(row.amount) || 0 : 0),
    accountSide === "credit" ? deltaForTotals : 0,
  );

  function addBreakdownRow() {
    setBreakdown((rows) => [
      ...rows,
      { id: nextBreakdownRowId(), code: "", side: accountSide === "debit" ? "credit" : "debit", amount: "" },
    ]);
  }
  function removeBreakdownRow(id: string) {
    setBreakdown((rows) => rows.filter((row) => row.id !== id));
  }
  function updateBreakdownRow(id: string, patch: Partial<{ code: string; side: "debit" | "credit"; amount: string }>) {
    setBreakdown((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  async function submit() {
    setError(null);
    if (!accountCode) {
      return setError("Choose an account");
    }
    if (!asAtDate) {
      return setError("Pick the date to adjust the opening balance as at");
    }
    if (baseline === null || delta === null) {
      return setError("Still reading the balance as at that date — try again in a moment");
    }
    if (delta === 0) {
      return setError("Enter a different opening balance to adjust it");
    }

    const useBreakdown = breakdown.length > 0;
    if (useBreakdown) {
      if (breakdown.some((row) => !row.code || !row.amount || Number(row.amount) <= 0)) {
        return setError("Every breakdown line needs an account and a positive amount");
      }
      if (Math.round(Math.abs(breakdownDebitTotal - breakdownCreditTotal) * 100) / 100 > 0.01) {
        return setError(
          `The breakdown does not balance — total debit ${breakdownDebitTotal.toLocaleString("en-KE")}, total credit ${breakdownCreditTotal.toLocaleString("en-KE")} ${currency}`,
        );
      }
    }

    setSaving(true);
    setError(null);
    const refs: string[] = [];
    try {
      if (useBreakdown) {
        for (const row of breakdown) {
          const amount = Math.round(Number(row.amount) * 100) / 100;
          const option = accounts.find((candidate) => candidate.code === row.code);
          const transaction = await createTransaction({
            txn_type: "JOURNAL",
            txn_date: asAtDate,
            currency,
            amount,
            debit_account: row.side === "debit" ? row.code : accountCode,
            credit_account: row.side === "debit" ? accountCode : row.code,
            narration:
              `Opening balance adjustment for ${accountName} as at ${asAtDate} — ` +
              `adjusted from ${baseline.toLocaleString("en-KE")} to ${target.toLocaleString("en-KE")} ${currency}; ` +
              `this line against ${row.code}${option ? ` · ${option.name}` : ""}` +
              `${reason.trim() ? ` — ${reason.trim()}` : ""}.`,
          });
          refs.push(transaction.reference);
        }
      } else {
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
        refs.push(transaction.reference);
      }
      setDone(refs);
      onAdjusted();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? `${cause.message}${refs.length ? ` — ${refs.length} line(s) already captured: ${refs.join(", ")}` : ""}`
          : "Could not capture this adjustment",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="underline decoration-dotted underline-offset-4 hover:text-[#24504a]"
        title="Adjust an account's own opening balance, as a plug or as a breakdown against its real accounts"
        onClick={() => {
          setAccountCode(defaultAccountCode);
          setAccountName(accounts.find((option) => option.code === defaultAccountCode)?.name ?? "");
          setAsAtDate(defaultDate);
          setBaseline(null);
          setValue("");
          setBreakdown([]);
          setReason("");
          setError(null);
          setDone(null);
          setOpen(true);
          void loadBaseline(defaultAccountCode, defaultDate);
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
              : "Posts the difference dated as at the date chosen below — the postings the current figure is made of are left exactly as they are."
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
              Adjustment captured as {done.map((ref, index) => <b key={ref}>{index ? ", " : ""}{ref}</b>)}, pending.
            </p>
          ) : (
            <>
              <FormError message={error} />
              {delta !== null && delta !== 0 && breakdown.length === 0 ? (
                <p className="muted mt-0 mb-3.5">
                  Dr <b>{raising ? accountCode : SUSPENSE_ACCOUNT}</b> ·{" "}
                  {raising ? accountName : "Suspense Account"} / Cr{" "}
                  <b>{raising ? SUSPENSE_ACCOUNT : accountCode}</b> ·{" "}
                  {raising ? "Suspense Account" : accountName}
                </p>
              ) : null}
              <FormGrid>
                <Field label="Account" full>
                  <Select
                    value={accountCode}
                    onChange={(event) => {
                      const option = accounts.find((row) => row.code === event.target.value);
                      if (!option) return;
                      setAccountCode(option.code);
                      setAccountName(option.name);
                      void loadBaseline(option.code, asAtDate);
                    }}
                  >
                    <option value="">Choose an account</option>
                    {accounts.map((option) => (
                      <option key={option.code} value={option.code}>
                        {option.code} · {option.name}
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
              </FormGrid>

              {delta !== null && delta !== 0 ? (
                <div className="mt-3.5">
                  <div className="flex items-center justify-between">
                    <p className="label m-0">
                      Breakdown (optional) — against the real accounts instead of Suspense
                    </p>
                    <button type="button" className="btn-secondary text-xs" onClick={addBreakdownRow}>
                      + Add line
                    </button>
                  </div>
                  {breakdown.length > 0 ? (
                    <>
                      {breakdown.map((row) => (
                        <div key={row.id} className="flex items-end gap-2 mt-2">
                          <div className="flex-1">
                            <Select
                              value={row.code}
                              onChange={(event) => updateBreakdownRow(row.id, { code: event.target.value })}
                            >
                              <option value="">Choose an account</option>
                              {accounts.map((option) => (
                                <option key={option.code} value={option.code}>
                                  {option.code} · {option.name}
                                </option>
                              ))}
                            </Select>
                          </div>
                          <div className="w-28">
                            <Select
                              value={row.side}
                              onChange={(event) =>
                                updateBreakdownRow(row.id, { side: event.target.value as "debit" | "credit" })
                              }
                            >
                              <option value="debit">Debit</option>
                              <option value="credit">Credit</option>
                            </Select>
                          </div>
                          <div className="w-36">
                            <AmountInput
                              value={row.amount}
                              onChange={(event) => updateBreakdownRow(row.id, { amount: event.target.value })}
                            />
                          </div>
                          <button
                            type="button"
                            className="btn-secondary text-xs"
                            onClick={() => removeBreakdownRow(row.id)}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                      <p
                        className={`mt-2 mb-0 ${
                          Math.round(Math.abs(breakdownDebitTotal - breakdownCreditTotal) * 100) / 100 > 0.01
                            ? "text-negative"
                            : "muted"
                        }`}
                      >
                        Total debit {breakdownDebitTotal.toLocaleString("en-KE")} · total credit{" "}
                        {breakdownCreditTotal.toLocaleString("en-KE")} {currency} (includes {accountCode} unchanged)
                      </p>
                    </>
                  ) : (
                    <p className="muted mt-2 mb-0">
                      Nothing added — the whole difference will be plugged into Suspense (
                      {SUSPENSE_ACCOUNT}) pending reclassification.
                    </p>
                  )}
                </div>
              ) : null}

              <FormGrid>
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

function fetchCashStatement(
  account: string,
  from: string,
  to: string,
  portfolioId = "",
  clientId = "",
) {
  return api.get<CashAccountStatement>(
    APP_ROUTES.proxy(
      BACKEND_ROUTES.accounting.cashStatements({
        account,
        from,
        to,
        portfolio_id: portfolioId,
        client_id: clientId,
      }),
    ),
  );
}

function CashAccountCard({
  initial,
  accounts,
  portfolioId,
  clientId,
  onOpenLine,
}: {
  initial: CashAccountStatement;
  accounts: AccountOption[];
  portfolioId: string;
  clientId: string;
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
      const result = await fetchCashStatement(
        statement.account_code,
        nextFrom,
        nextTo,
        portfolioId,
        clientId,
      );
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
            accounts={accounts}
            defaultAccountCode={statement.account_code}
            defaultDate={statement.from ?? ""}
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

export function CashStatements({
  statements,
  cashControlPanel,
}: {
  statements: CashAccountStatement[];
  /** Rendered as one more tab beside the custody accounts — the consolidated
   *  control account those accounts draw their cash from, read in the book's
   *  base currency rather than in any one account's own. Omit to leave this
   *  segment reachable only from its own page. */
  cashControlPanel?: ReactNode;
}) {
  // Opens on the account with the most activity, so a desk lands straight on
  // the live account rather than on, say, the house account most books never
  // post to — not the first one alphabetically, which would be arbitrary.
  const defaultCode = useMemo(() => {
    const active = [...statements].sort((a, b) => b.lines.length - a.lines.length)[0];
    return active?.account_code ?? statements[0]?.account_code ?? "";
  }, [statements]);
  const [code, setCode] = useState(defaultCode);
  // Set once a reader picks an account outside the custody tabs below — any
  // account in the chart can be read the same way, not only the four this
  // page opens on. Clearing it (by picking a tab again) goes back to the
  // tab's own, already-loaded statement rather than refetching it.
  const [customStatement, setCustomStatement] = useState<CashAccountStatement | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);
  // True once the "other account" picker, rather than one of the custody
  // tabs, is what customStatement holds — a filter change also populates
  // customStatement (see applyFilter), but that is still a tab's own
  // account, not a custom one, so the tab row has to tell the two apart.
  const [usingCustomPicker, setUsingCustomPicker] = useState(false);
  // True once the Cash Control tab, rather than one of the custody tabs or
  // the custom picker, is what is showing — it renders cashControlPanel in
  // place of a CashAccountCard rather than a statement of its own.
  const [showCashControl, setShowCashControl] = useState(false);
  // Narrowed to one portfolio or one client — see PortfolioClientFilter.
  // Once either is set, the tabs below can no longer show their own
  // already-loaded, unfiltered statement; every one of them refetches
  // narrowed, through the same path "other account" already used.
  const [portfolioId, setPortfolioId] = useState("");
  const [clientId, setClientId] = useState("");
  const active = customStatement ?? statements.find((statement) => statement.account_code === code) ?? statements[0];
  const drilldown = useDrilldown();

  // The whole chart, for the "any account" picker and for the opening-
  // balance editor's own account choice — not just the four custody cash
  // accounts this page opens on.
  const [chartAccounts, setChartAccounts] = useState<AccountOption[]>([]);
  useEffect(() => {
    listLedgerAccounts()
      .then((rows) =>
        setChartAccounts(
          (rows ?? []).filter((row) => row.level === "ACCOUNT").map((row) => ({ code: row.code, name: row.name })),
        ),
      )
      .catch(() => undefined);
  }, []);

  async function openOtherAccount(accountCode: string, nextPortfolioId = portfolioId, nextClientId = clientId) {
    setCustomError(null);
    if (!accountCode) {
      setCustomStatement(null);
      return;
    }
    try {
      setCustomStatement(await fetchCashStatement(accountCode, "", "", nextPortfolioId, nextClientId));
    } catch (cause) {
      setCustomError(cause instanceof ApiError ? cause.message : "Could not read that account's statement");
    }
  }

  // A filter change re-reads whichever account is currently shown, narrowed
  // to the new choice — the tabs' own cached statements are unfiltered, so
  // once either is set the active account always comes from a fresh read,
  // the same path "other account" already uses.
  function applyFilter(next: { portfolioId: string; clientId: string }) {
    setPortfolioId(next.portfolioId);
    setClientId(next.clientId);
    void openOtherAccount(active.account_code, next.portfolioId, next.clientId);
  }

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
      <div className="flex flex-wrap items-end justify-between gap-3 mb-3.5">
        <div className="seg" role="group" aria-label="Custody cash account">
          {statements.map((statement) => (
            <button
              key={statement.account_code}
              type="button"
              data-active={
                !showCashControl && !usingCustomPicker && statement.account_code === active.account_code
              }
              aria-pressed={
                !showCashControl && !usingCustomPicker && statement.account_code === active.account_code
              }
              onClick={() => {
                setShowCashControl(false);
                setUsingCustomPicker(false);
                setCode(statement.account_code);
                // A filter already in force applies to every tab, not just
                // the one it was set on — so a plain tab switch still has
                // to go through a fresh, narrowed read rather than the
                // tab's own cached, unfiltered figures.
                if (portfolioId || clientId) {
                  void openOtherAccount(statement.account_code);
                } else {
                  setCustomStatement(null);
                }
              }}
            >
              {statement.account_name}
              {statement.lines.length > 0 ? ` (${statement.lines.length})` : ""}
            </button>
          ))}
          {cashControlPanel ? (
            <button
              type="button"
              data-active={showCashControl}
              aria-pressed={showCashControl}
              onClick={() => setShowCashControl(true)}
            >
              Cash Control
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <PortfolioClientFilter portfolioId={portfolioId} clientId={clientId} onChange={applyFilter} />
          <Field label="Other account" hint={customError ?? undefined}>
            <Select
              value={usingCustomPicker ? customStatement?.account_code ?? "" : ""}
              onChange={(event) => {
                setShowCashControl(false);
                setUsingCustomPicker(true);
                void openOtherAccount(event.target.value);
              }}
            >
              <option value="">Choose from the whole chart…</option>
              {chartAccounts.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.code} · {option.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      {showCashControl ? (
        cashControlPanel
      ) : (
        <>
          <CashAccountCard
            key={`${active.account_code}-${portfolioId}-${clientId}`}
            initial={active}
            accounts={chartAccounts}
            portfolioId={portfolioId}
            clientId={clientId}
            onOpenLine={openLine}
          />
          <p className="muted mt-3 mb-0 no-print">
            Click any debit or credit to see where it came from — its order, portfolio and client.
          </p>
        </>
      )}
      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}
