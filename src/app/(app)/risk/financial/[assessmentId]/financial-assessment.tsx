"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  reviewFinancialRisk,
  submitFinancialRisk,
  financialEvidenceURL,
  removeFinancialEvidence,
  updateFinancialChecks,
  uploadFinancialEvidence,
  updateFinancialFigures,
} from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh } from "@/lib/format";
import type { FinancialCheck, FinancialRatios, FinancialRiskView } from "@/lib/types";

/**
 * One financial risk assessment.
 *
 * Two of the ten checks are decided by the figures rather than by hand —
 * whether the source of funds is proportionate to turnover, and whether the
 * business is a going concern — so they are shown but never editable. A
 * single critical failure condemns the file; a couple of lesser ones qualify
 * it. Nothing reads as satisfactory while an item is still blank.
 */

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
};

const RESULT_TONES: Record<string, PillTone> = {
  SATISFACTORY: "green",
  QUALIFIED: "amber",
  UNSATISFACTORY: "red",
};

const FIGURE_FIELDS = [
  ["turnover", "Turnover"],
  ["prior_year_turnover", "Prior-year turnover"],
  ["net_assets", "Net assets"],
  ["liquid_assets", "Liquid assets"],
  ["total_debt", "Total debt"],
  ["equity", "Equity"],
  ["current_assets", "Current assets"],
  ["current_liabilities", "Current liabilities"],
  ["placement_amount_ref", "Placement being assessed"],
] as const;

export function FinancialAssessment({ assessment }: { assessment: FinancialRiskView }) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canAssess = can(PERMISSIONS.financialRiskAssess);
  const canReview = can(PERMISSIONS.financialRiskReview);
  const editable = assessment.status === "DRAFT" || assessment.status === "REJECTED";

  function report(text: string) {
    setMessage(text);
    setError(null);
    router.refresh();
  }

  function fail(cause: unknown, fallback: string) {
    setError(cause instanceof ApiError ? cause.message : fallback);
    setMessage(null);
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Result"
          value={
            assessment.result ? (
              <Pill tone={RESULT_TONES[assessment.result] ?? "grey"}>{assessment.result}</Pill>
            ) : (
              "No verdict yet"
            )
          }
          hint={assessment.status.replace(/_/g, " ").toLowerCase()}
        />
        <KpiCard
          label="Financial rating"
          value={
            <Pill tone={RATING_TONES[assessment.rating] ?? "grey"}>{assessment.rating}</Pill>
          }
          hint="Half of the client's overall rating; Compliance sets the other half"
        />
        <KpiCard
          label="Assessed capacity"
          value={formatKsh(assessment.ratios.assessed_capacity)}
          hint="The most this client can place on these accounts"
          tone={assessment.exceeded ? "negative" : "neutral"}
        />
        <KpiCard
          label="Valid until"
          value={assessment.valid_until ? formatDate(assessment.valid_until) : "—"}
          hint={
            assessment.reviewed_at
              ? `Reviewed ${formatDate(assessment.reviewed_at)}`
              : "Set when the Finance Manager approves it"
          }
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      {assessment.reasons.length ? (
        <Card title="What is holding the result down">
          <ul className="m-0 pl-4">
            {assessment.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <FiguresPanel
        assessment={assessment}
        editable={editable && canAssess}
        onSaved={report}
        onFailed={fail}
      />

      <RatiosPanel ratios={assessment.ratios} />

      <ChecklistPanel
        assessment={assessment}
        editable={editable && canAssess}
        onSaved={report}
        onFailed={fail}
      />

      {canAssess && editable ? (
        <Card title="Submit for review">
          <p className="muted mb-3">
            Every item has to be answered and the critical ones evidenced. The Finance Manager
            reviews it next.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              try {
                const view = await submitFinancialRisk(assessment.id);
                report(`Submitted as ${view.result || "unrated"} for review.`);
              } catch (cause) {
                fail(cause, "The assessment could not be submitted");
              }
            }}
          >
            Submit
          </button>
        </Card>
      ) : null}

      {canReview && assessment.status === "SUBMITTED" ? (
        <ReviewPanel assessmentID={assessment.id} onSaved={report} onFailed={fail} />
      ) : null}
    </>
  );
}

function FiguresPanel({
  assessment,
  editable,
  onSaved,
  onFailed,
}: {
  assessment: FinancialRiskView;
  editable: boolean;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      FIGURE_FIELDS.map(([key]) => [key, String((assessment[key] as number) ?? 0)]),
    ),
  );
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const payload = Object.fromEntries(
        FIGURE_FIELDS.map(([key]) => [key, values[key] === "" ? null : Number(values[key])]),
      );
      await updateFinancialFigures(assessment.id, payload);
      onSaved("The figures are saved, and the ratios and auto-marked checks recomputed.");
    } catch (cause) {
      onFailed(cause, "The figures could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      title="Figures from the accounts"
      action={
        editable ? (
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save figures"}
          </button>
        ) : null
      }
    >
      <p className="muted mb-3">
        Period {formatDate(assessment.period_from)} to {formatDate(assessment.period_to)}, in{" "}
        {assessment.currency || "KES"}.
      </p>
      <FormGrid>
        {FIGURE_FIELDS.map(([key, label]) => (
          <Field key={key} label={label}>
            {editable ? (
              <AmountInput
                value={values[key]}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [key]: event.target.value }))
                }
              />
            ) : (
              <p className="m-0">{formatKsh(assessment[key] as number)}</p>
            )}
          </Field>
        ))}
      </FormGrid>
    </Card>
  );
}

function RatiosPanel({ ratios }: { ratios: FinancialRatios }) {
  const rows: Array<{ label: string; value: string; limit: string; ok: boolean }> = [
    {
      label: "Placement to turnover",
      value: `${(ratios.placement_to_turnover * 100).toFixed(1)}%`,
      limit: `at most ${(ratios.placement_to_turnover_max * 100).toFixed(0)}%`,
      ok: ratios.placement_to_turnover <= ratios.placement_to_turnover_max,
    },
    {
      label: "Placement to liquid assets",
      value: `${(ratios.placement_to_liquid_assets * 100).toFixed(1)}%`,
      limit: `at most ${(ratios.placement_to_liquid_assets_max * 100).toFixed(0)}%`,
      ok: ratios.placement_to_liquid_assets <= ratios.placement_to_liquid_assets_max,
    },
    {
      label: "Debt to equity",
      value: ratios.debt_to_equity.toFixed(2),
      limit: `at most ${ratios.debt_to_equity_max.toFixed(2)}`,
      ok: ratios.debt_to_equity <= ratios.debt_to_equity_max,
    },
    {
      label: "Current ratio",
      value: ratios.current_ratio.toFixed(2),
      limit: `at least ${ratios.current_ratio_min.toFixed(2)}`,
      ok: ratios.current_ratio >= ratios.current_ratio_min,
    },
  ];

  return (
    <Card title="Capacity">
      <p className="muted mb-3">
        Each limit comes from the risk appetite register, not from code — change it there and this
        recomputes.
      </p>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Ratio</th>
              <th className="text-right">Measured</th>
              <th>Limit</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="text-right">{row.value}</td>
                <td className="muted">{row.limit}</td>
                <td>
                  <Pill tone={row.ok ? "green" : "red"}>{row.ok ? "Within" : "Outside"}</Pill>
                </td>
              </tr>
            ))}
            <tr>
              <td>Turnover trend</td>
              <td className="text-right">{ratios.turnover_trend_pct.toFixed(1)}%</td>
              <td className="muted">Against the prior year</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * The copy behind one checklist item.
 *
 * Submitting refuses a critical item marked PASS with nothing attached, so
 * without somewhere to put the paper the assessment cannot be finished at
 * all. An item that follows the figures has nothing to attach to and says so.
 */
function EvidenceCell({
  assessmentID,
  check,
  editable,
  onChanged,
  onFailed,
}: {
  assessmentID: string;
  check: FinancialCheck;
  editable: boolean;
  onChanged: (view: FinancialRiskView, message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  if (check.auto) {
    return <span className="muted">Follows the figures</span>;
  }

  const attached = Boolean(check.evidence_document_id);

  async function attach(file: File) {
    setBusy(true);
    try {
      const view = await uploadFinancialEvidence(assessmentID, check.key, file);
      onChanged(view, `Filed against ${check.label.toLowerCase()}.`);
    } catch (cause) {
      onFailed(cause, "The copy could not be filed");
    } finally {
      setBusy(false);
    }
  }

  async function detach() {
    setBusy(true);
    try {
      const view = await removeFinancialEvidence(assessmentID, check.key);
      onChanged(view, `Detached from ${check.label.toLowerCase()}.`);
    } catch (cause) {
      onFailed(cause, "The copy could not be detached");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {attached ? (
        <a
          className="btn-secondary no-underline !py-1 !px-2"
          href={financialEvidenceURL(assessmentID, check.key)}
          target="_blank"
          rel="noreferrer"
        >
          View
        </a>
      ) : (
        <span className={check.critical ? "text-[10px] text-negative" : "muted"}>
          {check.critical ? "Required to submit" : "None"}
        </span>
      )}
      {editable ? (
        <>
          <label className="btn-secondary !py-1 !px-2 cursor-pointer m-0">
            {busy ? "Filing…" : attached ? "Replace" : "Attach"}
            <input
              type="file"
              className="hidden"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void attach(file);
              }}
            />
          </label>
          {attached ? (
            <button
              type="button"
              className="btn-secondary !py-1 !px-2"
              disabled={busy}
              onClick={detach}
            >
              ✕
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ChecklistPanel({
  assessment,
  editable,
  onSaved,
  onFailed,
}: {
  assessment: FinancialRiskView;
  editable: boolean;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [checks, setChecks] = useState<FinancialCheck[]>(assessment.checks);
  const [saving, setSaving] = useState(false);

  function patch(key: string, changes: Partial<FinancialCheck>) {
    setChecks((rows) => rows.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  }

  async function save() {
    setSaving(true);
    try {
      await updateFinancialChecks(
        assessment.id,
        checks
          .filter((check) => !check.auto)
          .map((check) => ({ key: check.key, status: check.status, note: check.note })),
      );
      onSaved("The checklist is saved.");
    } catch (cause) {
      onFailed(cause, "The checklist could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      title="Checklist"
      action={
        editable ? (
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save checklist"}
          </button>
        ) : null
      }
    >
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Answer</th>
              <th>Note</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((check) => (
              <tr key={check.key}>
                <td>
                  <span className="font-semibold">{check.label}</span>
                  <div className="muted">
                    {check.critical ? "Critical — one failure condemns the file" : "Supporting"}
                    {check.auto ? " · follows the figures" : ""}
                  </div>
                </td>
                <td>
                  {editable && !check.auto ? (
                    <Select
                      value={check.status}
                      aria-label={check.label}
                      onChange={(event) => patch(check.key, { status: event.target.value })}
                    >
                      <option value="">Unanswered</option>
                      <option value="PASS">Pass</option>
                      <option value="FAIL">Fail</option>
                      <option value="NA">Not applicable</option>
                    </Select>
                  ) : (
                    <Pill
                      tone={
                        check.status === "PASS"
                          ? "green"
                          : check.status === "FAIL"
                            ? "red"
                            : check.status === "NA"
                              ? "blue"
                              : "grey"
                      }
                    >
                      {check.status || "Unanswered"}
                    </Pill>
                  )}
                </td>
                <td>
                  {editable && !check.auto ? (
                    <Input
                      aria-label={`${check.label} note`}
                      value={check.note ?? ""}
                      onChange={(event) => patch(check.key, { note: event.target.value })}
                    />
                  ) : (
                    <span className="muted">{check.note || "—"}</span>
                  )}
                </td>
                <td>
                  <EvidenceCell
                    assessmentID={assessment.id}
                    check={check}
                    editable={editable}
                    onChanged={(view, message) => {
                      setChecks(view.checks);
                      onSaved(message);
                    }}
                    onFailed={onFailed}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ReviewPanel({
  assessmentID,
  onSaved,
  onFailed,
}: {
  assessmentID: string;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const view = await reviewFinancialRisk(assessmentID, {
        decision,
        note: note.trim() || undefined,
      });
      onSaved(
        decision === "APPROVE"
          ? `Reviewed. The client's financial rating is ${view.rating}, valid to ${formatDate(view.valid_until)}.`
          : "Returned to the Accountant for correction.",
      );
      setNote("");
    } catch (cause) {
      onFailed(cause, "The review could not be recorded");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Review">
      <p className="muted mb-3">
        Only a reviewed assessment sets the client&apos;s financial rating. Who prepared it and who
        reviewed it are both recorded, whether or not they are the same person.
      </p>
      <FormGrid>
        <Field label="Decision">
          <Select
            value={decision}
            onChange={(event) => setDecision(event.target.value as "APPROVE" | "REJECT")}
          >
            <option value="APPROVE">Approve</option>
            <option value="REJECT">Return for correction</option>
          </Select>
        </Field>
        <Field label="Note" hint="Required when returning it.">
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </FormGrid>
      <button type="button" className="btn-primary mt-3" onClick={submit} disabled={saving}>
        {saving ? "Recording…" : "Record the review"}
      </button>
    </Card>
  );
}
