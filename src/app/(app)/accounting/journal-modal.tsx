"use client";

import { useMemo, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { createJournal, updateJournal, type JournalLinePayload } from "@/lib/api/accounting";
import { ApiError } from "@/lib/api/http";
import { useMakerChecker } from "@/lib/api/settings";
import { formatNumber } from "@/lib/format";
import type { JournalView, LedgerAccount } from "@/lib/types";
import type { PortfolioOption } from "./portfolio-option";

const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

interface LineDraft {
  key: number;
  account: string;
  narrative: string;
  clientId: string;
  debit: string;
  credit: string;
}

let nextKey = 1;
const blankLine = (): LineDraft => ({
  key: nextKey++,
  account: "",
  narrative: "",
  clientId: "",
  debit: "",
  credit: "",
});

const amount = (value: string) => Math.round((Number(value) || 0) * 100) / 100;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The template's "New Journal Entry": as many lines as the adjustment needs,
 * each against any postable account and, where it is client money, tagged to
 * the client. Debits must equal credits. A journal can be kept as a draft,
 * or sent for approval — which posts it at once while maker-checker is off.
 * Posted journals are never edited; they are reversed.
 */
export function JournalModal({
  open,
  editing,
  accounts,
  portfolios,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** A draft or pending journal being corrected by its maker. */
  editing?: JournalView | null;
  accounts: LedgerAccount[];
  portfolios: PortfolioOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const makerChecker = useMakerChecker();
  const postable = useMemo(
    () =>
      accounts
        .filter((account) => account.is_active && (account.level === "ACCOUNT" || !account.level))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [accounts],
  );
  const clients = useMemo(() => {
    const seen = new Map<string, string>();
    for (const option of portfolios) {
      if (option.clientId && !seen.has(option.clientId)) seen.set(option.clientId, option.clientName);
    }
    return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [portfolios]);

  const [date, setDate] = useState(() => editing?.txn_date?.slice(0, 10) ?? today());
  const [currency, setCurrency] = useState(() => editing?.currency ?? "USD");
  const [fxRate, setFxRate] = useState(() =>
    editing && editing.currency !== "USD" ? String(editing.fx_rate) : "",
  );
  const [reference, setReference] = useState(() => editing?.reference ?? "");
  const [narration, setNarration] = useState(() => editing?.narration ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    editing && editing.journal_lines.length > 0
      ? editing.journal_lines
          // The engine adds the allocation lines itself; they are not the
          // maker's to type.
          .filter((line) => line.category !== "alloc")
          .map((line) => ({
            key: nextKey++,
            account: line.account,
            narrative: line.narrative ?? "",
            clientId: line.client_id ?? "",
            debit: line.debit ? String(line.debit) : "",
            credit: line.credit ? String(line.credit) : "",
          }))
      : [blankLine(), blankLine()],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const totalDebit = lines.reduce((sum, line) => sum + amount(line.debit), 0);
  const totalCredit = lines.reduce((sum, line) => sum + amount(line.credit), 0);
  const difference = Math.round((totalDebit - totalCredit) * 100) / 100;
  const balanced = totalDebit > 0 && difference === 0;
  const foreign = currency !== "USD";

  function update(key: number, patch: Partial<LineDraft>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function save(draft: boolean) {
    setError(null);
    const payloadLines: JournalLinePayload[] = lines
      .filter((line) => amount(line.debit) > 0 || amount(line.credit) > 0)
      .map((line) => ({
        account: line.account,
        debit: amount(line.debit),
        credit: amount(line.credit),
        client_id: line.clientId || undefined,
        narrative: line.narrative.trim() || undefined,
      }));
    if (payloadLines.length < 2) return setError("A journal needs at least two lines with an amount");
    if (payloadLines.some((line) => !line.account)) return setError("Choose an account on every line");
    if (payloadLines.some((line) => line.debit > 0 && line.credit > 0))
      return setError("A line is either a debit or a credit, not both");
    if (!balanced)
      return setError(
        `Debits and credits must balance — debits ${formatNumber(totalDebit)}, credits ${formatNumber(totalCredit)}`,
      );
    if (foreign && !(Number(fxRate) > 0))
      return setError("Enter the rate: how many USD one unit of the journal's currency is worth");

    const payload = {
      date,
      currency,
      fx_rate: foreign ? Number(fxRate) : undefined,
      reference: reference.trim() || undefined,
      narration: narration.trim() || "Manual journal",
      draft,
      lines: payloadLines,
    };
    setSaving(true);
    try {
      if (editing) await updateJournal(editing.id, payload);
      else await createJournal(payload);
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The journal could not be saved");
    } finally {
      setSaving(false);
    }
  }

  const submitLabel = editing
    ? "Save changes"
    : makerChecker
      ? "Submit for approval"
      : "Post journal";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="wide"
      title={editing ? `Edit journal ${editing.reference}` : "New Journal Entry"}
      description="Manual adjustments and accruals. Debits must equal credits. Posted journals are never edited — they are reversed."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          {!editing ? (
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => void save(true)}
            >
              Save draft
            </button>
          ) : null}
          <button
            type="button"
            className="btn-primary"
            disabled={saving}
            onClick={() => void save(editing ? editing.status === "DRAFT" : false)}
          >
            {saving ? "Saving…" : submitLabel}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Posting date">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <Field label="Currency">
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        {foreign ? (
          <Field label="FX rate to USD" hint="USD per one unit of the journal's currency.">
            <Input
              type="number"
              min="0"
              step="0.000001"
              value={fxRate}
              onChange={(event) => setFxRate(event.target.value)}
            />
          </Field>
        ) : null}
        <Field label="Reference (optional)">
          <Input value={reference} onChange={(event) => setReference(event.target.value)} />
        </Field>
        <Field label="Narration" full>
          <Input value={narration} onChange={(event) => setNarration(event.target.value)} />
        </Field>
      </FormGrid>

      <div className="overflow-auto mt-4">
        <table className="w-full">
          <thead>
            <tr>
              <th>Account</th>
              <th>Description</th>
              <th>Client</th>
              <th className="text-right">Debit</th>
              <th className="text-right">Credit</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key}>
                <td className="min-w-[240px]">
                  <Select
                    value={line.account}
                    onChange={(event) => update(line.key, { account: event.target.value })}
                  >
                    <option value="">— choose an account —</option>
                    {postable.map((account) => (
                      <option key={account.code} value={account.code}>
                        {account.code} · {account.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td>
                  <Input
                    value={line.narrative}
                    placeholder="Line description"
                    onChange={(event) => update(line.key, { narrative: event.target.value })}
                  />
                </td>
                <td className="min-w-[160px]">
                  <Select
                    value={line.clientId}
                    onChange={(event) => update(line.key, { clientId: event.target.value })}
                  >
                    <option value="">—</option>
                    {clients.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.name}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="w-[130px]">
                  <AmountInput
                    value={line.debit}
                    onChange={(event) => update(line.key, { debit: event.target.value })}
                    placeholder="0.00"
                  />
                </td>
                <td className="w-[130px]">
                  <AmountInput
                    value={line.credit}
                    onChange={(event) => update(line.key, { credit: event.target.value })}
                    placeholder="0.00"
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-2"
                    disabled={lines.length <= 2}
                    title={lines.length <= 2 ? "A journal needs at least two lines" : "Remove this line"}
                    onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-2">
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          onClick={() => setLines((current) => [...current, blankLine()])}
        >
          ＋ Add line
        </button>
        <span className="flex-1" />
        <span>
          Debit <b>{formatNumber(totalDebit)}</b> · Credit <b>{formatNumber(totalCredit)}</b>
        </span>
        {balanced ? (
          <Pill tone="green">Balanced</Pill>
        ) : (
          <Pill tone="amber">Out by {formatNumber(Math.abs(difference))}</Pill>
        )}
      </div>
      <p className="muted mt-2 mb-0">
        {makerChecker
          ? "A different person approves the journal before it reaches the ledger."
          : "Maker-checker is off: the journal posts as soon as it is submitted."}
      </p>
      <FormError message={error} />
    </Modal>
  );
}
