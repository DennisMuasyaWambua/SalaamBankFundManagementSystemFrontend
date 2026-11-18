"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, FormSuccess, Field, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import {
  rebuildCMAReturnsCalendar,
  setCMAReturnOwner,
  signOffCMAReturn,
  startCMAReturn,
  submitCMAReturn,
} from "@/lib/api/cma";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatNumber } from "@/lib/format";
import type { CMAReturnLine, CMAReturnsCalendar } from "@/lib/types";

/**
 * Reg 40's own calendar: when each of the six returns it lists is due, who
 * owns getting it filed, and whether it has gone.
 *
 * Capital Adequacy is the one return this system files in full — its own
 * status tracks the report below automatically, so there is nothing to
 * start or submit here for that row; open its period in "Periods on file"
 * instead. The other five are tracked as an obligation only: nobody here
 * has a screen yet, so this calendar is the only record of them being owed.
 */
export function CMAReturnsCalendarCard({ calendar }: { calendar: CMAReturnsCalendar }) {
  const { can, user } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<CMAReturnLine | null>(null);

  const canWrite = can(PERMISSIONS.cmaReportsWrite);
  const canApprove = can(PERMISSIONS.cmaReportsApprove);

  const nextDue = calendar.lines.find((line) => !line.overdue);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The return could not be updated");
    } finally {
      setBusy(null);
    }
  }

  async function rebuild() {
    setBusy("rebuild");
    setError(null);
    setMessage(null);
    try {
      const result = await rebuildCMAReturnsCalendar();
      setMessage(
        `${formatNumber(result.created)} obligation(s) added, ${formatNumber(result.linked)} Capital Adequacy link(s) updated.`,
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The calendar could not be rebuilt");
    } finally {
      setBusy(null);
    }
  }

  function action(line: CMAReturnLine) {
    const isCapitalAdequacy = line.return_type_code === "CAPITAL_ADEQUACY";
    if (isCapitalAdequacy) {
      return <span className="muted text-[11px]">Tracked via the report below</span>;
    }
    if (!canWrite) return null;

    if (!line.owner_user_id) {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          disabled={busy === line.id}
          onClick={() => run(line.id, () => setCMAReturnOwner(line.id, user.id))}
        >
          Take ownership
        </button>
      );
    }
    if (line.status === "NOT_STARTED") {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          disabled={busy === line.id}
          onClick={() => run(line.id, () => startCMAReturn(line.id))}
        >
          Start
        </button>
      );
    }
    if (line.status === "IN_PROGRESS" || line.status === "PREPARED") {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          onClick={() => {
            setMessage(null);
            setError(null);
            setSubmitting(line);
          }}
        >
          Submit
        </button>
      );
    }
    if (line.status === "SUBMITTED" && !line.signed_off_at && canApprove) {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          disabled={busy === line.id}
          onClick={() => run(line.id, () => signOffCMAReturn(line.id))}
        >
          Sign off
        </button>
      );
    }
    return null;
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Returns tracked" value={formatNumber(calendar.total)} />
        <KpiCard
          label="Overdue"
          value={formatNumber(calendar.overdue)}
          tone={calendar.overdue > 0 ? "negative" : "positive"}
        />
        <KpiCard label="Upcoming" value={formatNumber(calendar.upcoming)} />
        <KpiCard
          label="Next due"
          value={nextDue ? formatDate(nextDue.due_date) : "—"}
          hint={nextDue ? `${nextDue.return_type_name} · ${nextDue.period_label}` : "Nothing scheduled"}
        />
      </Grid>

      {canWrite ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" disabled={busy === "rebuild"} onClick={rebuild}>
            {busy === "rebuild" ? "Rebuilding…" : "Rebuild calendar"}
          </button>
          <span className="muted">
            Generates every obligation due to exist and links Capital Adequacy&rsquo;s to whatever
            report now covers its period. Nothing is filed by this.
          </span>
        </div>
      ) : null}
      <FormError message={error} />
      <FormSuccess message={message} />

      <Card className="mt-3.5" title="Returns calendar" action={<span className="muted">Earliest due first</span>}>
        <DataTable
          columns={columns(action)}
          rows={calendar.lines}
          rowKey={(row) => row.id}
          empty="Nothing is scheduled. Rebuild the calendar if this is the first time it has run."
        />
      </Card>

      {submitting ? (
        <SubmitReturnModal
          line={submitting}
          onClose={() => setSubmitting(null)}
          onSubmitted={(note) => {
            setSubmitting(null);
            setMessage(note);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

const columns = (action: (line: CMAReturnLine) => ReactNode): Column<CMAReturnLine>[] => [
  { header: "Return", cell: (row) => row.return_type_name },
  { header: "Period", cell: (row) => row.period_label },
  {
    header: "Due",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {formatDate(row.due_date)}
        {row.overdue ? (
          <span className="block">
            <Pill tone="red">Overdue</Pill>
          </span>
        ) : null}
      </span>
    ),
  },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  {
    header: "Owner",
    cell: (row) => row.owner_name || <span className="muted">Unassigned</span>,
  },
  {
    header: "Submitted",
    cell: (row) =>
      row.submitted_at ? (
        <span className="whitespace-nowrap">
          {formatDate(row.submitted_at)}
          {row.submission_reference ? (
            <span className="muted block text-[10px]">{row.submission_reference}</span>
          ) : null}
        </span>
      ) : (
        <span className="muted">—</span>
      ),
  },
  {
    header: "Signed off",
    cell: (row) =>
      row.signed_off_at ? (
        <span className="whitespace-nowrap">
          {formatDate(row.signed_off_at)}
          <span className="muted block text-[10px]">{row.signed_off_by_name}</span>
        </span>
      ) : (
        <span className="muted">—</span>
      ),
  },
  { header: "", align: "right", cell: action },
];

/** Recording that a return has gone out — the advice, not a computed figure. */
function SubmitReturnModal({
  line,
  onClose,
  onSubmitted,
}: {
  line: CMAReturnLine;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}) {
  const [submittedOn, setSubmittedOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!submittedOn) {
      setError("Enter the date this return was filed.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await submitCMAReturn(line.id, {
        submitted_on: submittedOn,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
      });
      onSubmitted(`${line.return_type_name} for ${line.period_label} marked submitted.`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The return could not be submitted");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Submit — ${line.return_type_name}`}
      description={`${line.period_label}, due ${formatDate(line.due_date)}. Records that this return has been filed with the CMA — nothing here reaches the regulator's own portal.`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn-primary" disabled={saving} onClick={confirm}>
            {saving ? "Recording…" : "Mark submitted"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <Field label="Filed on">
        <Input type="date" value={submittedOn} onChange={(event) => setSubmittedOn(event.target.value)} />
      </Field>
      <Field label="Reference" hint="The CMA portal's own acknowledgement, where it issues one.">
        <Input value={reference} onChange={(event) => setReference(event.target.value)} />
      </Field>
      <Field label="Notes" hint="Optional.">
        <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
      </Field>
    </Modal>
  );
}
