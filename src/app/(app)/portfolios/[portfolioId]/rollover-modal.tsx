"use client";

import { useEffect, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { ApiError } from "@/lib/api/http";
import { listCustodians, rolloverOrder } from "@/lib/api/operations";
import { formatMoney } from "@/lib/format";
import type { Custodian, FixedDepositOrder } from "@/lib/types";

/** What an order can be placed in — the same set the capture form offers. */
const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

/** The exact option text services/order_capture.go offers for a fixed
 *  deposit's day count — must match verbatim, since the field renders as a
 *  plain &lt;select&gt; with no value distinct from its label. */
const DAY_COUNT_OPTIONS = [
  "End – start (As specified)",
  "Inclusive (End date – start date +1)",
  "Monthly (calendar month, not anniversary)",
];

/**
 * Closes out a matured (or maturing) fixed-deposit placement and raises its
 * successor in one step: the old placement's own figures stay on the record
 * exactly as they were, and the new one starts from whatever term is agreed
 * for the next leg — which need not match the old one, since a rollover is
 * as good a moment as any to move bank, rate or tenor.
 */
export function RolloverButton({
  order,
  onDone,
}: {
  order: FixedDepositOrder;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        Roll over
      </button>
      {open ? (
        <RolloverDialog
          order={order}
          onClose={() => setOpen(false)}
          onDone={(message) => {
            setOpen(false);
            onDone(message);
          }}
        />
      ) : null}
    </>
  );
}

function RolloverDialog({
  order,
  onClose,
  onDone,
}: {
  order: FixedDepositOrder;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [instrument, setInstrument] = useState(order.instrument_id);
  const [amount, setAmount] = useState(String(order.amount));
  const [currency, setCurrency] = useState(order.currency || "USD");
  const [priceRate, setPriceRate] = useState(order.price_rate ? String(order.price_rate) : "");
  const [placementDate, setPlacementDate] = useState(
    order.maturity_date ?? new Date().toISOString().slice(0, 10),
  );
  const [maturityDate, setMaturityDate] = useState("");
  const [counterparty, setCounterparty] = useState(order.counterparty ?? "");
  const [rationale, setRationale] = useState(
    `Rollover of ${order.counterparty || order.instrument_id}`,
  );
  // Carried forward from the matured leg by default — a rollover usually
  // keeps the same day-count convention, but the desk can change it for
  // the new leg here rather than re-raising the placement from scratch.
  const [dayCount, setDayCount] = useState(order.details?.day_count ?? DAY_COUNT_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listCustodians()
      .then((rows) => {
        if (!cancelled) setCustodians((rows ?? []).filter((row) => row.active));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit() {
    setError(null);
    const parsedAmount = Number(amount.replace(/,/g, ""));
    if (!instrument.trim()) return setError("Enter the instrument or placement reference");
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return setError("Enter a valid amount");
    if (!placementDate) return setError("Give the date the new placement starts");
    if (maturityDate && maturityDate < placementDate) {
      return setError("The maturity date falls before the placement date");
    }

    setPending(true);
    try {
      const successor = await rolloverOrder(order.id, {
        instrument_id: instrument.trim(),
        amount: parsedAmount,
        currency,
        price_rate: Number(priceRate) || 0,
        placement_date: placementDate,
        maturity_date: maturityDate || undefined,
        counterparty: counterparty.trim() || undefined,
        rationale: rationale.trim() || undefined,
        // Every other term carries forward from the matured leg unchanged;
        // only the day count is ever offered here, so only it is merged
        // over what it already had.
        details: { ...(order.details ?? {}), day_count: dayCount },
      });
      onDone(
        `${order.counterparty || order.instrument_id} rolled over into ${successor.counterparty || successor.instrument_id}.`,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not roll over this placement");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Roll over ${order.counterparty || order.instrument_id}`}
      description={`Closes this placement — ${formatMoney(order.amount, order.currency || "USD")} at ${(order.price_rate ?? 0).toFixed(2)}% — and raises its successor. The matured placement's own record is untouched; only its status changes.`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
            {pending ? "Rolling over…" : "Roll over"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Currency" hint="What the amount below is denominated in.">
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field label={`Amount (${currency})`} hint="Defaults to the matured principal; edit to capitalise profit or roll over less.">
          <AmountInput value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>

        <Field label="Price / rate">
          <Input
            inputMode="decimal"
            value={priceRate}
            onChange={(event) => setPriceRate(event.target.value)}
          />
        </Field>

        <Field label="Instrument / placement reference" full>
          <Input value={instrument} onChange={(event) => setInstrument(event.target.value)} />
        </Field>

        <Field
          label="Custodian bank"
          hint={custodians.length ? "From the custodian register." : "No active custodians in the register yet."}
        >
          <Select value={counterparty} onChange={(event) => setCounterparty(event.target.value)}>
            <option value="">Not stated</option>
            {custodians.map((custodian) => (
              <option key={custodian.id} value={custodian.name}>
                {custodian.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Placement date"
          hint="Defaults to the old placement's maturity date — the matured placement's own profit
            is credited as of this same date, whatever it is set to."
        >
          <Input
            type="date"
            value={placementDate}
            onChange={(event) => setPlacementDate(event.target.value)}
          />
        </Field>

        <Field label="Maturity date">
          <Input
            type="date"
            value={maturityDate}
            onChange={(event) => setMaturityDate(event.target.value)}
          />
        </Field>

        <Field
          label="Day count"
          full
          hint="How the new leg's periods are carved up and its days held counted. Carried forward
            from the matured placement by default — change it here to reprice the new leg on a
            different convention without re-raising it from scratch."
        >
          <Select value={dayCount} onChange={(event) => setDayCount(event.target.value)}>
            {DAY_COUNT_OPTIONS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field label="Rationale" full>
          <Textarea rows={2} value={rationale} onChange={(event) => setRationale(event.target.value)} />
        </Field>
      </FormGrid>

      <FormError message={error} />
    </Modal>
  );
}
