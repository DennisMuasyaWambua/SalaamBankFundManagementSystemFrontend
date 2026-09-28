"use client";

import { useEffect, useState } from "react";
import { HoldingsGrid, seedLines } from "@/components/funds/holdings-grid";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { addHoldings, finaliseValuation, startValuation } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { listCustodians } from "@/lib/api/operations";
import { formatDate } from "@/lib/format";
import {
  amount,
  figuresFor,
  instrumentRule,
  lineProblem,
  lineTouched,
  type HoldingLine,
} from "@/lib/funds/holding-maths";
import type { AssetClass, Custodian, FundValuation, FundView } from "@/lib/types";

/**
 * Keying a statement into a fund that already exists.
 *
 * The same grid the fund was opened with, because it is the same job: a
 * custodian statement arrives and is typed up row by row. Doing it a holding
 * at a time made nineteen dialogs of one sitting.
 *
 * Two things are settled before the rows: the date the statement is valued at,
 * and whether the draft starts from what the fund already holds. The second
 * matters because finalising writes the fund's AUM from the draft's holdings
 * alone — keying a whole statement starts empty, while adding a deposit or two
 * to a position already recorded carries it forward first.
 */
export function AddHoldingsButton({
  fund,
  draft,
  classes,
  heldNow,
  onDone,
  onFailed,
}: {
  fund: FundView;
  /** The open draft, where the fund has one. */
  draft: FundValuation | null;
  classes: AssetClass[];
  /** Holdings on the last finalised valuation — what a carry would bring in. */
  heldNow: number;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Add holdings
      </button>
      {open ? (
        <AddHoldingsDialog
          fund={fund}
          draft={draft}
          classes={classes}
          heldNow={heldNow}
          onClose={() => setOpen(false)}
          onDone={(message) => {
            setOpen(false);
            onDone(message);
          }}
          onFailed={onFailed}
        />
      ) : null}
    </>
  );
}

function AddHoldingsDialog({
  fund,
  draft,
  classes,
  heldNow,
  onClose,
  onDone,
  onFailed,
}: {
  fund: FundView;
  draft: FundValuation | null;
  classes: AssetClass[];
  heldNow: number;
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  // A draft already open is the one being worked on, so its date leads.
  const [date, setDate] = useState(draft?.valuation_date ?? today);
  const [carry, setCarry] = useState(true);
  const [finalise, setFinalise] = useState(false);
  const [lines, setLines] = useState<HoldingLine[]>(() =>
    seedLines(3, { assetClassCode: classes[0]?.code ?? "", currency: fund.base_currency }),
  );
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
      .catch(() => undefined);
  }, []);

  const kept = lines.filter(lineTouched);
  // Adding to the draft that is already open asks nothing about carrying: its
  // lines are already there.
  const continuingDraft = Boolean(draft && date === draft.valuation_date);
  const canCarry = Boolean(fund.last_valuation_on) && !continuingDraft;

  async function submit() {
    setError(null);
    setRefused([]);

    if (!date) return setError("Give the date these holdings are valued at");
    if (kept.length === 0) return setError("Key at least one security");

    const broken = kept
      .map((line) => ({ line, problem: lineProblem(line) }))
      .filter((row) => row.problem);
    if (broken.length) {
      return setError(
        `${broken[0].line.securityCode || "A holding line"} ${broken[0].problem}` +
          (broken.length > 1
            ? ` (and ${broken.length - 1} other line${broken.length > 2 ? "s" : ""})`
            : ""),
      );
    }

    setSaving(true);
    try {
      const valuation = await startValuation(fund.id, date, canCarry && carry);

      const summary = await addHoldings(
        fund.id,
        valuation.id,
        kept.map((line) => {
          const figures = figuresFor(line);
          const rule = instrumentRule(line.instrument);
          return {
            security_code: line.securityCode.trim(),
            security_name: line.securityName.trim(),
            instrument_type: line.instrument,
            asset_class_code: line.assetClassCode,
            region: line.region,
            maturity_date: line.maturity || undefined,
            profit_rate_pct: rule.perHundred ? amount(line.profitRate) : 0,
            holding: amount(line.holding),
            market_price: amount(line.marketPrice),
            // Sent only where a figure was typed over the arithmetic: the
            // server derives the rest the same way, and a market value of
            // nought means a holding written down to nothing.
            market_value: line.marketValue.trim() === "" ? undefined : figures.market,
            book_value: line.bookValue.trim() === "" ? undefined : figures.book,
            accrued_profit: line.accruedProfit.trim() === "" ? undefined : figures.accrued,
            average_cost: amount(line.averageCost),
            currency: line.currency,
            exchange_rate: amount(line.exchangeRate) || undefined,
            stated_pct_of_market_value:
              line.statedPct.trim() === "" ? undefined : amount(line.statedPct),
            counterparty: line.custodian.trim() || undefined,
          };
        }),
      );

      if (summary.errors > 0) {
        // Nothing was written, so the statement is still on screen to correct.
        setRefused(
          summary.rows
            .filter((row) => row.status === "ERROR")
            .map(
              (row) =>
                `Row ${row.row}${row.security_code ? ` (${row.security_code})` : ""} — ${(row.messages ?? []).join("; ")}`,
            ),
        );
        setError(
          `${summary.errors} line${summary.errors === 1 ? " was" : "s were"} refused, so none were recorded.`,
        );
        setSaving(false);
        return;
      }

      const on = formatDate(valuation.valuation_date);
      const notes: string[] = [];
      if (!continuingDraft && valuation.carried_forward > 0) {
        notes.push(`${valuation.carried_forward} existing holding${valuation.carried_forward === 1 ? " was" : "s were"} carried forward.`);
      }
      if (finalise) {
        try {
          await finaliseValuation(fund.id, valuation.id, 0);
          notes.push("The valuation is finalised and the fund's AUM is written back.");
        } catch (cause) {
          notes.push(
            cause instanceof ApiError
              ? `The valuation stayed a draft: ${cause.message}`
              : "The valuation stayed a draft.",
          );
        }
      } else {
        notes.push(`Finalise the valuation of ${on} to write it into the fund's AUM.`);
      }

      onDone(
        `${summary.created} securit${summary.created === 1 ? "y" : "ies"} recorded against the valuation of ${on}. ${notes.join(" ")}`,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The holdings could not be recorded");
      onFailed(cause);
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="full"
      title={`Add holdings — ${fund.code}`}
      description="The statement, row by row. A deposit or sukuk is quoted per 100 of nominal and carries the profit rate it earns; a cash account or certificate of deposit is not priced at all and is worth what was put in plus what it earned; a unit trust, equity or property holding is quoted per unit and earns a return rather than a rate."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving
              ? "Recording…"
              : `Record ${kept.length} securit${kept.length === 1 ? "y" : "ies"}`}
          </button>
        </>
      }
    >
      <FormError message={error} />

      {refused.length ? (
        <div className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 my-2">
          <strong>Nothing was recorded.</strong> Correct these lines and record again.
          <ul className="m-0 mt-1 pl-4">
            {refused.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <FormGrid>
        <Field label="Valued as at" hint="A holding cannot have matured before this date.">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>

        {canCarry ? (
          <Field
            label="What the draft starts from"
            hint={
              carry
                ? "These rows are added to the fund's current position."
                : "Only these rows count — use this when the statement is the whole position."
            }
          >
            <Select
              value={carry ? "carry" : "empty"}
              onChange={(event) => setCarry(event.target.value === "carry")}
            >
              <option value="carry">
                What the fund already holds{heldNow > 0 ? ` (${heldNow} holdings)` : ""}
              </option>
              <option value="empty">Nothing — this statement is the whole position</option>
            </Select>
          </Field>
        ) : null}

        {continuingDraft && draft ? (
          <Field label="Draft already open" hint="These rows are added to it.">
            <Input readOnly value={`Draft as at ${formatDate(draft.valuation_date)}`} />
          </Field>
        ) : null}
      </FormGrid>

      {canCarry && !carry && heldNow > 0 ? (
        <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mt-3 mb-0">
          An empty valuation records the fund as holding only these rows. Finalising it would drop
          the {heldNow} holdings valued as at {formatDate(fund.last_valuation_on)} from the
          fund&apos;s position.
        </p>
      ) : null}

      <HoldingsGrid
        title="Securities"
        description="One row per line of the statement, across both regions. Market value, book value and accrued profit follow the figures; type over any of them to match the statement, and key its own % Mkt Val so the two can be compared once every line is in."
        lines={lines}
        setLines={setLines}
        classes={classes}
        custodians={custodians}
        currency={fund.base_currency}
        datalistID="add-holdings-custodian-register"
      >
        <Select
          aria-label="Finalise the valuation"
          className="w-auto"
          value={finalise ? "yes" : "no"}
          onChange={(event) => setFinalise(event.target.value === "yes")}
        >
          <option value="no">Leave the valuation as a draft</option>
          <option value="yes">Finalise the valuation on save</option>
        </Select>
      </HoldingsGrid>
    </Modal>
  );
}
