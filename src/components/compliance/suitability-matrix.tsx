"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { setSuitabilityCell } from "@/lib/api/compliance-ops";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { SuitabilityOutcome, SuitabilityRule } from "@/lib/types";

/**
 * What a client of a given risk tolerance may be sold at all.
 *
 * Conduct of Business reg 4 asks that suitability be checked and documented
 * for every discretionary transaction, and the guide (§6) asks that the
 * rules behind it be held as data rather than code. This is that data, and
 * every pre-trade check reads it — so a cell changed here changes what the
 * desk can actually trade, which is why widening one is audited with its
 * old and new outcome rather than saved quietly.
 *
 * Shown as the grid it is rather than as a list of cells: the question a
 * reader has is "what may a Conservative client hold?", and a column of
 * eighteen rows answers that far worse than three rows of six.
 */

/** The instrument abbreviations the security master and holdings report use. */
const INSTRUMENT_LABELS: Record<string, string> = {
  CA: "Cash",
  FD: "Fixed deposit",
  UT: "Unit trust",
  SK: "Sukuk",
  EQ: "Equity",
  PR: "Property",
};

const OUTCOME_TONE: Record<SuitabilityOutcome, "green" | "amber" | "red"> = {
  PASS: "green",
  WARN: "amber",
  BLOCK: "red",
};

const OUTCOMES: SuitabilityOutcome[] = ["PASS", "WARN", "BLOCK"];

export function SuitabilityMatrixCard({ rules }: { rules: SuitabilityRule[] }) {
  const { can } = useAuth();
  const router = useRouter();
  const [editing, setEditing] = useState<SuitabilityRule | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.suitabilityMatrixWrite);
  const cells = rules ?? [];

  // Rows and columns come from the data rather than from a hardcoded list,
  // so a tolerance or an instrument type added on the Go side appears here
  // without this screen needing to know about it.
  const tolerances = [...new Set(cells.map((cell) => cell.risk_tolerance))].sort();
  const instruments = [...new Set(cells.map((cell) => cell.instrument_type))].sort();

  const cellAt = (tolerance: string, instrument: string) =>
    cells.find(
      (cell) => cell.risk_tolerance === tolerance && cell.instrument_type === instrument,
    );

  return (
    <>
      <Card
        title="Suitability matrix"
        action={<span className="muted">Conduct of Business reg 4</span>}
      >
        <p className="muted mt-0">
          What a client of each risk tolerance may be sold. Every pre-trade check reads this grid:{" "}
          <Pill tone="green">Pass</Pill> permits the trade, <Pill tone="amber">Warn</Pill> lets it
          through with the warning recorded against the check, and <Pill tone="red">Block</Pill>{" "}
          refuses it outright. {canWrite ? "Open a cell to change it." : null}
        </p>

        <FormSuccess message={message} />

        {cells.length === 0 ? (
          <p className="muted">No suitability rule is on file.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Risk tolerance</th>
                  {instruments.map((instrument) => (
                    <th key={instrument} className="text-center">
                      {INSTRUMENT_LABELS[instrument] ?? instrument}
                      <span className="muted block text-[10px]">{instrument}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tolerances.map((tolerance) => (
                  <tr key={tolerance}>
                    <td className="font-semibold whitespace-nowrap">{tolerance}</td>
                    {instruments.map((instrument) => {
                      const cell = cellAt(tolerance, instrument);
                      if (!cell) {
                        return (
                          <td key={instrument} className="text-center">
                            <span className="muted" title="No rule on file for this combination">
                              —
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td key={instrument} className="text-center">
                          {canWrite ? (
                            <button
                              type="button"
                              className="border-0 bg-transparent cursor-pointer p-0"
                              title={cell.notes || "Change this cell"}
                              onClick={() => {
                                setMessage(null);
                                setEditing(cell);
                              }}
                            >
                              <Pill tone={OUTCOME_TONE[cell.outcome]}>{cell.outcome}</Pill>
                            </button>
                          ) : (
                            <Pill tone={OUTCOME_TONE[cell.outcome]}>{cell.outcome}</Pill>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing ? (
        <EditCellModal
          cell={editing}
          instrumentLabel={INSTRUMENT_LABELS[editing.instrument_type] ?? editing.instrument_type}
          onClose={() => setEditing(null)}
          onSaved={(note) => {
            setEditing(null);
            setMessage(note);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function EditCellModal({
  cell,
  instrumentLabel,
  onClose,
  onSaved,
}: {
  cell: SuitabilityRule;
  instrumentLabel: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [outcome, setOutcome] = useState<SuitabilityOutcome>(cell.outcome);
  const [notes, setNotes] = useState(cell.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Loosening a cell is the direction that lets an unsuitable instrument
  // reach a client, so the screen says so before it is saved rather than
  // leaving it to the audit trail to point out afterwards.
  const loosening =
    (cell.outcome === "BLOCK" && outcome !== "BLOCK") ||
    (cell.outcome === "WARN" && outcome === "PASS");

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await setSuitabilityCell(cell.risk_tolerance, cell.instrument_type, {
        outcome,
        notes: notes.trim() || undefined,
      });
      onSaved(
        `${cell.risk_tolerance} / ${instrumentLabel} is now ${outcome}.`,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The cell could not be changed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${cell.risk_tolerance} · ${instrumentLabel}`}
      description="What a client of this risk tolerance may be sold of this instrument type. Every pre-trade check reads this cell."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn-primary" disabled={saving} onClick={save}>
            {saving ? "Saving…" : "Save cell"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <Field label="Outcome">
        <Select
          value={outcome}
          onChange={(event) => setOutcome(event.target.value as SuitabilityOutcome)}
        >
          {OUTCOMES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Notes"
        hint="Why this cell is set the way it is — read by whoever reviews the change later."
      >
        <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>

      {loosening ? (
        <p className="mt-3 mb-0">
          <Pill tone="amber">Loosening</Pill>{" "}
          <span className="muted">
            This widens what a {cell.risk_tolerance} client may be sold, from {cell.outcome} to{" "}
            {outcome}. The change is recorded against your name with both outcomes.
          </span>
        </p>
      ) : null}

      {cell.updated_by_name ? (
        <p className="muted mt-3 mb-0">
          Last changed by {cell.updated_by_name}
          {cell.updated_at ? ` on ${formatDate(cell.updated_at)}` : ""}.
        </p>
      ) : null}
    </Modal>
  );
}
