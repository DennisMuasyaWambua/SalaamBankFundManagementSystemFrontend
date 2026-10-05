"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  reviewAmlAssessment,
  submitAmlAssessment,
  updateAmlAssessment,
  type AmlAssessmentPayload,
} from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { AmlAssessmentView } from "@/lib/types";

/**
 * One customer AML/CFT/CPF risk assessment.
 *
 * Each factor is rated 1 low, 2 medium or 3 high. A dimension's score is the
 * weighted mean of its factors — so a factor the risk desk has weighted
 * heavily moves its dimension further — and the four dimensions added give a
 * total between 4 and 12, which falls into the band that decides the due
 * diligence the customer is taken on under.
 *
 * The weights are shown but never editable here. They are the firm's
 * calibration of its own model, set on the AML risk model screen by
 * administrators and the risk/compliance desk; an assessor who could move
 * them could make any customer score whatever suited.
 */

const LEVEL_TONES: Record<string, PillTone> = {
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
};

const STATUS_TONES: Record<string, PillTone> = {
  DRAFT: "grey",
  SUBMITTED: "blue",
  REVIEWED: "green",
  REJECTED: "red",
};

const RATING_LABELS: Record<number, string> = {
  1: "1 · Low",
  2: "2 · Medium",
  3: "3 · High",
};

const IDENTIFICATION_FIELDS = [
  ["entity_name", "Full name / entity name"],
  ["customer_type", "Customer type"],
  ["nationality", "Nationality / country of incorporation"],
  ["identity_number", "ID / passport / reg. no"],
  ["tax_number", "KRA no. / TIN"],
  ["nature_of_business", "Nature of business"],
  ["source_of_wealth", "Source of wealth / funds"],
  ["introduced_by", "Introduced by"],
] as const;

const MONITORING_FREQUENCIES = ["Annually", "Semi-annually", "Quarterly", "Monthly"];

export function AmlAssessment({ assessment }: { assessment: AmlAssessmentView }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canAssess = can(PERMISSIONS.amlRiskAssess);
  const canReview = can(PERMISSIONS.amlRiskReview);
  const editable = assessment.status === "DRAFT" && canAssess;
  const awaitingReview = assessment.status === "SUBMITTED";
  // The officer who prepared it is not the one who reviews it; the server
  // enforces this too, so the button is hidden rather than left to fail.
  const ownWork = user?.id === assessment.assessed_by_id;

  const rated = assessment.dimensions.reduce(
    (count, dimension) => count + dimension.ratings.filter((row) => row.rating > 0).length,
    0,
  );
  const total = assessment.dimensions.reduce(
    (count, dimension) => count + dimension.ratings.length,
    0,
  );
  const complete = rated === total && assessment.unrated_factors.length === 0;

  async function save(payload: AmlAssessmentPayload, done: string) {
    setBusy(true);
    try {
      await updateAmlAssessment(assessment.id, payload);
      setMessage(done);
      setError(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The assessment could not be saved");
      setMessage(null);
    } finally {
      setBusy(false);
    }
  }

  async function run(action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    try {
      await action();
      setMessage(done);
      setError(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : failed);
      setMessage(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <FormError message={error} />
      <FormSuccess message={message} />

      <Grid cols={4}>
        <KpiCard
          label="Total score"
          value={assessment.total_score ? assessment.total_score.toFixed(2) : "—"}
          hint={`${rated} of ${total} factor(s) rated · scale 4–12`}
        />
        <KpiCard
          label="Risk level"
          value={assessment.risk_level || "Not yet scored"}
          tone={assessment.risk_level === "LOW" ? "positive" : undefined}
          hint={assessment.due_diligence || "Rate every factor to place the customer in a band"}
        />
        <KpiCard
          label="Assessed by"
          value={assessment.assessed_by || "—"}
          hint={`${formatDate(assessment.assessment_date)} · ${assessment.institution_name}`}
        />
        <KpiCard
          label="Status"
          value={assessment.status}
          hint={
            assessment.reviewed_at
              ? `${assessment.reviewed_by_name}${
                  assessment.reviewer_designation ? ` (${assessment.reviewer_designation})` : ""
                } on ${formatDate(assessment.reviewed_at)}`
              : awaitingReview
                ? "Waiting on a second pair of eyes"
                : "Being prepared"
          }
        />
      </Grid>

      <IdentificationCard assessment={assessment} editable={editable} busy={busy} onSave={save} />

      <Card
        className="mt-3.5"
        title="Risk assessment dimensions"
        action={
          <span className="muted text-[11px]">
            Weights are set on the AML risk model screen, not here
          </span>
        }
      >
        <p className="muted mt-0">
          Rate every factor 1 (low), 2 (medium) or 3 (high). A dimension scores the weighted mean of
          its factors, so a factor carrying more weight pulls its dimension further; the four
          dimensions added give the total.
        </p>

        {assessment.unrated_factors.length ? (
          <p className="mt-0 text-[12px]" style={{ color: "#b45309" }}>
            Added to the grid since this assessment was opened, and not yet on it:{" "}
            {assessment.unrated_factors.map((factor) => factor.name).join(", ")}. Open a fresh
            assessment to rate against the current grid.
          </p>
        ) : null}

        <div className="flex flex-col gap-3">
          {assessment.dimensions.map((dimension) => (
            <div key={dimension.dimension} className="rounded-lg border border-line p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{dimension.name}</span>
                <span className="muted text-[12px]">
                  Score {dimension.score ? dimension.score.toFixed(4) : "—"} · weights total{" "}
                  {dimension.total_weight}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="table table-dense">
                  <thead>
                    <tr>
                      <th>Factor</th>
                      <th className="text-right" title="What this factor counts for in its dimension">
                        Weight
                      </th>
                      <th className="text-right">Share</th>
                      <th>Rating</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dimension.ratings.map((row) => (
                      <RatingRow
                        key={row.id}
                        row={row}
                        totalWeight={dimension.total_weight}
                        editable={editable}
                        busy={busy}
                        onSave={save}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="mt-3.5" title="Risk scoring summary">
        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Risk dimension</th>
                <th className="text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {assessment.dimensions.map((dimension) => (
                <tr key={dimension.dimension}>
                  <td>{dimension.name}</td>
                  <td className="text-right">
                    {dimension.score ? dimension.score.toFixed(6) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total score</td>
                <td className="text-right">
                  {assessment.total_score ? assessment.total_score.toFixed(6) : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <h4 className="mb-2 mt-4 text-[12px] font-semibold">Due diligence measures</h4>
        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Risk level</th>
                <th>Total score</th>
                <th>Due diligence required</th>
              </tr>
            </thead>
            <tbody>
              {assessment.bands.map((band) => {
                const here = band.level === assessment.risk_level;
                return (
                  <tr key={band.level} className={here ? "font-semibold" : undefined}>
                    <td>
                      <Pill tone={here ? (LEVEL_TONES[band.level] ?? "grey") : "grey"}>
                        {band.level}
                      </Pill>
                    </td>
                    <td>{band.range}</td>
                    <td>{band.due_diligence}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <MonitoringCard assessment={assessment} editable={editable} busy={busy} onSave={save} />

      <Card className="mt-3.5" title="Approvals">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={STATUS_TONES[assessment.status] ?? "grey"}>{assessment.status}</Pill>
          {assessment.risk_level ? (
            <Pill tone={LEVEL_TONES[assessment.risk_level] ?? "grey"}>
              {assessment.risk_level} — {assessment.due_diligence}
            </Pill>
          ) : null}
        </div>

        {assessment.review_note ? (
          <p className="muted mt-2 mb-0">{assessment.review_note}</p>
        ) : null}

        {editable ? (
          <div className="mt-3">
            <button
              type="button"
              className="btn-primary"
              disabled={busy || !complete}
              title={complete ? "" : "Every factor has to be rated first"}
              onClick={() =>
                run(
                  () => submitAmlAssessment(assessment.id),
                  "Submitted for review.",
                  "The assessment could not be submitted",
                )
              }
            >
              {busy ? "Working…" : "Submit for review"}
            </button>
            {!complete ? (
              <span className="muted ml-2 text-[12px]">
                {total - rated} factor(s) still to rate.
              </span>
            ) : null}
          </div>
        ) : null}

        {awaitingReview && canReview ? (
          ownWork ? (
            <p className="muted mt-3 mb-0">
              You prepared this assessment, so someone else reviews it.
            </p>
          ) : (
            <ReviewBlock
              busy={busy}
              onDecide={(payload) =>
                run(
                  () => reviewAmlAssessment(assessment.id, payload),
                  payload.decision === "APPROVE"
                    ? "Approved. The onboarding file moves on once the financial assessment is reviewed too."
                    : "Rejected and sent back.",
                  "The decision could not be recorded",
                )
              }
            />
          )
        ) : null}
      </Card>
    </>
  );
}

/** One factor's row: its weight, its share of the dimension, and its rating. */
function RatingRow({
  row,
  totalWeight,
  editable,
  busy,
  onSave,
}: {
  row: AmlAssessmentView["dimensions"][number]["ratings"][number];
  totalWeight: number;
  editable: boolean;
  busy: boolean;
  onSave: (payload: AmlAssessmentPayload, done: string) => void;
}) {
  const [note, setNote] = useState(row.note);
  const share = totalWeight > 0 ? (row.weight / totalWeight) * 100 : 0;

  return (
    <tr>
      <td>
        <span className="font-semibold">{row.factor_name}</span>
      </td>
      <td className="text-right">{row.weight}</td>
      <td className="muted text-right">{share.toFixed(1)}%</td>
      <td>
        {editable ? (
          <Select
            className="w-auto"
            value={row.rating > 0 ? String(row.rating) : ""}
            disabled={busy}
            onChange={(event) =>
              onSave(
                {
                  ratings: [{ factor_code: row.factor_code, rating: Number(event.target.value), note }],
                },
                `${row.factor_name} rated.`,
              )
            }
          >
            <option value="">Not yet rated</option>
            {[1, 2, 3].map((value) => (
              <option key={value} value={value}>
                {RATING_LABELS[value]}
              </option>
            ))}
          </Select>
        ) : row.rating > 0 ? (
          <Pill tone={row.rating === 1 ? "green" : row.rating === 2 ? "amber" : "red"}>
            {RATING_LABELS[row.rating]}
          </Pill>
        ) : (
          <span className="muted">Not rated</span>
        )}
      </td>
      <td>
        {editable ? (
          <Input
            placeholder="Why this rating"
            value={note}
            disabled={busy || row.rating === 0}
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => {
              if (note !== row.note && row.rating > 0) {
                onSave(
                  { ratings: [{ factor_code: row.factor_code, rating: row.rating, note }] },
                  "Note saved.",
                );
              }
            }}
          />
        ) : (
          <span className="muted">{row.note || "—"}</span>
        )}
      </td>
    </tr>
  );
}

/** The template's customer identification block. */
function IdentificationCard({
  assessment,
  editable,
  busy,
  onSave,
}: {
  assessment: AmlAssessmentView;
  editable: boolean;
  busy: boolean;
  onSave: (payload: AmlAssessmentPayload, done: string) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      IDENTIFICATION_FIELDS.map(([key]) => [key, String(assessment[key] ?? "")]),
    ),
  );

  return (
    <Card
      className="mt-3.5"
      title="Customer identification"
      action={
        <Pill tone={assessment.kyc_documents_received ? "green" : "amber"}>
          KYC documents {assessment.kyc_documents_received ? "received" : "outstanding"}
        </Pill>
      }
    >
      <p className="muted mt-0">
        Taken from the client&rsquo;s own file when the assessment was opened, and kept as it stood:
        a later edit to the client record does not reach back into a document already made.
      </p>
      <FormGrid>
        {IDENTIFICATION_FIELDS.map(([key, label]) => (
          <Field key={key} label={label}>
            {editable ? (
              <Input
                value={draft[key] ?? ""}
                disabled={busy}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                onBlur={() => {
                  if (draft[key] !== String(assessment[key] ?? "")) {
                    onSave({ [key]: draft[key] } as AmlAssessmentPayload, `${label} saved.`);
                  }
                }}
              />
            ) : (
              <span className="text-[13px]">{String(assessment[key] ?? "") || "—"}</span>
            )}
          </Field>
        ))}
      </FormGrid>
    </Card>
  );
}

/** Monitoring and review, as the template records it. */
function MonitoringCard({
  assessment,
  editable,
  busy,
  onSave,
}: {
  assessment: AmlAssessmentView;
  editable: boolean;
  busy: boolean;
  onSave: (payload: AmlAssessmentPayload, done: string) => void;
}) {
  const [review, setReview] = useState(assessment.next_review_date ?? "");
  const [flags, setFlags] = useState(assessment.flags_raised);
  const [filed, setFiled] = useState(assessment.suspicious_transactions_filed);

  return (
    <Card className="mt-3.5" title="Monitoring and review">
      <FormGrid>
        <Field label="Next review date">
          {editable ? (
            <Input
              type="date"
              value={review}
              disabled={busy}
              onChange={(event) => setReview(event.target.value)}
              onBlur={() => {
                if (review !== (assessment.next_review_date ?? "")) {
                  onSave({ next_review_date: review }, "Next review date saved.");
                }
              }}
            />
          ) : (
            <span className="text-[13px]">
              {assessment.next_review_date ? formatDate(assessment.next_review_date) : "—"}
            </span>
          )}
        </Field>
        <Field label="Monitoring frequency">
          {editable ? (
            <Select
              value={assessment.monitoring_frequency}
              disabled={busy}
              onChange={(event) =>
                onSave({ monitoring_frequency: event.target.value }, "Monitoring frequency saved.")
              }
            >
              <option value="">Not set</option>
              {MONITORING_FREQUENCIES.map((frequency) => (
                <option key={frequency} value={frequency}>
                  {frequency}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-[13px]">{assessment.monitoring_frequency || "—"}</span>
          )}
        </Field>
        <Field label="Flags raised" full>
          {editable ? (
            <Textarea
              rows={2}
              value={flags}
              disabled={busy}
              onChange={(event) => setFlags(event.target.value)}
              onBlur={() => {
                if (flags !== assessment.flags_raised) {
                  onSave({ flags_raised: flags }, "Flags saved.");
                }
              }}
            />
          ) : (
            <span className="text-[13px]">{assessment.flags_raised || "None"}</span>
          )}
        </Field>
        <Field label="Suspicious transactions filed" full>
          {editable ? (
            <Textarea
              rows={2}
              value={filed}
              disabled={busy}
              onChange={(event) => setFiled(event.target.value)}
              onBlur={() => {
                if (filed !== assessment.suspicious_transactions_filed) {
                  onSave(
                    { suspicious_transactions_filed: filed },
                    "Suspicious transactions saved.",
                  );
                }
              }}
            />
          ) : (
            <span className="text-[13px]">{assessment.suspicious_transactions_filed || "None"}</span>
          )}
        </Field>
      </FormGrid>
    </Card>
  );
}

/** The reviewer's decision, with the designation the template records. */
function ReviewBlock({
  busy,
  onDecide,
}: {
  busy: boolean;
  onDecide: (payload: { decision: "APPROVE" | "REJECT"; designation: string; note: string }) => void;
}) {
  const [designation, setDesignation] = useState("");
  const [note, setNote] = useState("");

  return (
    <div className="mt-3 rounded-lg border border-line p-3">
      <FormGrid>
        <Field label="Your designation" hint="As the approvals block records it — Risk Manager, Compliance Manager.">
          <Input
            value={designation}
            onChange={(event) => setDesignation(event.target.value)}
            placeholder="Risk Manager"
          />
        </Field>
        <Field label="Note" hint="Required when sending it back.">
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </FormGrid>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={() => onDecide({ decision: "APPROVE", designation, note })}
        >
          Approve the assessment
        </button>
        <button
          type="button"
          className="btn-danger"
          disabled={busy || !note.trim()}
          title={note.trim() ? "" : "Say what is wrong with it"}
          onClick={() => onDecide({ decision: "REJECT", designation, note })}
        >
          Send it back
        </button>
      </div>
    </div>
  );
}
