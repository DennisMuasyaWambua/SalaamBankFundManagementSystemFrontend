"use client";

import { useEffect, useState } from "react";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  closeFacility,
  fetchRepaymentSchedule,
  recordFacilityRepayment,
  updateFacilityProfitSplit,
} from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type {
  FacilityOutcome,
  PrivateFinancingRepayment,
  PrivateFinancingSchedule,
} from "@/lib/types";

/**
 * A private financing facility's repayment schedule, and the three moves the
 * desk makes over its life: collecting a repayment as it falls due, closing
 * the facility out, and renegotiating how its profit divides.
 *
 * All three live inside the schedule rather than on the register's rows, so
 * nothing is ever actioned blind: a repayment is a specific numbered
 * instalment with its own principal and profit, and closing a facility out
 * turns on how much is still owing. Both are on screen when you act on them.
 *
 * A facility differs from a fixed deposit in ways the table has to show: the
 * principal comes back piece by piece rather than once at maturity, so the
 * balance reduces and the profit earned reduces with it; nothing is withheld
 * and no custody is charged, so the profit divides straight; and SIBK takes
 * the larger share rather than the smaller.
 */

/* ---- Loading ---- */

function useSchedule(orderID: string, open: boolean, reloadKey: number) {
  const [data, setData] = useState<PrivateFinancingSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchRepaymentSchedule(orderID)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((problem) => {
        if (cancelled) return;
        setError(
          problem instanceof ApiError
            ? problem.message
            : "The repayment schedule could not be read",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [orderID, open, reloadKey]);

  return { data, error };
}

/* ---- The terms, stated rather than assumed ---- */

function TermsNote({ schedule }: { schedule: PrivateFinancingSchedule }) {
  const { terms } = schedule;

  return (
    <p className="muted mt-0">
      Profit = balance still owing × {formatPercent(schedule.profit_rate, 2)} a year ÷{" "}
      {terms.periods_per_year} periods — a reducing balance, so an early repayment carries more
      profit than a late one. Principal returns in {terms.repayments}{" "}
      {terms.repayment_frequency.toLowerCase()} instalments
      {terms.periods_per_year === 24 ? ", on the 15th and the last day of each month" : ""}.
      Nothing is withheld at source, and the custodian takes{" "}
      {formatPercent(terms.custody_fee_pct, 2)} of the profit earned — charged on the profit, not
      on the principal. What is left divides: client takes{" "}
      {formatPercent(terms.client_share_pct, 0)}, SIBK {formatPercent(terms.firm_share_pct, 0)}.{" "}
      {terms.overridden ? (
        <Pill tone="amber">On this facility&rsquo;s own terms</Pill>
      ) : (
        <span>On the firm&rsquo;s standard terms.</span>
      )}
    </p>
  );
}

/* ---- The table ---- */

function RepaymentTable({
  schedule,
  onCollect,
  collectingPeriod,
}: {
  schedule: PrivateFinancingSchedule;
  /** Omit where the viewer may not collect, or the facility is closed. */
  onCollect?: () => void;
  collectingPeriod?: string | null;
}) {
  const { repayments, currency } = schedule;
  const money = (value: number) => formatMoney(value, currency);

  if (repayments.length === 0) {
    return (
      <p className="muted">
        This facility carries no repayment schedule. Capture the number of repayments against it
        first.
      </p>
    );
  }

  // The one repayment a collection actually moves: the first that has fallen
  // due and has not been collected. Collected ones are a prefix — a
  // collection always advances from the start of the term — so there is at
  // most one, and every row after it is waiting its turn.
  const nextDue = repayments.find((row) => row.due && !row.collected)?.period;

  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>Due</th>
            <th className="text-right" title="What is still owing before this repayment">
              Opening balance
            </th>
            <th className="text-right">Principal</th>
            <th className="text-right" title="Worked out on the opening balance above">
              Profit
            </th>
            <th
              className="text-right"
              title="The custodian's cut of the profit earned, taken off before the split"
            >
              Custody fee
            </th>
            <th className="text-right" title="Profit less the custody fee — what there is to share">
              Net profit
            </th>
            <th className="text-right" title="Principal and gross profit — what the borrower pays">
              Total due
            </th>
            <th className="text-right">Client share</th>
            <th className="text-right">SIBK share</th>
            <th className="text-right">Closing balance</th>
            <th>State</th>
            {onCollect ? <th>Collect</th> : null}
          </tr>
        </thead>
        <tbody>
          {repayments.map((row) => (
            <tr key={row.number}>
              <td className="font-semibold">{row.number}</td>
              <td className="whitespace-nowrap">{formatDate(row.due_date)}</td>
              <td className="text-right whitespace-nowrap muted">{money(row.opening_balance)}</td>
              <td className="text-right whitespace-nowrap">{money(row.principal)}</td>
              <td className="text-right whitespace-nowrap">{money(row.profit)}</td>
              <td className="text-right whitespace-nowrap muted">{money(row.custody_fee)}</td>
              <td className="text-right whitespace-nowrap">{money(row.net_profit)}</td>
              <td className="text-right whitespace-nowrap font-semibold">{money(row.total)}</td>
              <td className="text-right whitespace-nowrap">{money(row.client_share)}</td>
              <td className="text-right whitespace-nowrap">{money(row.firm_share)}</td>
              <td className="text-right whitespace-nowrap muted">{money(row.closing_balance)}</td>
              <td>
                {row.due ? <Pill tone="green">Due</Pill> : <Pill tone="grey">Scheduled</Pill>}
              </td>
              {onCollect ? (
                <td className="whitespace-nowrap">
                  <CollectCell
                    row={row}
                    isNext={row.period === nextDue}
                    busy={collectingPeriod === row.period}
                    onCollect={onCollect}
                  />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={3}>Total</td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_principal)}</td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_profit)}</td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_custody_fee)}</td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_net_profit)}</td>
            <td className="text-right whitespace-nowrap">
              {money(schedule.total_principal + schedule.total_profit)}
            </td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_client_share)}</td>
            <td className="text-right whitespace-nowrap">{money(schedule.total_firm_share)}</td>
            <td />
            <td />
            {onCollect ? <td /> : null}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CollectCell({
  row,
  isNext,
  busy,
  onCollect,
}: {
  row: PrivateFinancingRepayment;
  isNext: boolean;
  busy: boolean;
  onCollect: () => void;
}) {
  if (row.collected) return <Pill tone="green">Collected</Pill>;
  if (!row.due) return <span className="muted">—</span>;
  if (!isNext) {
    return (
      <span className="muted" title="An earlier repayment has to be collected first">
        Waiting
      </span>
    );
  }
  return (
    <button
      type="button"
      className="btn-secondary !py-1 !px-2"
      disabled={busy}
      onClick={(event) => {
        event.stopPropagation();
        onCollect();
      }}
    >
      {busy ? "Collecting…" : "Collect"}
    </button>
  );
}

/* ---- Changing the split ---- */

function SplitEditor({
  schedule,
  onChanged,
}: {
  schedule: PrivateFinancingSchedule;
  onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(schedule.terms.client_share_pct));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(next) && next >= 0 && next <= 100;
  const affected = schedule.repayments.filter((row) => !row.collected).length;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateFacilityProfitSplit(schedule.order_id, next);
      onChanged(
        `Split changed to ${formatPercent(next, 0)} client / ${formatPercent(100 - next, 0)} SIBK. ` +
          `It applies to the ${affected} repayment${affected === 1 ? "" : "s"} not yet collected.`,
      );
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The split could not be changed");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
        Change profit split
      </button>
    );
  }

  return (
    <div className="rounded border p-3">
      <FormError message={error} />
      <p className="mt-0">
        <b>Change the profit split.</b> Repayments already collected were divided on the split in
        force at the time and are not rewritten — this applies to the {affected} not yet
        collected.
      </p>
      <Field label="Client share %">
        <Input
          type="number"
          min={0}
          max={100}
          step="0.01"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <p className={valid ? "muted" : "text-negative"}>
        {valid ? (
          <>
            {formatPercent(schedule.terms.client_share_pct, 0)} →{" "}
            <b>{formatPercent(next, 0)}</b> client ·{" "}
            {formatPercent(schedule.terms.firm_share_pct, 0)} →{" "}
            <b>{formatPercent(100 - next, 0)}</b> SIBK
          </>
        ) : (
          "The client's share must be between 0 and 100."
        )}
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={!valid || saving} onClick={save}>
          {saving ? "Saving…" : "Change split"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setValue(String(schedule.terms.client_share_pct));
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ---- Closing the facility out ---- */

function CloseFacility({
  schedule,
  onClosed,
}: {
  schedule: PrivateFinancingSchedule;
  onClosed: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<FacilityOutcome | null>(null);
  const [effectiveDate, setEffectiveDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const owing = formatMoney(schedule.outstanding, schedule.currency);

  async function confirm() {
    if (!outcome) return;
    setSaving(true);
    setError(null);
    try {
      await closeFacility(schedule.order_id, outcome, effectiveDate);
      onClosed(
        outcome === "paid_off"
          ? `Facility settled. Everything still owing — ${owing} of principal and the profit earned to the effective date — has been collected.`
          : `Facility written off. ${owing} has been charged off as irrecoverable.`,
      );
      setOpen(false);
      setOutcome(null);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The facility could not be closed");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        Close facility
      </button>
    );
  }

  return (
    <div className="rounded border p-3">
      <FormError message={error} />
      <p className="mt-0">
        <b>Close this facility out.</b> {owing} is still owing. This cannot be undone — a closed
        facility is not reopened, only raised afresh. The two outcomes are opposite events in the
        ledger, so say which one this is.
      </p>

      <div className="flex flex-col gap-2">
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name={`outcome-${schedule.order_id}`}
            checked={outcome === "paid_off"}
            onChange={() => setOutcome("paid_off")}
          />
          <span>
            <b>Paid off</b> — the borrower settled it. Everything still owing is collected:
            principal back into custody, and the profit earned to the effective date recognised
            and split.
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name={`outcome-${schedule.order_id}`}
            checked={outcome === "written_off"}
            onChange={() => setOutcome("written_off")}
          />
          <span>
            <b>Written off</b> — the money will not be recovered. {owing} is charged off as
            irrecoverable and the receivable cleared. No profit is recognised: it was never
            earned.
          </span>
        </label>
      </div>

      <div className="mt-2">
        <Field
          label="Effective date"
          hint="Left blank, the closure is dated today. On a payoff this also decides how much profit has accrued to be collected."
        >
          <Input
            type="date"
            value={effectiveDate}
            onChange={(event) => setEffectiveDate(event.target.value)}
          />
        </Field>
      </div>

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          className="btn-primary"
          disabled={!outcome || saving}
          onClick={confirm}
        >
          {saving
            ? "Closing…"
            : outcome === "written_off"
              ? "Write the facility off"
              : "Settle the facility"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={saving}
          onClick={() => {
            setOpen(false);
            setOutcome(null);
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/* ---- The whole schedule ---- */

export function FacilitySchedule({
  schedule,
  canAct,
  onCollect,
  collectingPeriod,
  onChanged,
}: {
  schedule: PrivateFinancingSchedule;
  canAct: boolean;
  onCollect: () => void;
  collectingPeriod: string | null;
  onChanged: (message: string) => void;
}) {
  const money = (value: number) => formatMoney(value, schedule.currency);
  const open = schedule.status === "APPROVED";

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Principal advanced" value={money(schedule.principal)} />
        <KpiCard
          label="Still owing"
          value={money(schedule.outstanding)}
          hint={`${money(schedule.principal_repaid_to_date)} repaid`}
          tone={schedule.outstanding > 0 ? "neutral" : "positive"}
        />
        <KpiCard
          label="Profit collected"
          value={money(schedule.profit_received_to_date)}
          hint={`${money(schedule.total_profit)} over the whole term`}
        />
        <KpiCard
          label="Profit split"
          value={`${formatPercent(schedule.terms.client_share_pct, 0)} / ${formatPercent(schedule.terms.firm_share_pct, 0)}`}
          hint="Client / SIBK"
        />
      </Grid>

      <TermsNote schedule={schedule} />

      <RepaymentTable
        schedule={schedule}
        onCollect={canAct && open ? onCollect : undefined}
        collectingPeriod={collectingPeriod}
      />

      {canAct && open ? (
        <div className="flex flex-wrap gap-2 mt-3">
          <SplitEditor schedule={schedule} onChanged={onChanged} />
          <CloseFacility schedule={schedule} onClosed={onChanged} />
        </div>
      ) : !open ? (
        <p className="muted">
          This facility is no longer open ({schedule.status.toLowerCase()}), so there is nothing
          left to collect or change on it.
        </p>
      ) : null}
    </>
  );
}

export function FacilityScheduleButton({
  orderID,
  name,
  label = "Repayment schedule",
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the facility is called, for the dialog's heading. */
  name: string;
  label?: string;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [collectingPeriod, setCollectingPeriod] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { data, error } = useSchedule(orderID, open, reloadKey);

  const canAct = can(PERMISSIONS.ordersCreate);

  function reload(note: string) {
    setMessage(note);
    setActionError(null);
    setReloadKey((key) => key + 1);
  }

  // The server always collects whichever repayment is actually next, which is
  // the one row carrying the button — so the two can never name different
  // instalments. The period is tracked only so that row alone shows busy.
  async function onCollect() {
    const period = data?.repayments.find((row) => row.due && !row.collected)?.period ?? null;
    setCollectingPeriod(period);
    setActionError(null);
    try {
      const result = await recordFacilityRepayment(orderID);
      setMessage(
        result.collected
          ? `${formatMoney(result.total, result.currency)} collected for ${result.period} — ` +
              `${formatMoney(result.principal, result.currency)} principal and ` +
              `${formatMoney(result.profit, result.currency)} profit. ` +
              `${formatMoney(result.outstanding, result.currency)} still owing.`
          : result.message,
      );
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setActionError(
        cause instanceof ApiError ? cause.message : "The repayment could not be collected",
      );
      setMessage(null);
    } finally {
      setCollectingPeriod(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setMessage(null);
          setActionError(null);
          setOpen(true);
        }}
      >
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Repayment schedule — ${name}`}
        description={
          data
            ? `${data.client_name || "Unassigned client"} · ${data.portfolio_name} · ${data.structure || "Private financing"}`
            : "Repayment by repayment over the facility's own term."
        }
      >
        <FormError message={error || actionError} />
        <FormSuccess message={message} />
        {data ? (
          <FacilitySchedule
            schedule={data}
            canAct={canAct}
            onCollect={onCollect}
            collectingPeriod={collectingPeriod}
            onChanged={reload}
          />
        ) : error ? null : (
          <p className="muted">Working out the schedule…</p>
        )}
      </Modal>
    </>
  );
}
