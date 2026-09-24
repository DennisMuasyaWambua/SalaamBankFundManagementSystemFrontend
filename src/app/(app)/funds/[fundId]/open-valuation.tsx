"use client";

import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { startValuation } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import type { FundView } from "@/lib/types";

/**
 * Opening a valuation on its own — to import a custodian extract into, or to
 * hold a statement keyed later.
 *
 * It asks what the draft starts from for the same reason the holdings grid
 * does: finalising writes the fund's AUM from that valuation's holdings alone,
 * so a draft opened empty and finalised would drop whatever the fund already
 * holds.
 */
export function OpenValuationButton({
  fund,
  heldNow,
  onDone,
  onFailed,
}: {
  fund: FundView;
  /** Holdings on the last finalised valuation — what a carry would bring in. */
  heldNow: number;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        Open a valuation
      </button>
      {open ? (
        <OpenValuationDialog
          fund={fund}
          heldNow={heldNow}
          onClose={() => setOpen(false)}
          onOpened={(note) => {
            setOpen(false);
            onDone(note);
          }}
          onFailed={onFailed}
        />
      ) : null}
    </>
  );
}

function OpenValuationDialog({
  fund,
  heldNow,
  onClose,
  onOpened,
  onFailed,
}: {
  fund: FundView;
  heldNow: number;
  onClose: () => void;
  onOpened: (note: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  // Nothing to carry on a fund that has never been valued; it starts empty
  // whatever is chosen, so the question is not put.
  const canCarry = Boolean(fund.last_valuation_on);
  const [carry, setCarry] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    if (!date) return setError("Give the date the holdings are valued as at");

    setSaving(true);
    try {
      const started = await startValuation(fund.id, date, canCarry && carry);
      const on = formatDate(started.valuation_date);
      let note = `Draft valuation opened as at ${on}.`;
      if (started.already_open) {
        note = `A draft was already open as at ${on}.`;
      } else if (started.carried_forward > 0) {
        note = `Draft valuation opened as at ${on}, carrying ${started.carried_forward} existing holding${started.carried_forward === 1 ? "" : "s"} forward.`;
        if (started.matured_left_out > 0) {
          note += ` ${started.matured_left_out} that had matured by then ${started.matured_left_out === 1 ? "was" : "were"} left behind.`;
        }
      }
      onOpened(note);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The valuation could not be opened");
      onFailed(cause);
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Open a valuation"
      description="A draft takes holdings; finalising it fixes the figures and writes the fund's AUM from them."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Opening…" : "Open the valuation"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Valued as at" hint="A holding cannot have matured before this date.">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>

        {canCarry ? (
          <Field
            label="What the draft starts from"
            hint={
              carry
                ? "Whatever is added joins the fund's current position."
                : "Only what is recorded from here counts — use this when a full statement follows."
            }
          >
            <Select
              value={carry ? "carry" : "empty"}
              onChange={(event) => setCarry(event.target.value === "carry")}
            >
              <option value="carry">
                What the fund already holds{heldNow > 0 ? ` (${heldNow} holdings)` : ""}
              </option>
              <option value="empty">Nothing — start the valuation empty</option>
            </Select>
          </Field>
        ) : null}
      </FormGrid>

      {canCarry && !carry ? (
        <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mt-3 mb-0">
          An empty valuation records the fund as holding only what is put into it. Finalising it
          would drop the {heldNow > 0 ? `${heldNow} holdings` : "holdings"} valued as at{" "}
          {formatDate(fund.last_valuation_on)} from the fund&apos;s position.
        </p>
      ) : null}
    </Modal>
  );
}
