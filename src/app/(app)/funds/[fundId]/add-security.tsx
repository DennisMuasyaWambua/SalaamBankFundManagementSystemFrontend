"use client";

import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { startValuation } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import type { AssetClass, FundClient, FundValuation, FundView } from "@/lib/types";
import { HoldingDialog } from "./holding-dialog";

/**
 * Adding a security to a fund that is already running.
 *
 * A security is held as a line of a valuation, so one has to be open to put it
 * in. Where a draft is already open this goes straight to the security; where
 * none is, it opens one first and carries the fund's current position into it.
 *
 * That carry is the point. Finalising a valuation writes the fund's AUM from
 * the holdings of that valuation alone, so a draft opened empty and finalised
 * with one new line would restate the fund as holding nothing but that line.
 * Starting empty is offered too, because a full custodian extract is imported
 * into an empty draft and the import appends.
 */
export function AddSecurityButton({
  fund,
  draft,
  classes,
  participants,
  heldNow,
  onDone,
  onFailed,
}: {
  fund: FundView;
  /** The open draft, where the fund has one. */
  draft: FundValuation | null;
  classes: AssetClass[];
  participants: FundClient[];
  /** Holdings on the last finalised valuation — what a carry would bring in. */
  heldNow: number;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [openingValuation, setOpeningValuation] = useState(false);
  const [target, setTarget] = useState<FundValuation | null>(null);

  return (
    <>
      <button
        type="button"
        className="btn-primary"
        onClick={() => (draft ? setTarget(draft) : setOpeningValuation(true))}
      >
        ＋ Add a security
      </button>

      {openingValuation ? (
        <OpenValuationDialog
          fund={fund}
          heldNow={heldNow}
          purpose="security"
          onClose={() => setOpeningValuation(false)}
          onOpened={(valuation, note) => {
            setOpeningValuation(false);
            setTarget(valuation);
            onDone(note);
          }}
          onFailed={onFailed}
        />
      ) : null}

      {target ? (
        <HoldingDialog
          fundID={fund.id}
          fundName={`${fund.code} — ${fund.name}`}
          valuation={target}
          classes={classes}
          participants={participants}
          currency={fund.base_currency}
          onClose={() => setTarget(null)}
          onDone={(message) => {
            setTarget(null);
            // The fund's own AUM does not move until the valuation is
            // finalised, so say so rather than leave it looking done.
            onDone(
              `${message} Finalise the valuation of ${formatDate(target.valuation_date)} to write it into the fund's AUM.`,
            );
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Opening a valuation on its own, from the valuations card. It asks the same
 * question the security flow does, so a draft cannot be opened empty by
 * accident from one entry point and carried forward from the other.
 */
export function OpenValuationButton({
  fund,
  heldNow,
  onDone,
  onFailed,
}: {
  fund: FundView;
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
          purpose="valuation"
          onClose={() => setOpen(false)}
          onOpened={(_valuation, note) => {
            setOpen(false);
            onDone(note);
          }}
          onFailed={onFailed}
        />
      ) : null}
    </>
  );
}

/** The step that opens a draft to hold the security, where none is open. */
function OpenValuationDialog({
  fund,
  heldNow,
  purpose,
  onClose,
  onOpened,
  onFailed,
}: {
  fund: FundView;
  heldNow: number;
  /** Whether a security follows, which is all that differs in the wording. */
  purpose: "security" | "valuation";
  onClose: () => void;
  onOpened: (valuation: FundValuation, note: string) => void;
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
    if (!date) return setError("Give the date the holding is valued as at");

    setSaving(true);
    try {
      const started = await startValuation(fund.id, date, canCarry && carry);
      const on = formatDate(started.valuation_date);
      let note = `Draft valuation opened as at ${on}.`;
      if (started.already_open) {
        note = `A draft was already open as at ${on}; the security will be added to it.`;
      } else if (started.carried_forward > 0) {
        note = `Draft valuation opened as at ${on}, carrying ${started.carried_forward} existing holding${started.carried_forward === 1 ? "" : "s"} forward.`;
        if (started.matured_left_out > 0) {
          note += ` ${started.matured_left_out} holding${started.matured_left_out === 1 ? " that had" : "s that had"} matured by then ${started.matured_left_out === 1 ? "was" : "were"} left behind.`;
        }
      }
      onOpened(started, note);
    } catch (cause) {
      const message =
        cause instanceof ApiError ? cause.message : "The valuation could not be opened";
      setError(message);
      onFailed(cause);
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={purpose === "security" ? "Add a security" : "Open a valuation"}
      description={
        purpose === "security"
          ? `${fund.code} holds its securities as the lines of a valuation, so one has to be open to record a new holding against. Nothing is written into the fund's AUM until that valuation is finalised.`
          : `A draft takes holdings; finalising it fixes the figures and writes the fund's AUM from them.`
      }
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving
              ? "Opening…"
              : purpose === "security"
                ? "Continue to the security"
                : "Open the valuation"}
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
                ? "The new security is added to the fund's current position."
                : "Only what you record from here counts — use this when a full custodian statement is being imported."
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
