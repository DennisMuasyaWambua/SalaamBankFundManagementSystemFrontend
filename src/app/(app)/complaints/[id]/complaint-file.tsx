"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  addComplaintUpdate,
  closeComplaint,
  escalateComplaint,
  reopenComplaint,
  resolveComplaint,
  setComplaintStatus,
} from "@/lib/api/governance";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatPeriodDate } from "@/lib/format";
import type { Complaint } from "@/lib/types";

/**
 * One complaint file: what reg 16 obliges the firm to do next, the history,
 * and the three acts that discharge it — update the complainant, record the
 * outcome, close the file.
 *
 * Every rule is the server's, and the screen says so rather than hiding the
 * controls: a closure the viewer cannot perform is shown with the reason,
 * because "why can I not close this" is otherwise a support call.
 */
export function ComplaintFile({ complaint }: { complaint: Complaint }) {
  const router = useRouter();
  const { can, user } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // Add an update
  const [note, setNote] = useState("");
  const [sentToComplainant, setSentToComplainant] = useState(true);
  const [channel, setChannel] = useState("EMAIL");

  // Resolve
  const [outcome, setOutcome] = useState("");
  const [outcomeSentOn, setOutcomeSentOn] = useState("");

  // Close / escalate
  const [closeNote, setCloseNote] = useState("");
  const [escalationNote, setEscalationNote] = useState("");

  const isOwner = complaint.owner_user_id === user.id;
  const canWrite = can(PERMISSIONS.complaintsWrite);
  const canClose = can(PERMISSIONS.complaintsClose);
  const canEscalate = can(PERMISSIONS.complaintsEscalate);

  async function run(label: string, action: () => Promise<unknown>) {
    setError(null);
    setPending(label);
    try {
      await action();
      setNote("");
      setOutcome("");
      setCloseNote("");
      setEscalationNote("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Age"
          value={`${complaint.days_open} days`}
          tone={complaint.escalation_due ? "negative" : "neutral"}
          hint={`Received ${formatPeriodDate(complaint.received_on)}`}
        />
        <KpiCard
          label="Next update to complainant"
          value={
            !complaint.open
              ? "—"
              : complaint.update_overdue
                ? `Overdue ${Math.abs(complaint.days_to_next_update)}d`
                : complaint.next_update_due
                  ? formatPeriodDate(complaint.next_update_due)
                  : "—"
          }
          tone={complaint.update_overdue ? "negative" : "positive"}
          hint="Reg 16: at least every three months"
        />
        <KpiCard
          label="CMA report"
          value={
            complaint.escalated_at
              ? formatDateTime(complaint.escalated_at)
              : complaint.escalation_due
                ? "Due now"
                : "Not due"
          }
          tone={complaint.escalation_due && !complaint.escalated_at ? "negative" : "positive"}
          hint={
            complaint.escalation_due && !complaint.escalated_at && complaint.escalation_due_at
              ? `Deadline ${formatDateTime(complaint.escalation_due_at)}`
              : "Unresolved past three months must be reported in 24h"
          }
        />
        <KpiCard label="Owner" value={complaint.owner_name} hint={titleCase(complaint.channel)} />
      </Grid>

      <Card
        title={
          <span className="flex items-center gap-2">
            Status <StatusPill status={complaint.status} />
            {complaint.severity === "MATERIAL" ? <Pill tone="red">Material</Pill> : null}
            {complaint.escalated_at ? <Pill tone="blue">Reported to CMA</Pill> : null}
          </span>
        }
        className="mt-3.5"
      >
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 m-0">
          <Detail label="Complainant" value={complaint.complainant_name} />
          <Detail label="Client on the books" value={complaint.client_name || "Not a client"} />
          <Detail label="Email" value={complaint.complainant_email || "—"} />
          <Detail label="Phone" value={complaint.complainant_phone || "—"} />
          <Detail label="About" value={titleCase(complaint.category)} />
          <Detail label="Received by" value={titleCase(complaint.channel)} />
          <Detail
            label="Outcome recorded"
            value={complaint.outcome ? complaint.outcome : "Not yet"}
          />
          <Detail
            label="Outcome sent to complainant"
            value={
              complaint.outcome_sent_on ? formatPeriodDate(complaint.outcome_sent_on) : "Not yet"
            }
          />
        </dl>
        {complaint.escalation_note ? (
          <p className="muted mt-3 mb-0">
            <strong>Reported to the CMA:</strong> {complaint.escalation_note}
          </p>
        ) : null}
      </Card>

      <FormError message={error} />

      {complaint.open || complaint.status === "RESOLVED" ? (
        <Card title="Record an update" className="mt-3.5">
          <p className="muted mt-0">
            Only an update marked as sent to the complainant moves the three-monthly clock. An
            internal note is kept on the file but does not discharge reg 16.
          </p>
          <Field label="Note">
            <Textarea
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What was done, or what was said to the complainant."
            />
          </Field>
          <FormGrid>
            <Field label="Sent to the complainant?">
              <Select
                value={sentToComplainant ? "YES" : "NO"}
                onChange={(event) => setSentToComplainant(event.target.value === "YES")}
              >
                <option value="YES">Yes — this went to them</option>
                <option value="NO">No — internal note only</option>
              </Select>
            </Field>
            {sentToComplainant ? (
              <Field label="By">
                <Select value={channel} onChange={(event) => setChannel(event.target.value)}>
                  <option value="EMAIL">Email</option>
                  <option value="PHONE">Phone</option>
                  <option value="LETTER">Letter</option>
                  <option value="IN_PERSON">In person</option>
                </Select>
              </Field>
            ) : null}
          </FormGrid>
          <div className="flex gap-2 mt-3">
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={!canWrite || pending !== null || note.trim().length < 10}
              onClick={() =>
                run("add the update", () =>
                  addComplaintUpdate(complaint.id, {
                    update_type: sentToComplainant ? "COMPLAINANT_CONTACT" : "INTERNAL_NOTE",
                    note: note.trim(),
                    sent_to_complainant: sentToComplainant,
                    channel: sentToComplainant ? channel : undefined,
                  }),
                )
              }
            >
              {pending === "add the update" ? "Saving…" : "Add to the file"}
            </button>
            {complaint.open ? (
              <>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={!canWrite || pending !== null}
                  onClick={() =>
                    run("change the status", () =>
                      setComplaintStatus(complaint.id, {
                        status:
                          complaint.status === "AWAITING_COMPLAINANT"
                            ? "INVESTIGATING"
                            : "AWAITING_COMPLAINANT",
                        note: note.trim() || undefined,
                      }),
                    )
                  }
                  title="Waiting on the complainant pauses the update clock but not the escalation clock."
                >
                  {complaint.status === "AWAITING_COMPLAINANT"
                    ? "Resume investigation"
                    : "Waiting on complainant"}
                </button>
              </>
            ) : null}
          </div>
        </Card>
      ) : null}

      {complaint.open ? (
        <Card title="Record the outcome" className="mt-3.5">
          <p className="muted mt-0">
            The outcome can be recorded before it has been communicated. The file cannot be closed
            until the date it went to the complainant is on record.
          </p>
          <Field label="Outcome">
            <Textarea
              rows={3}
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
              placeholder="What was decided, and what if anything is being done about it."
            />
          </Field>
          <FormGrid>
            <Field label="Sent to the complainant on" hint="Leave blank if it has not gone yet.">
              <Input
                type="date"
                value={outcomeSentOn}
                onChange={(event) => setOutcomeSentOn(event.target.value)}
              />
            </Field>
          </FormGrid>
          <button
            type="button"
            className="btn-primary text-xs mt-3"
            disabled={!canWrite || pending !== null || outcome.trim().length < 20}
            onClick={() =>
              run("record the outcome", () =>
                resolveComplaint(complaint.id, {
                  outcome: outcome.trim(),
                  outcome_sent_on: outcomeSentOn || undefined,
                }),
              )
            }
          >
            {pending === "record the outcome" ? "Saving…" : "Record outcome"}
          </button>
        </Card>
      ) : null}

      {complaint.status !== "CLOSED" && complaint.outcome ? (
        <Card title="Close the file" className="mt-3.5">
          {isOwner ? (
            <p className="muted mt-0">
              You own this complaint, so you cannot also close it — ask compliance or legal to sign
              it off. A complaint is a judgement about the firm&rsquo;s own conduct, and the same
              separation applies here as to an order or the CMA return.
            </p>
          ) : (
            <p className="muted mt-0">
              Closing records that the outcome reached the complainant. Reg 16 is not satisfied by a
              file resolved only internally.
            </p>
          )}
          <FormGrid>
            <Field
              label="Outcome sent on"
              hint={
                complaint.outcome_sent_on
                  ? `Already recorded as ${formatPeriodDate(complaint.outcome_sent_on)}`
                  : "Required: the date the outcome went to the complainant."
              }
            >
              <Input
                type="date"
                value={outcomeSentOn}
                onChange={(event) => setOutcomeSentOn(event.target.value)}
              />
            </Field>
            <Field label="Closing note">
              <Input value={closeNote} onChange={(event) => setCloseNote(event.target.value)} />
            </Field>
          </FormGrid>
          <button
            type="button"
            className="btn-primary text-xs mt-3"
            disabled={!canClose || isOwner || pending !== null}
            title={
              !canClose
                ? `Requires the ${PERMISSIONS.complaintsClose} permission`
                : isOwner
                  ? "The owner of a complaint cannot close it"
                  : undefined
            }
            onClick={() =>
              run("close the complaint", () =>
                closeComplaint(complaint.id, {
                  outcome_sent_on: outcomeSentOn || undefined,
                  note: closeNote.trim() || undefined,
                }),
              )
            }
          >
            {pending === "close the complaint" ? "Closing…" : "Close complaint"}
          </button>
        </Card>
      ) : null}

      {complaint.status === "CLOSED" ? (
        <Card title="Reopen" className="mt-3.5">
          <p className="muted mt-0">
            A complainant who comes back on the same matter is the same complaint, not a new one.
          </p>
          <Field label="Why it is being reopened">
            <Input value={closeNote} onChange={(event) => setCloseNote(event.target.value)} />
          </Field>
          <button
            type="button"
            className="btn-secondary text-xs mt-3"
            disabled={!canClose || pending !== null || closeNote.trim().length < 10}
            onClick={() => run("reopen the complaint", () => reopenComplaint(complaint.id, closeNote.trim()))}
          >
            {pending === "reopen the complaint" ? "Reopening…" : "Reopen complaint"}
          </button>
        </Card>
      ) : null}

      {complaint.escalation_due && !complaint.escalated_at ? (
        <Card
          title={<span className="flex items-center gap-2">Report to the CMA <Pill tone="red">Due</Pill></span>}
          className="mt-3.5"
        >
          <p className="muted mt-0">
            This complaint has been open {complaint.days_open} days without resolution. Reg 16
            requires a report to the CMA within 24 hours of that point
            {complaint.escalation_due_at
              ? `, which falls due ${formatDateTime(complaint.escalation_due_at)}`
              : ""}
            . Record what was reported — an escalation with nothing written down cannot be evidenced
            to the regulator that asked for it.
          </p>
          <Field label="What was reported">
            <Textarea
              rows={3}
              value={escalationNote}
              onChange={(event) => setEscalationNote(event.target.value)}
            />
          </Field>
          <button
            type="button"
            className="btn-primary text-xs mt-3"
            disabled={!canEscalate || pending !== null || escalationNote.trim().length < 20}
            title={!canEscalate ? `Requires the ${PERMISSIONS.complaintsEscalate} permission` : undefined}
            onClick={() =>
              run("record the CMA report", () =>
                escalateComplaint(complaint.id, { note: escalationNote.trim() }),
              )
            }
          >
            {pending === "record the CMA report" ? "Recording…" : "Record CMA report"}
          </button>
        </Card>
      ) : null}

      <Card title="History" className="mt-3.5">
        {complaint.updates?.length ? (
          <ol className="list-none p-0 m-0">
            {complaint.updates.map((entry) => (
              <li key={entry.id} className="border-l-2 border-border pl-3 pb-3 last:pb-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <strong className="text-xs">{titleCase(entry.update_type)}</strong>
                  {entry.sent_to_complainant ? (
                    <Pill tone="green">
                      Sent to complainant{entry.sent_on ? ` ${formatPeriodDate(entry.sent_on)}` : ""}
                    </Pill>
                  ) : (
                    <Pill tone="grey">Internal</Pill>
                  )}
                  <span className="muted">
                    {entry.recorded_by_name} · {formatDateTime(entry.created_at)}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-xs whitespace-pre-wrap">{entry.note}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted m-0">Nothing on the file yet.</p>
        )}
      </Card>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="m-0 text-xs">{value}</dd>
    </div>
  );
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}
