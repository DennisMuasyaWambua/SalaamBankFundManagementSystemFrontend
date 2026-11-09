"use client";

import { useState } from "react";
import { Field, FormError, FormGrid, FormSuccess, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { recordSpecialFundDistribution } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney } from "@/lib/format";

/**
 * Recording what a special fund's manager actually paid over.
 *
 * Unlike a fixed deposit or a sukuk, a special fund earns on terms this firm
 * does not set, so there is no schedule to push against — only the advice
 * that lands when a distribution clears. This is the one move a special
 * fund's placement has: the amount typed in here is posted as income (net
 * of withholding, custody fee and the firm's own share), the same way every
 * other asset class's profit is, and the receivable is cleared into the
 * portfolio's cash balance in the same stroke. See
 * services.RecordSpecialFundDistribution on the Go side.
 */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SpecialFundDistributionButton({
  orderID,
  name,
  currency,
  onRecorded,
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the fund is called, for the dialog's heading. */
  name: string;
  currency: string;
  /** Called once a distribution posts, so a caller showing totals can reload. */
  onRecorded?: () => void;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!can(PERMISSIONS.ordersCreate)) return null;

  function reset() {
    setAmount("");
    setDate(today());
    setNotes("");
    setError(null);
  }

  async function submit() {
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      setError("Enter the gross amount actually distributed — it must be greater than zero.");
      return;
    }
    if (!date) {
      setError("Enter the date the distribution landed.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await recordSpecialFundDistribution(orderID, {
        amount: value,
        date,
        notes: notes.trim() || undefined,
      });
      setMessage(
        `${formatMoney(result.figures.gross_profit, currency)} gross recorded for ${date}. ` +
          `Client share ${formatMoney(result.figures.client_share, currency)}, SIBK share ${formatMoney(
            result.figures.firm_share,
            currency,
          )}.`,
      );
      reset();
      onRecorded?.();
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : "The distribution could not be recorded",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setMessage(null);
          setOpen(true);
        }}
      >
        Distribution
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Record a distribution — ${name}`}
        description="What the fund manager actually paid over. There is no schedule to check this against — only the advice."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Close
            </button>
            <button type="button" className="btn-primary" disabled={saving} onClick={submit}>
              {saving ? "Recording…" : "Record distribution"}
            </button>
          </>
        }
      >
        <FormError message={error} />
        <FormSuccess message={message} />
        <FormGrid>
          <Field label="Gross amount" hint={`In ${currency}, before withholding tax and fees.`}>
            <Input
              type="number"
              step="0.01"
              min={0}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </FormGrid>
        <Field label="Notes" hint="Optional — what the advice said, or a reference for it.">
          <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} />
        </Field>
      </Modal>
    </>
  );
}
