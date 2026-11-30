"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Textarea } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  decideDayReopen,
  lockDay,
  reopenDay,
  requestDayReopen,
  runDayClosePreflight,
} from "@/lib/api/compliance-ops";
import { runFXRevaluation } from "@/lib/api/accounting";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  DayClosePreflight,
  DayLock,
  DayReopenRequest,
  FXRevaluationLine,
  FXRevaluationResult,
  GateResult,
} from "@/lib/types";

/**
 * The close, in the order it is actually done: pick the date, run the
 * checklist, deal with what it names, run it again, lock.
 *
 * The preflight writes an attempt but never the lock, so it is safe to run as
 * often as anybody likes — at five o'clock to see what is outstanding and
 * again at half past six to see whether it was dealt with. That is why the
 * button sits under the reading grant rather than the locking one.
 */
export function DayCloseWorkspace({
  calendar,
  reopenRequests,
}: {
  calendar: DayLock[];
  reopenRequests: DayReopenRequest[];
}) {
  const router = useRouter();
  const { can, user } = useAuth();
  const canLock = can(PERMISSIONS.dayCloseLock);
  const canReopen = can(PERMISSIONS.dayCloseReopen);
  const canApproveReopen = can(PERMISSIONS.dayCloseReopenApprove);
  const canRevalue = can(PERMISSIONS.accountingWrite);

  const [date, setDate] = useState(() => {
    // Yesterday, because that is the day somebody is normally closing.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().slice(0, 10);
  });
  const [preflight, setPreflight] = useState<DayClosePreflight | null>(null);
  const [revaluation, setRevaluation] = useState<FXRevaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const locked = calendar.find((row) => row.business_date === date);
  const pendingRequests = reopenRequests.filter((row) => row.state === "PENDING");
  const hardFailures = (preflight?.gates ?? []).filter(
    (gate) => !gate.passed && gate.severity === "HARD",
  );

  async function run(label: string, action: () => Promise<string>) {
    setError(null);
    setNote(null);
    setPending(label);
    try {
      setNote(await action());
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Card title="Close a day" className="mt-3.5">
        <FormGrid>
          <Field label="Business date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </FormGrid>

        {locked ? (
          <p className="muted">
            {locked.status === "LOCKED" ? (
              <>
                Locked by {locked.locked_by_name} on{" "}
                {locked.locked_at ? formatDateTime(locked.locked_at) : "—"}.{" "}
                {locked.portfolios_valued} portfolios valued, AUM{" "}
                {locked.aum_base ? formatNumber(Number(locked.aum_base)) : "—"}.
              </>
            ) : locked.status === "REOPENED" ? (
              <>
                Reopened by {locked.reopened_by_name} — {locked.reopen_reason}
              </>
            ) : (
              <>
                {locked.attempts} {locked.attempts === 1 ? "attempt" : "attempts"} so far; last
                preflight {locked.preflight_at ? formatDateTime(locked.preflight_at) : "—"}.
              </>
            )}
          </p>
        ) : (
          <p className="muted">Never closed.</p>
        )}

        <FormError message={error} />
        <FormSuccess message={note} />

        <div className="flex gap-2 mt-2">
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={pending !== null}
            onClick={() =>
              void run("run the checklist", async () => {
                const result = await runDayClosePreflight(date);
                setPreflight(result);
                return result.can_lock
                  ? `Attempt ${result.attempt_no}: every hard gate passes. The day can be locked.`
                  : `Attempt ${result.attempt_no}: ${
                      result.gates.filter((gate) => !gate.passed && gate.severity === "HARD").length
                    } hard gates outstanding. Nothing has been locked.`;
              })
            }
          >
            {pending === "run the checklist" ? "Checking…" : "Run the checklist"}
          </button>
          {canLock ? (
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending !== null || locked?.status === "LOCKED"}
              onClick={() =>
                void run("lock the day", async () => {
                  const lock = await lockDay(date);
                  setPreflight(null);
                  return `${lock.business_date} is locked. A posting dated on or before it is now refused.`;
                })
              }
            >
              {pending === "lock the day" ? "Locking…" : "Lock the day"}
            </button>
          ) : null}
        </div>
      </Card>

      {canRevalue ? (
        <Card title="Revalue foreign currency" className="mt-3.5">
          <p className="muted mt-0">
            Re-marks every custody cash account not already in the book&apos;s own currency to
            this date&apos;s own rate, and posts the gain or loss between that and what is
            already carried. Safe to run more than once — a second run the same day finds
            nothing left to post, so there is no harm trying it again after a rate updates.
          </p>
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={pending !== null}
            onClick={() =>
              void run("revalue foreign currency", async () => {
                const result = await runFXRevaluation(date);
                setRevaluation(result);
                const posted = result.lines.filter((line) => line.delta !== 0);
                return posted.length === 0
                  ? "Every foreign-currency account is already carried at today's rate — nothing to post."
                  : `${posted.length} account(s) revalued; net ${formatNumber(result.total_delta)} moved to FX gain/loss.`;
              })
            }
          >
            {pending === "revalue foreign currency" ? "Revaluing…" : "Run FX revaluation"}
          </button>

          {revaluation ? (
            <div className="mt-3">
              <DataTable
                columns={fxRevaluationColumns}
                rows={revaluation.lines}
                rowKey={(row) => row.account}
                empty="No foreign-currency custody cash accounts on file."
              />
            </div>
          ) : null}
        </Card>
      ) : null}

      {preflight ? (
        <>
          <Grid cols={4}>
            <KpiCard
              label="Can lock"
              value={preflight.can_lock ? "Yes" : "No"}
              tone={preflight.can_lock ? "positive" : "negative"}
              hint={`Attempt ${preflight.attempt_no}`}
            />
            <KpiCard
              label="Outstanding"
              value={hardFailures.length}
              tone={hardFailures.length === 0 ? "positive" : "negative"}
              hint="Hard gates that have to pass"
            />
            <KpiCard
              label="Portfolios valued"
              value={preflight.portfolios_valued}
              hint="For this date"
            />
            <KpiCard
              label="AUM at close"
              value={preflight.aum_base ? formatNumber(Number(preflight.aum_base)) : "—"}
              hint={preflight.base_currency ?? ""}
            />
          </Grid>

          <Card title="The checklist" className="mt-3.5">
            <p className="muted mt-0">
              Every gate is shown, not only the failing ones — what passed is as much a part of
              the record as what did not. A hard gate stops the day; a soft one is reported and
              the reader decides.
            </p>
            <DataTable
              columns={gateColumns}
              rows={preflight.gates}
              rowKey={(row) => row.code}
              empty="No gates evaluated."
            />
          </Card>
        </>
      ) : null}

      {canReopen && locked?.status === "LOCKED" ? (
        <RequestReopen date={date} onDone={(message) => setNote(message)} />
      ) : null}

      {pendingRequests.length > 0 ? (
        <Card title="Reopenings awaiting a decision" className="mt-3.5">
          <p className="muted mt-0">
            Reopening a locked day is the one act that lets figures already published change, so
            it needs somebody other than the person asking — and the approval is spent once used.
          </p>
          <DataTable
            columns={requestColumns}
            rows={pendingRequests}
            rowKey={(row) => row.id}
            empty="Nothing awaiting a decision."
            renderExpanded={(row) => (
              <ReopenDecision
                request={row}
                canApprove={canApproveReopen}
                askedByMe={row.requested_by_user_id === (user?.id ?? 0)}
                canReopen={canReopen}
                onDone={(message) => setNote(message)}
              />
            )}
            expandedKey={pendingRequests.length === 1 ? pendingRequests[0].id : null}
          />
        </Card>
      ) : null}

      <Card title="The lock calendar" className="mt-3.5">
        <DataTable
          columns={calendarColumns}
          rows={calendar}
          rowKey={(row) => row.business_date}
          empty="No day has been closed yet."
          onRowClick={(row) => setDate(row.business_date)}
        />
      </Card>
    </>
  );
}

function RequestReopen({
  date,
  onDone,
}: {
  date: string;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const tooShort = reason.trim().length < 20;

  return (
    <Card title="Ask for the day to be reopened" className="mt-3.5">
      <p className="muted mt-0">
        For a correction that has to land on a day already closed. The reason stays on the day&apos;s
        record for as long as the day does, because this is what explains why figures that had been
        published were allowed to change.
      </p>
      <Field
        label="Why"
        hint={
          tooShort
            ? `${20 - reason.trim().length} more characters needed.`
            : "On the record permanently."
        }
      >
        <Textarea
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="The custodian sent a corrected statement for 30 September after the day was locked"
        />
      </Field>
      <FormError message={error} />
      <button
        type="button"
        className="btn-secondary text-xs mt-2"
        disabled={pending || tooShort}
        onClick={() => {
          setError(null);
          setPending(true);
          void (async () => {
            try {
              await requestDayReopen(date, reason.trim());
              onDone("Recorded. The day stays locked until somebody else agrees.");
              setReason("");
              router.refresh();
            } catch (cause) {
              setError(cause instanceof ApiError ? cause.message : "Could not record the request");
            } finally {
              setPending(false);
            }
          })();
        }}
      >
        {pending ? "Recording…" : "Ask for the reopening"}
      </button>
    </Card>
  );
}

function ReopenDecision({
  request,
  canApprove,
  askedByMe,
  canReopen,
  onDone,
}: {
  request: DayReopenRequest;
  canApprove: boolean;
  askedByMe: boolean;
  canReopen: boolean;
  onDone: (message: string) => void;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const mayDecide = canApprove && !askedByMe;

  async function run(label: string, action: () => Promise<string>) {
    setError(null);
    setPending(label);
    try {
      onDone(await action());
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      <p className="mt-0">
        <strong>Why:</strong> {request.reason}
      </p>
      {askedByMe ? (
        <p className="muted">
          You asked for this one, so somebody else has to agree it.
        </p>
      ) : null}

      <FormError message={error} />

      {mayDecide ? (
        <>
          <Field label="Note" hint="Required to refuse, in at least ten characters.">
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <div className="flex gap-2 mt-2">
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending !== null}
              onClick={() =>
                void run("approve the reopening", async () => {
                  await decideDayReopen(request.id, true, note);
                  return "Approved. The day can now be reopened against this request.";
                })
              }
            >
              {pending === "approve the reopening" ? "Approving…" : "Approve"}
            </button>
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={pending !== null || note.trim().length < 10}
              onClick={() =>
                void run("refuse the reopening", async () => {
                  await decideDayReopen(request.id, false, note.trim());
                  return "Refused.";
                })
              }
            >
              {pending === "refuse the reopening" ? "Refusing…" : "Refuse"}
            </button>
          </div>
        </>
      ) : null}

      {canReopen && request.state === "APPROVED" ? (
        <button
          type="button"
          className="btn-primary text-xs mt-2"
          disabled={pending !== null}
          onClick={() =>
            void run("reopen the day", async () => {
              await reopenDay(request.business_date, request.id);
              return `${request.business_date} is open again. This approval is now spent.`;
            })
          }
        >
          {pending === "reopen the day" ? "Reopening…" : "Reopen the day"}
        </button>
      ) : null}
    </div>
  );
}

/* ---- Tables ------------------------------------------------------------ */

const fxRevaluationColumns: Column<FXRevaluationLine>[] = [
  {
    header: "Account",
    cell: (row) => (
      <>
        {row.account} — {row.account_name}
        <span className="muted block">{row.currency}</span>
      </>
    ),
  },
  {
    header: "Native balance",
    align: "right",
    cell: (row) => `${formatNumber(row.native_balance)} ${row.currency}`,
  },
  { header: "Rate", align: "right", cell: (row) => row.rate.toFixed(6) },
  { header: "Carried at", align: "right", cell: (row) => formatNumber(row.current_carrying) },
  { header: "Should carry", align: "right", cell: (row) => formatNumber(row.target_carrying) },
  {
    header: "Gain / (loss)",
    align: "right",
    cell: (row) =>
      row.delta === 0 ? (
        <span className="muted">—</span>
      ) : (
        <span className={row.delta > 0 ? "text-emerald-700" : "text-red-700"}>
          {formatNumber(row.delta)}
        </span>
      ),
  },
  {
    header: "",
    cell: (row) => (row.transaction_id ? <Pill tone="green">Posted</Pill> : null),
  },
];

const gateColumns: Column<GateResult>[] = [
  {
    header: "Gate",
    cell: (row) => (
      <>
        {row.code.replace(/_/g, " ").toLowerCase()}
        {row.severity === "SOFT" ? (
          <span className="muted block">reported only</span>
        ) : null}
      </>
    ),
  },
  {
    header: "",
    cell: (row) =>
      row.passed ? (
        <Pill tone="green">Passed</Pill>
      ) : row.severity === "HARD" ? (
        <Pill tone="red">Stops the day</Pill>
      ) : (
        <Pill tone="amber">Worth knowing</Pill>
      ),
  },
  {
    header: "Items",
    align: "right",
    cell: (row) => (row.item_count > 0 ? row.item_count : <span className="muted">—</span>),
  },
  { header: "What it found", cell: (row) => <span className="muted">{row.detail}</span> },
];

const calendarColumns: Column<DayLock>[] = [
  { header: "Date", cell: (row) => formatPeriodDate(row.business_date) },
  {
    header: "",
    cell: (row) =>
      row.status === "LOCKED" ? (
        <Pill tone="green">Locked</Pill>
      ) : row.status === "REOPENED" ? (
        <Pill tone="amber">Reopened</Pill>
      ) : row.status === "PREFLIGHT_FAILED" ? (
        <Pill tone="red">Blocked</Pill>
      ) : (
        <Pill tone="grey">Open</Pill>
      ),
  },
  {
    header: "Attempts",
    align: "right",
    cell: (row) => (row.attempts > 0 ? row.attempts : <span className="muted">—</span>),
  },
  {
    header: "Valued",
    align: "right",
    cell: (row) =>
      row.portfolios_valued > 0 ? row.portfolios_valued : <span className="muted">—</span>,
  },
  {
    header: "AUM at close",
    align: "right",
    cell: (row) =>
      row.aum_base ? formatNumber(Number(row.aum_base)) : <span className="muted">—</span>,
  },
  {
    header: "By",
    cell: (row) => (
      <>
        {row.locked_by_name || <span className="muted">—</span>}
        {row.reopened_by_name ? (
          <span className="muted block">reopened by {row.reopened_by_name}</span>
        ) : null}
      </>
    ),
  },
];

const requestColumns: Column<DayReopenRequest>[] = [
  { header: "Date", cell: (row) => formatPeriodDate(row.business_date) },
  { header: "Asked by", cell: (row) => row.requested_by_name ?? "—" },
  {
    header: "Why",
    cell: (row) => <span className="muted">{row.reason}</span>,
  },
  {
    header: "",
    cell: (row) =>
      row.state === "PENDING" ? (
        <Pill tone="amber">Awaiting a decision</Pill>
      ) : row.state === "APPROVED" ? (
        <Pill tone="blue">Approved, not yet used</Pill>
      ) : row.state === "USED" ? (
        <Pill tone="grey">Spent</Pill>
      ) : (
        <Pill tone="red">Refused</Pill>
      ),
  },
];
