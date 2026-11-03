"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Textarea } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  closeConflict,
  discloseConflict,
  mitigateConflict,
  reviewConflict,
} from "@/lib/api/governance";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatPeriodDate } from "@/lib/format";
import type { ConflictOfInterest } from "@/lib/types";

/**
 * The register, with each entry's own work done in place rather than on a
 * separate screen: a conflict is a few lines of text and three dates, and
 * making the reader navigate away to add a measure is how measures go
 * unrecorded.
 *
 * The expanded row shows which of reg 12's three requirements the entry has
 * met, and offers only the next one — disclosure is not offered before a
 * measure exists, because the server refuses it anyway and for a reason worth
 * stating on screen.
 */
export function ConflictsTable({ conflicts }: { conflicts: ConflictOfInterest[] }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);

  const columns: Column<ConflictOfInterest>[] = [
    { header: "Reference", cell: (row) => row.reference },
    {
      header: "Conflict",
      cell: (row) => (
        <>
          {row.title}
          <span className="muted block">{titleCase(row.category)}</span>
        </>
      ),
    },
    {
      header: "With",
      cell: (row) => (
        <>
          {row.party_name}
          <span className="muted block">{titleCase(row.party_type)}</span>
        </>
      ),
    },
    { header: "Identified", cell: (row) => formatPeriodDate(row.identified_on) },
    {
      header: "Reg 12",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          <Pill tone={row.mitigated ? "green" : "red"}>
            {row.mitigated ? "Managed" : "No measure"}
          </Pill>
          <Pill tone={row.disclosed ? "green" : "amber"}>
            {row.disclosed ? "Disclosed" : "Not disclosed"}
          </Pill>
        </span>
      ),
    },
    {
      header: "Review",
      cell: (row) => {
        if (!row.open) return <span className="muted">—</span>;
        if (row.review_overdue) {
          return <Pill tone="red">{`Overdue ${Math.abs(row.days_to_review)}d`}</Pill>;
        }
        return row.review_due ? formatPeriodDate(row.review_due) : <span className="muted">—</span>;
      },
    },
    {
      header: "Status",
      cell: (row) => (
        <>
          <StatusPill status={row.status} />
          {row.severity === "MATERIAL" ? (
            <span className="block">
              <Pill tone="red">Material</Pill>
            </span>
          ) : null}
        </>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={conflicts}
      rowKey={(row) => row.id}
      empty="Nothing on the register yet. Reg 12 expects it to exist whether or not a conflict has been identified."
      expandedKey={expanded}
      onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
      renderExpanded={(row) => (
        <ConflictActions
          conflict={row}
          can={can}
          actorID={user.id}
          onDone={() => router.refresh()}
        />
      )}
    />
  );
}

function ConflictActions({
  conflict,
  can,
  actorID,
  onDone,
}: {
  conflict: ConflictOfInterest;
  can: (permission: string) => boolean;
  actorID: number;
  onDone: () => void;
}) {
  const [measure, setMeasure] = useState("");
  const [disclosedTo, setDisclosedTo] = useState("");
  const [method, setMethod] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [closureNote, setClosureNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.conflictsWrite);
  const canReview = can(PERMISSIONS.conflictsReview);
  // The two separations the service enforces, stated here so the reader knows
  // why the button is off rather than guessing.
  const identifiedIt = conflict.identified_by_user_id === actorID;
  const concernsMe = conflict.staff_user_id === actorID;
  const mayReview = canReview && !identifiedIt && !concernsMe;

  async function run(label: string, action: () => Promise<unknown>) {
    setError(null);
    setPending(label);
    try {
      await action();
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="text-xs">
      <p className="mt-0 whitespace-pre-wrap">{conflict.description}</p>
      <p className="muted">
        Identified by {conflict.identified_by_name} on {formatPeriodDate(conflict.identified_on)}
        {conflict.reviewed_at
          ? ` · last reviewed by ${conflict.reviewed_by_name} ${formatDateTime(conflict.reviewed_at)}`
          : " · never reviewed"}
        {conflict.days_on_file ? ` · ${conflict.days_on_file} days on file` : ""}
      </p>

      {conflict.mitigation_measure ? (
        <p>
          <strong>How it is managed:</strong> {conflict.mitigation_measure}
          {conflict.mitigated_on ? ` (from ${formatPeriodDate(conflict.mitigated_on)})` : ""}
        </p>
      ) : null}
      {conflict.disclosed_on ? (
        <p>
          <strong>Disclosed:</strong> to {conflict.disclosed_to} on{" "}
          {formatPeriodDate(conflict.disclosed_on)} by {conflict.disclosure_method}
          {conflict.disclosure_note ? ` — ${conflict.disclosure_note}` : ""}
        </p>
      ) : null}
      {conflict.review_note ? (
        <p>
          <strong>Review:</strong> {conflict.review_note}
        </p>
      ) : null}
      {conflict.closure_note ? (
        <p>
          <strong>Closed:</strong> {conflict.closure_note}
          {conflict.closed_on ? ` (${formatPeriodDate(conflict.closed_on)})` : ""}
        </p>
      ) : null}

      <FormError message={error} />

      {!conflict.open ? null : (
        <div className="mt-2">
          {!conflict.mitigated ? (
            <>
              <Field
                label="How is it managed?"
                hint="Reg 12's second requirement. Until this is recorded the conflict cannot be disclosed."
              >
                <Textarea
                  rows={2}
                  value={measure}
                  onChange={(event) => setMeasure(event.target.value)}
                  placeholder="Recusal, reallocation, an approval held elsewhere, a standing exclusion…"
                />
              </Field>
              <button
                type="button"
                className="btn-primary text-xs mt-2"
                disabled={!canWrite || pending !== null || measure.trim().length < 20}
                onClick={() =>
                  run("record the measure", () =>
                    mitigateConflict(conflict.id, { mitigation_measure: measure.trim() }),
                  )
                }
              >
                {pending === "record the measure" ? "Saving…" : "Record measure"}
              </button>
            </>
          ) : !conflict.disclosed ? (
            <>
              <FormGrid>
                <Field label="Disclosed to">
                  <Input
                    value={disclosedTo}
                    onChange={(event) => setDisclosedTo(event.target.value)}
                    placeholder="The client, the Board, the CMA…"
                  />
                </Field>
                <Field label="How">
                  <Input
                    value={method}
                    onChange={(event) => setMethod(event.target.value)}
                    placeholder="Letter, board minute, mandate schedule…"
                  />
                </Field>
              </FormGrid>
              <button
                type="button"
                className="btn-primary text-xs mt-2"
                disabled={
                  !canWrite || pending !== null || !disclosedTo.trim() || !method.trim()
                }
                onClick={() =>
                  run("record the disclosure", () =>
                    discloseConflict(conflict.id, {
                      disclosed_to: disclosedTo.trim(),
                      disclosure_method: method.trim(),
                    }),
                  )
                }
              >
                {pending === "record the disclosure" ? "Saving…" : "Record disclosure"}
              </button>
            </>
          ) : (
            <>
              <FormGrid>
                <Field
                  label="Review finding"
                  hint={
                    identifiedIt
                      ? "You identified this entry, so you cannot review it."
                      : concernsMe
                        ? "This conflict concerns you, so you cannot review it."
                        : "A second pair of eyes, and what moves the review clock forward."
                  }
                >
                  <Input
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
                    disabled={!mayReview}
                  />
                </Field>
                <Field label="Closing note" hint="Only if the conflict no longer exists.">
                  <Input
                    value={closureNote}
                    onChange={(event) => setClosureNote(event.target.value)}
                    disabled={!canReview}
                  />
                </Field>
              </FormGrid>
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={!mayReview || pending !== null || reviewNote.trim().length < 10}
                  onClick={() =>
                    run("record the review", () =>
                      reviewConflict(conflict.id, { note: reviewNote.trim() }),
                    )
                  }
                >
                  {pending === "record the review" ? "Saving…" : "Record review"}
                </button>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={!canReview || pending !== null || closureNote.trim().length < 10}
                  onClick={() =>
                    run("close the entry", () =>
                      closeConflict(conflict.id, { closure_note: closureNote.trim() }),
                    )
                  }
                >
                  {pending === "close the entry" ? "Closing…" : "Close entry"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}
