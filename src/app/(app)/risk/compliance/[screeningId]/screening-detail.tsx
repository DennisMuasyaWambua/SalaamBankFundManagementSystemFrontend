"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  completeScreening,
  decideScreening,
  recordScreeningFindings,
  screeningEvidenceURL,
  uploadScreeningEvidence,
} from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { ScreeningSubjectFinding, ScreeningView } from "@/lib/types";

/**
 * One screening, from subject sheet to decision.
 *
 * The officer keys the subjects into the provider portal, runs the case there
 * and brings the result back here. Nothing on this screen calls the provider:
 * it is the firm's record of what a person found, which is what an examiner
 * will ask to see.
 */

const OUTCOME_TONES: Record<string, PillTone> = {
  GREEN: "green",
  GREY: "grey",
  AMBER: "amber",
  RED: "red",
};

const OUTCOMES = ["Green", "Grey", "Amber", "Red"];

export function ScreeningDetail({ screening }: { screening: ScreeningView }) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canScreen = can(PERMISSIONS.complianceRiskScreen);
  const canDecide = can(PERMISSIONS.complianceRiskDecide);
  const open = screening.status === "IN_PROGRESS";
  const flags = (screening.flags ?? "").split(",").filter(Boolean);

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
          label="Case outcome"
          value={
            screening.outcome ? (
              <Pill tone={OUTCOME_TONES[screening.outcome] ?? "grey"}>{screening.outcome}</Pill>
            ) : (
              "Not yet recorded"
            )
          }
          hint={`Score ${screening.score} · ${screening.status.replace(/_/g, " ").toLowerCase()}`}
        />
        <KpiCard
          label="Hits"
          value={
            screening.hits_sanctions +
            screening.hits_pep +
            screening.hits_adverse_media +
            screening.hits_watchlist
          }
          hint={`${screening.hits_sanctions} sanctions · ${screening.hits_pep} PEP · ${screening.hits_adverse_media} adverse media · ${screening.hits_watchlist} watchlist`}
        />
        <KpiCard
          label="Decision"
          value={screening.decision || "Undecided"}
          hint={
            screening.decided_at
              ? `Decided ${formatDate(screening.decided_at)}`
              : "Cleared, escalated or declined by Compliance"
          }
        />
        <KpiCard
          label="Valid until"
          value={screening.valid_until ? formatDate(screening.valid_until) : "—"}
          hint={
            screening.stale
              ? "Stale: the directors changed after the case was run"
              : "From the screening validity window in the risk appetite register"
          }
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      {flags.length ? (
        <Card title="Flags">
          <div className="flex gap-2 flex-wrap">
            {flags.map((flag) => (
              <Pill key={flag} tone={flag === "PORTAL_REVIEW_OPEN" ? "amber" : "red"}>
                {flag.replace(/_/g, " ")}
              </Pill>
            ))}
          </div>
        </Card>
      ) : null}

      <Card
        title="Subject sheet — what to key into the portal"
        action={
          screening.portal_url ? (
            <Link
              href={screening.portal_url}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
            >
              Open the portal
            </Link>
          ) : null
        }
      >
        <p className="muted mb-3">
          The entity and every director or beneficial owner is screened. Each row carries the
          identifiers the portal search needs, and the client reference to key against it so the
          case can be matched back to this record.
        </p>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Entity type</th>
                <th>Country</th>
                <th>Identification</th>
                <th>Tax PIN</th>
                <th>Date</th>
                <th>Client reference</th>
              </tr>
            </thead>
            <tbody>
              {screening.subject_sheet.map((row) => (
                <tr key={row.subject_id}>
                  <td>
                    <span className="font-semibold">{row.entity_name}</span>
                    <div className="muted">{row.subject_type.toLowerCase()}</div>
                  </td>
                  <td>{row.entity_type}</td>
                  <td>{row.country}</td>
                  <td>{row.identification_number || row.registration_number || "—"}</td>
                  <td>{row.tax_identification_number || "—"}</td>
                  <td>{row.date_of_birth || row.date_of_incorporation || "—"}</td>
                  <td>
                    <code>{row.client_reference}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {canScreen ? (
        <FindingsForm screening={screening} onSaved={report} onFailed={fail} />
      ) : null}

      <Card title="Evidence">
        <p className="muted mb-3">
          The portal PDF report is required before a screening can be completed. Screenshots are
          optional supporting captures.
        </p>
        {screening.evidence?.length ? (
          <ul className="list-none p-0 m-0 mb-3">
            {screening.evidence.map((item) => (
              <li key={item.id} className="flex items-center gap-2 py-1">
                <Pill tone={item.kind === "REPORT" ? "green" : "grey"}>{item.kind}</Pill>
                <Link href={screeningEvidenceURL(screening.id, item.id)} target="_blank">
                  {item.document?.file_name || item.label || "Download"}
                </Link>
                <span className="muted">{formatDate(item.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nothing filed yet.</p>
        )}
        {canScreen ? (
          <EvidenceUpload screeningID={screening.id} onSaved={report} onFailed={fail} />
        ) : null}
      </Card>

      {canScreen && open ? (
        <Card title="Complete the screening">
          <p className="muted mb-3">
            Completing fixes the outcome, sets the validity window and hands the case to whoever
            decides on it. The record stays open to the portal fields afterwards, so a review closed
            later can still be brought across.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              try {
                const view = await completeScreening(screening.id);
                report(
                  `Completed: ${view.outcome}, valid until ${formatDate(view.valid_until)}. ${
                    view.decision ? "" : "It now needs a decision."
                  }`,
                );
              } catch (cause) {
                fail(cause, "The screening could not be completed");
              }
            }}
          >
            Complete
          </button>
        </Card>
      ) : null}

      {canDecide && !open ? (
        <DecisionForm screening={screening} onSaved={report} onFailed={fail} />
      ) : null}
    </>
  );
}

function FindingsForm({
  screening,
  onSaved,
  onFailed,
}: {
  screening: ScreeningView;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [caseID, setCaseID] = useState(screening.portal_case_id ?? "");
  const [screenedOn, setScreenedOn] = useState(screening.screened_on ?? "");
  const [caseStatus, setCaseStatus] = useState(screening.outcome ?? "");
  const [reviewState, setReviewState] = useState(screening.provider_review_state ?? "");
  const [summary, setSummary] = useState(screening.summary ?? "");
  const [subjects, setSubjects] = useState<ScreeningSubjectFinding[]>(
    (screening.subjects ?? []).map((subject) => ({
      subject_id: subject.id,
      portal_entity_id: subject.portal_entity_id ?? "",
      status: subject.outcome ?? "",
      score: subject.score,
      hits_sanctions: subject.hits_sanctions,
      hits_pep: subject.hits_pep,
      hits_adverse_media: subject.hits_adverse_media,
      hits_watchlist: subject.hits_watchlist,
      note: subject.note ?? "",
    })),
  );
  const [saving, setSaving] = useState(false);

  function patch(index: number, changes: Partial<ScreeningSubjectFinding>) {
    setSubjects((rows) => rows.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  }

  async function save() {
    setSaving(true);
    try {
      await recordScreeningFindings(screening.id, {
        portal_case_id: caseID.trim() || undefined,
        screened_on: screenedOn || undefined,
        case_status: caseStatus || undefined,
        composite_application_status: reviewState || undefined,
        summary: summary.trim() || undefined,
        subjects: subjects.filter((row) => row.status),
      });
      onSaved("The findings are recorded against the case.");
    } catch (cause) {
      onFailed(cause, "The findings could not be recorded");
    } finally {
      setSaving(false);
    }
  }

  const byID = new Map((screening.subjects ?? []).map((subject) => [subject.id, subject]));

  return (
    <Card
      title="Record what the portal returned"
      action={
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save findings"}
        </button>
      }
    >
      <FormGrid>
        <Field label="Portal case id" hint="As the portal shows it, e.g. PS.00035898104.">
          <Input value={caseID} onChange={(event) => setCaseID(event.target.value)} />
        </Field>
        <Field label="Screened on">
          <Input
            type="date"
            value={screenedOn}
            onChange={(event) => setScreenedOn(event.target.value)}
          />
        </Field>
        <Field label="Case status">
          <Select value={caseStatus} onChange={(event) => setCaseStatus(event.target.value)}>
            <option value="">Not recorded</option>
            {OUTCOMES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field
          label="Portal review state"
          hint="A case the portal still has under review cannot be cleared here."
        >
          <Select value={reviewState} onChange={(event) => setReviewState(event.target.value)}>
            <option value="">Not recorded</option>
            <option value="Open">Open</option>
            <option value="Needs Review">Needs review</option>
            <option value="Closed">Closed</option>
          </Select>
        </Field>
        <Field label="Summary" full>
          <Textarea
            rows={2}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="What the case found, in the officer's own words."
          />
        </Field>
      </FormGrid>

      <h4 className="font-semibold mt-4 mb-2">Subjects</h4>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Status</th>
              <th className="text-right">Score</th>
              <th className="text-right">Sanctions</th>
              <th className="text-right">PEP</th>
              <th className="text-right">Adverse</th>
              <th className="text-right">Watchlist</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((row, index) => (
              <tr key={row.subject_id}>
                <td>
                  <span className="font-semibold">
                    {byID.get(row.subject_id)?.display_name ?? "Subject"}
                  </span>
                  <div className="muted">
                    {(byID.get(row.subject_id)?.subject_type ?? "").toLowerCase()}
                  </div>
                </td>
                <td>
                  <Select
                    value={row.status}
                    onChange={(event) => patch(index, { status: event.target.value })}
                    aria-label="Subject status"
                  >
                    <option value="">Not recorded</option>
                    {OUTCOMES.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </Select>
                </td>
                {(
                  [
                    ["score", "Score"],
                    ["hits_sanctions", "Sanctions hits"],
                    ["hits_pep", "PEP hits"],
                    ["hits_adverse_media", "Adverse media hits"],
                    ["hits_watchlist", "Watchlist hits"],
                  ] as const
                ).map(([key, label]) => (
                  <td key={key} className="text-right">
                    <Input
                      inputMode="numeric"
                      aria-label={label}
                      value={String(row[key] ?? 0)}
                      onChange={(event) =>
                        patch(index, { [key]: Number(event.target.value) || 0 } as Partial<ScreeningSubjectFinding>)
                      }
                    />
                  </td>
                ))}
                <td>
                  <Input
                    aria-label="Note"
                    value={row.note ?? ""}
                    onChange={(event) => patch(index, { note: event.target.value })}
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

function EvidenceUpload({
  screeningID,
  onSaved,
  onFailed,
}: {
  screeningID: string;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [kind, setKind] = useState<"REPORT" | "SCREENSHOT">("REPORT");
  const [uploading, setUploading] = useState(false);

  async function send(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      await uploadScreeningEvidence(screeningID, file, kind);
      onSaved(`${file.name} filed against the screening.`);
    } catch (cause) {
      onFailed(cause, `${file.name} could not be filed`);
    } finally {
      setUploading(false);
    }
  }

  return (
    <FormGrid>
      <Field label="What is this file">
        <Select
          value={kind}
          onChange={(event) => setKind(event.target.value as "REPORT" | "SCREENSHOT")}
        >
          <option value="REPORT">Portal report (PDF)</option>
          <option value="SCREENSHOT">Supporting screenshot</option>
        </Select>
      </Field>
      <Field label="File">
        <input
          type="file"
          className="input"
          disabled={uploading}
          onChange={(event) => {
            void send(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </Field>
    </FormGrid>
  );
}

function DecisionForm({
  screening,
  onSaved,
  onFailed,
}: {
  screening: ScreeningView;
  onSaved: (message: string) => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const [decision, setDecision] = useState<"CLEARED" | "ESCALATED" | "DECLINED">("CLEARED");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const view = await decideScreening(screening.id, { decision, note: note.trim() || undefined });
      onSaved(
        `Recorded as ${view.decision?.toLowerCase()}. The client's compliance rating is now ${
          view.outcome === "RED" ? "prohibited" : "updated"
        }.`,
      );
      setNote("");
    } catch (cause) {
      onFailed(cause, "The decision could not be recorded");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Decision">
      <p className="muted mb-3">
        Clearing a case is what lets the client hold a portfolio. A confirmed match can never be
        cleared, and a case the portal still has under review has to be closed there first.
      </p>
      <FormGrid>
        <Field label="Decision">
          <Select
            value={decision}
            onChange={(event) =>
              setDecision(event.target.value as "CLEARED" | "ESCALATED" | "DECLINED")
            }
          >
            <option value="CLEARED">Cleared</option>
            <option value="ESCALATED">Escalated</option>
            <option value="DECLINED">Declined</option>
          </Select>
        </Field>
        <Field label="Note" hint="Required for anything other than a clean clearance.">
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </FormGrid>
      <button type="button" className="btn-primary mt-3" onClick={submit} disabled={saving}>
        {saving ? "Recording…" : "Record the decision"}
      </button>
    </Card>
  );
}
