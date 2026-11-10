"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  generateContractNotes,
  issueContractNote,
  recordContractNoteDelivery,
} from "@/lib/api/settlements";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { ContractNoteDeliveryMethod, ContractNoteLine, SettlementsView } from "@/lib/types";

/**
 * Contract notes and the settlements they carry — Conduct of Business
 * reg 14: a note confirms an executed trade to its client, and must not be
 * issued later than the end of the next trading day.
 *
 * Two dates sit on every row because they answer different questions. The
 * due date is the regulation's deadline, counted on the business calendar —
 * the next trading day after a Friday trade is Monday, and after a gazetted
 * holiday it is whatever the calendar says. The settlement date is when the
 * money actually moves, from the asset class's own cycle over the same
 * calendar. Neither is worked out here; both come off the server.
 */
export function SettlementsWorkspace({ view }: { view: SettlementsView }) {
  const { can } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [delivering, setDelivering] = useState<ContractNoteLine | null>(null);

  const canAct = can(PERMISSIONS.ordersCreate);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The contract note could not be updated");
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    setBusy("generate");
    setError(null);
    setMessage(null);
    try {
      const result = await generateContractNotes();
      const unraisable = result.unraisable?.length ?? 0;
      setMessage(
        `${formatNumber(result.raised)} note(s) raised, ${formatNumber(result.skipped)} trade(s) already confirmed` +
          (unraisable > 0 ? `. ${formatNumber(unraisable)} trade(s) carry no trade date and cannot be confirmed yet.` : "."),
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Contract notes could not be generated");
    } finally {
      setBusy(null);
    }
  }

  function action(line: ContractNoteLine) {
    if (!canAct) return null;
    if (line.status === "DRAFT") {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          disabled={busy === line.id}
          onClick={() => run(line.id, () => issueContractNote(line.id))}
        >
          {busy === line.id ? "Issuing…" : "Issue"}
        </button>
      );
    }
    if (line.status === "ISSUED" || line.status === "FAILED") {
      return (
        <button
          type="button"
          className="btn-secondary !py-1 !px-2"
          onClick={() => {
            setMessage(null);
            setError(null);
            setDelivering(line);
          }}
        >
          {line.status === "FAILED" ? "Retry delivery" : "Log delivery"}
        </button>
      );
    }
    return null;
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Past the deadline"
          value={formatNumber(view.late)}
          tone={view.late > 0 ? "negative" : "positive"}
          hint="Issued late, or still unissued past the next trading day"
        />
        <KpiCard
          label="Awaiting issue"
          value={formatNumber(view.awaiting_issue)}
          hint="Raised, not yet sent to the client"
        />
        <KpiCard
          label="Awaiting delivery log"
          value={formatNumber(view.awaiting_delivery)}
          hint="Issued, with no delivery recorded against it"
        />
        <KpiCard
          label="Pending settlement"
          value={formatNumber(view.pending_settlement)}
          hint="Trades whose settlement date has not arrived"
        />
      </Grid>

      {canAct ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" disabled={busy === "generate"} onClick={generate}>
            {busy === "generate" ? "Generating…" : "Generate contract notes"}
          </button>
          <span className="muted">
            Raises a note for every approved trade that has not got one. One note per trade, so
            running it again confirms nothing twice.
          </span>
        </div>
      ) : null}
      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        className="mt-3.5"
        title="Contract notes"
        action={<span className="muted">Conduct of Business reg 14 · earliest trade first</span>}
      >
        <p className="muted mt-0">
          The due date is the end of the next <em>trading</em> day after the trade, counted on the
          Kenyan business calendar rather than by adding a day — so a Friday trade is due Monday,
          and a trade before a gazetted holiday is due after it. A row marked{" "}
          <Pill tone="red">Late</Pill> is a reg 14 exposure: either it went out after the deadline,
          or the deadline has passed and it has not gone out at all.
        </p>
        <DataTable
          columns={columns(action)}
          rows={view.lines ?? []}
          rowKey={(row) => row.id}
          empty="No contract note has been raised. Generate them from the approved trades above."
        />
      </Card>

      {delivering ? (
        <DeliveryModal
          line={delivering}
          onClose={() => setDelivering(null)}
          onLogged={(note) => {
            setDelivering(null);
            setMessage(note);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

const columns = (
  action: (line: ContractNoteLine) => ReactNode,
): Column<ContractNoteLine>[] => [
  { header: "Note", cell: (row) => row.reference },
  {
    header: "Trade",
    cell: (row) => (
      <span>
        {row.order_number}
        <span className="muted block text-[10px]">
          {row.side} {row.instrument_id}
        </span>
      </span>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || <span className="muted">—</span> },
  { header: "Portfolio", cell: (row) => row.portfolio_name || <span className="muted">—</span> },
  {
    header: "Amount",
    cell: (row) => formatMoney(row.amount, row.currency),
    align: "right",
  },
  { header: "Traded", cell: (row) => formatDate(row.trade_date) },
  {
    header: "Due",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {formatDate(row.due_date)}
        {row.late ? (
          <span className="block">
            <Pill tone="red">Late</Pill>
          </span>
        ) : row.due_today ? (
          <span className="block">
            <Pill tone="amber">Due today</Pill>
          </span>
        ) : null}
      </span>
    ),
  },
  {
    header: "Settles",
    cell: (row) =>
      row.settlement_date ? (
        <span className="whitespace-nowrap">
          {formatDate(row.settlement_date)}
          {row.settlement_assumed ? (
            <span
              className="muted block text-[10px]"
              title="No settlement cycle is on file for this asset class, so the trade was treated as settling same-day. Set one under Reference Data & Calendars."
            >
              assumed T+0
            </span>
          ) : null}
        </span>
      ) : (
        <span className="muted">—</span>
      ),
  },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  {
    header: "Delivery",
    cell: (row) =>
      row.delivered_at ? (
        <span className="whitespace-nowrap">
          {formatDate(row.delivered_at)}
          <span className="muted block text-[10px]">
            {row.delivery_method}
            {row.delivery_reference ? ` · ${row.delivery_reference}` : ""}
          </span>
        </span>
      ) : (
        <span className="muted">—</span>
      ),
  },
  { header: "", align: "right", cell: action },
];

const DELIVERY_METHODS: ContractNoteDeliveryMethod[] = ["EMAIL", "PORTAL", "POST", "HAND"];

/** The delivery log reg 14 asks for — including a delivery that failed. */
function DeliveryModal({
  line,
  onClose,
  onLogged,
}: {
  line: ContractNoteLine;
  onClose: () => void;
  onLogged: (message: string) => void;
}) {
  const [method, setMethod] = useState<ContractNoteDeliveryMethod>("EMAIL");
  const [deliveredOn, setDeliveredOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!deliveredOn) {
      setError("Enter the date delivery was attempted.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await recordContractNoteDelivery(line.id, {
        method,
        delivered_on: deliveredOn,
        to: to.trim() || undefined,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        failed,
      });
      onLogged(
        failed
          ? `${line.reference} recorded as not delivered.`
          : `${line.reference} logged as delivered by ${method}.`,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The delivery could not be logged");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delivery — ${line.reference}`}
      description={`${line.order_number}, traded ${formatDate(line.trade_date)}. Records how the confirmation reached the client, which is the evidence reg 14 asks to be logged.`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn-primary" disabled={saving} onClick={confirm}>
            {saving ? "Recording…" : failed ? "Record failure" : "Log delivery"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Method">
          <Select
            value={method}
            onChange={(event) => setMethod(event.target.value as ContractNoteDeliveryMethod)}
          >
            {DELIVERY_METHODS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input
            type="date"
            value={deliveredOn}
            onChange={(event) => setDeliveredOn(event.target.value)}
          />
        </Field>
        <Field label="Sent to" hint="The address, portal account or person it went to.">
          <Input value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <Field label="Reference" hint="Message id, postal reference, portal receipt.">
          <Input value={reference} onChange={(event) => setReference(event.target.value)} />
        </Field>
      </FormGrid>
      <Field label="Notes" full hint="Optional.">
        <Textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
      </Field>
      <label className="flex items-center gap-2 mt-2">
        <input type="checkbox" checked={failed} onChange={(event) => setFailed(event.target.checked)} />
        <span>
          It did not arrive — a bounced address or a returned letter. Logged as a failure rather
          than left looking delivered.
        </span>
      </label>
    </Modal>
  );
}
