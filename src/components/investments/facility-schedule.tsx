"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormSuccess, Input, Select } from "@/components/ui/form";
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
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type {
  FacilityOutcome,
  PrivateFinancingPeriod,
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
 * The table reads the way the desk's own workbook does, which is why it is
 * more than a list of rows:
 *
 *   - A semi-monthly facility repays twice a month, so the term can be read a
 *     repayment at a time or a month at a time — twenty-four lines a year or
 *     twelve. Both are the same money; the rollup comes from the server, so
 *     the two views can never disagree with each other or with what is
 *     actually billed.
 *   - A four-year facility is ninety-six repayments, so the term breaks into
 *     facility years and one year can be singled out.
 *   - What the borrower pays and what the firm earns are two readings of the
 *     same schedule, so the profit distribution — the custodian's cut, the
 *     split, each side's share — folds away.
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

/* ---- Reading the terms back in words ---- */

const REDUCING = "reducing_balance";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "2026-08" as "Aug 2026". */
function monthInWords(period: string): string {
  const [year, month] = period.split("-");
  return `${MONTH_NAMES[Number(month) - 1] ?? month} ${year}`;
}

function ordinalSuffix(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][day % 10] ?? "th";
}

/**
 * The two days of the month a semi-monthly facility repays on, as words:
 * "the 12th and the 24th". Empty on every other cadence.
 *
 * 31 is how month-end is captured — a day past the end of a short month
 * clamps to its last — so it reads back as month-end, not as "the 31st",
 * which February never has.
 */
function semiMonthlyDaysInWords(days: number[] | undefined): string {
  if (!days || days.length !== 2) return "";
  const asWords = (day: number) =>
    day >= 31 ? "the last day of the month" : `the ${day}${ordinalSuffix(day)}`;
  return `${asWords(days[0])} and ${asWords(days[1])}`;
}

function TermsNote({ schedule }: { schedule: PrivateFinancingSchedule }) {
  const { terms } = schedule;
  const money = (value: number) => formatMoney(value, schedule.currency);
  const flat = terms.profit_basis !== REDUCING;
  const days = semiMonthlyDaysInWords(terms.semi_monthly_days);

  return (
    <>
      <p className="muted mt-0">
        {flat ? (
          <>
            The term&rsquo;s whole profit is struck once — {money(schedule.financed_principal)} ×{" "}
            {formatPercent(schedule.profit_rate, 2)} a year × {terms.years} years ={" "}
            {money(schedule.total_profit)} — and divided evenly, so every repayment is the same{" "}
            {money(schedule.payment_per_repayment)}. The last absorbs the rounding, so the
            principal and the cost price both close at zero.
          </>
        ) : (
          <>
            <b>Reducing balance.</b> Profit = the balance still owing ×{" "}
            {formatPercent(schedule.profit_rate, 2)} a year ÷ {terms.periods_per_year} periods, so
            an early repayment carries more profit than a late one.
          </>
        )}{" "}
        Principal returns in {terms.repayments} {terms.repayment_frequency.toLowerCase()}{" "}
        instalments{days ? `, on ${days}` : ""}.
        {schedule.advance > 0 ? (
          <>
            {" "}
            {money(schedule.advance)} was paid over at the outset, so it is never financed and
            never scheduled: {money(schedule.financed_principal)} of the{" "}
            {money(schedule.principal)} principal amortises here.
          </>
        ) : null}{" "}
        Nothing is withheld at source, and the custodian takes{" "}
        {formatPercent(terms.custody_fee_pct, 2)} of the profit earned — charged on the profit, not
        on the principal. What is left divides: client{" "}
        {formatPercent(terms.client_share_pct, 0)}, SIBK {formatPercent(terms.firm_share_pct, 0)}.{" "}
        {terms.overridden ? (
          <Pill tone="amber">On this facility&rsquo;s own terms</Pill>
        ) : (
          <span>On the firm&rsquo;s standard terms.</span>
        )}
      </p>
      {terms.share_changes && terms.share_changes.length > 0 ? (
        <p className="muted">
          <b>Split renegotiated.</b> Base {formatPercent(terms.client_share_pct, 0)} to the client
          {terms.share_changes.map((change) => (
            <span key={change.effective_from}>
              {" · "}from {monthInWords(change.effective_from)}{" "}
              <b>{formatPercent(change.client_share_pct, 0)}</b>
            </span>
          ))}
          . Each change applies from the start of the month it names, to every repayment falling
          then or later. Earlier ones keep the split they were divided on and are not restated.
        </p>
      ) : null}
    </>
  );
}

/* ---- One row of the table, whichever view is showing ---- */

/**
 * The two views are the same schedule counted differently, so they flatten
 * onto one row shape and the table is written once. Only a single repayment
 * can be collected — a month is two of them on a semi-monthly facility — so
 * `period` is carried only where the row is one repayment.
 */
interface ScheduleRow {
  key: string;
  number: number;
  /** The repayment's due date, or the month's two of them. */
  when: string;
  facilityYear: number;
  openingBalance: number;
  principal: number;
  profit: number;
  total: number;
  closingBalance: number;
  endingBalance: number;
  custodyFee: number;
  netProfit: number;
  clientShare: number;
  firmShare: number;
  /** Every split the row was divided on. More than one only where a run
   *  straddles a renegotiation, which a month-boundary change cannot. */
  sharePcts: number[];
  due: boolean;
  collected: boolean;
  /** Set only on a single repayment, the only thing collectable. */
  period?: string;
}

const VIEW_REPAYMENT = "repayment";
const VIEW_MONTH = "month";
type View = typeof VIEW_REPAYMENT | typeof VIEW_MONTH;

function repaymentRow(row: PrivateFinancingRepayment): ScheduleRow {
  return {
    key: `r${row.number}`,
    number: row.number,
    when: formatDate(row.due_date),
    facilityYear: row.facility_year,
    openingBalance: row.opening_balance,
    principal: row.principal,
    profit: row.profit,
    total: row.total,
    closingBalance: row.closing_balance,
    endingBalance: row.ending_balance,
    custodyFee: row.custody_fee,
    netProfit: row.net_profit,
    clientShare: row.client_share,
    firmShare: row.firm_share,
    sharePcts: [row.client_share_pct],
    due: row.due,
    collected: row.collected,
    period: row.period,
  };
}

function periodRow(row: PrivateFinancingPeriod): ScheduleRow {
  // "12 & 24 Aug 2026" — the days the month's repayments fell, against the
  // month itself, which is how the workbook's monthly view reads.
  const dayNumbers = row.due_dates
    .map((date) => Number(date.slice(8, 10)))
    .filter((day) => Number.isFinite(day));
  const when =
    dayNumbers.length > 1
      ? `${dayNumbers.join(" & ")} ${row.label}`
      : formatDate(row.due_dates[0]);

  return {
    key: `m${row.number}`,
    number: row.number,
    when,
    facilityYear: row.facility_year,
    openingBalance: row.opening_balance,
    principal: row.principal,
    profit: row.profit,
    total: row.total,
    closingBalance: row.closing_balance,
    endingBalance: row.ending_balance,
    custodyFee: row.custody_fee,
    netProfit: row.net_profit,
    clientShare: row.client_share,
    firmShare: row.firm_share,
    sharePcts: row.client_share_pcts,
    due: row.due,
    collected: row.collected,
  };
}

/** The split a row was divided on, as "30 / 70" — or every figure in play
 *  where a run straddles a renegotiation. */
function splitInWords(pcts: number[]): string {
  if (pcts.length === 0) return "—";
  if (pcts.length === 1) return `${pcts[0]} / ${Math.round((100 - pcts[0]) * 100) / 100}`;
  return pcts.join(" → ");
}

/* ---- The table ---- */

function ScheduleTable({
  schedule,
  rows,
  grouped,
  showDistribution,
  onCollect,
  collectingPeriod,
}: {
  schedule: PrivateFinancingSchedule;
  rows: ScheduleRow[];
  /** Break the term into facility years. Off once one year is singled out:
   *  every row then belongs to it, and a heading says nothing. */
  grouped: boolean;
  showDistribution: boolean;
  /** Omit where the viewer may not collect, the facility is closed, or the
   *  rows are months rather than single repayments. Takes the day the money
   *  came in, which the row's own date field supplies. */
  onCollect?: (collectedOn: string) => void;
  collectingPeriod?: string | null;
}) {
  const money = (value: number) => formatMoney(value, schedule.currency);
  const reducing = schedule.terms.profit_basis === REDUCING;

  if (rows.length === 0) {
    return <p className="muted">No repayment falls in this part of the term.</p>;
  }

  // The one repayment a collection actually moves: the first that has fallen
  // due and has not been collected. Collected ones are a prefix — a
  // collection always advances from the start of the term — so there is at
  // most one, and every row after it is waiting its turn.
  const nextDue = schedule.repayments.find((row) => row.due && !row.collected)?.period;

  const total = (pick: (row: ScheduleRow) => number) =>
    Math.round(rows.reduce((sum, row) => sum + pick(row), 0) * 100) / 100;

  // Each facility year's own totals, for the heading that opens it.
  const yearTotals = new Map(schedule.years.map((year) => [year.facility_year, year]));
  // What a year heading leaves to fill after its three money columns.
  const trailingColumns = 2 + (showDistribution ? 5 : 0) + (onCollect ? 1 : 0);

  return (
    <div className="overflow-x-auto">
      <table className="table table-dense">
        <thead>
          <tr>
            <th>#</th>
            <th>Due</th>
            {reducing ? (
              <th className="text-right" title="What is still owing before this repayment">
                Opening balance
              </th>
            ) : null}
            <th className="text-right">Principal</th>
            <th
              className="text-right"
              title="Principal and gross profit together — what the borrower pays over"
            >
              Payment
            </th>
            <th
              className="text-right"
              title={
                reducing
                  ? "Worked out on the opening balance"
                  : "The term's profit, divided evenly between its repayments"
              }
            >
              Profit
            </th>
            <th className="text-right" title="Principal still owing once this repayment is in">
              Outstanding principal
            </th>
            <th
              className="text-right"
              title="What is left of the whole cost price — principal and profit — once this is in"
            >
              Ending balance
            </th>
            {showDistribution ? (
              <>
                <th
                  className="text-right"
                  title="The custodian's cut of the profit earned, taken off before the split"
                >
                  Custody fee
                </th>
                <th
                  className="text-right"
                  title="Profit less the custody fee — what there is to share"
                >
                  Net profit
                </th>
                <th className="text-right" title="The split this row was divided on">
                  Client / SIBK %
                </th>
                <th className="text-right">Client share</th>
                <th className="text-right">SIBK share</th>
              </>
            ) : null}
            {onCollect ? <th>Collect</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            // A year opens where the row before it belonged to another one,
            // read off the rows themselves rather than carried in a
            // variable the render mutates.
            const opensYear =
              grouped && (index === 0 || rows[index - 1].facilityYear !== row.facilityYear);
            const year = yearTotals.get(row.facilityYear);

            return (
              <Fragment key={row.key}>
                {opensYear ? (
                  <tr className="bg-[#e4efea] font-semibold">
                    <td colSpan={reducing ? 3 : 2}>Year {row.facilityYear}</td>
                    <td className="text-right whitespace-nowrap">
                      {year ? money(year.principal) : ""}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {year ? money(year.total) : ""}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {year ? money(year.profit) : ""}
                    </td>
                    <td colSpan={trailingColumns} />
                  </tr>
                ) : null}
                <tr>
                  <td className="font-semibold">{row.number}</td>
                  <td className="whitespace-nowrap">{row.when}</td>
                  {reducing ? (
                    <td className="text-right whitespace-nowrap muted">
                      {money(row.openingBalance)}
                    </td>
                  ) : null}
                  <td className="text-right whitespace-nowrap">{money(row.principal)}</td>
                  <td className="text-right whitespace-nowrap font-semibold">
                    {money(row.total)}
                  </td>
                  <td className="text-right whitespace-nowrap">{money(row.profit)}</td>
                  <td className="text-right whitespace-nowrap muted">
                    {money(row.closingBalance)}
                  </td>
                  <td className="text-right whitespace-nowrap muted">
                    {money(row.endingBalance)}
                  </td>
                  {showDistribution ? (
                    <>
                      <td className="text-right whitespace-nowrap muted">
                        {money(row.custodyFee)}
                      </td>
                      <td className="text-right whitespace-nowrap">{money(row.netProfit)}</td>
                      <td className="text-right whitespace-nowrap muted">
                        {splitInWords(row.sharePcts)}
                      </td>
                      <td className="text-right whitespace-nowrap">{money(row.clientShare)}</td>
                      <td className="text-right whitespace-nowrap">{money(row.firmShare)}</td>
                    </>
                  ) : null}
                  {onCollect ? (
                    <td className="whitespace-nowrap">
                      <CollectCell
                        row={row}
                        isNext={row.period !== undefined && row.period === nextDue}
                        busy={collectingPeriod === row.period}
                        onCollect={onCollect}
                      />
                    </td>
                  ) : null}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={reducing ? 3 : 2}>Total ({rows.length})</td>
            <td className="text-right whitespace-nowrap">{money(total((row) => row.principal))}</td>
            <td className="text-right whitespace-nowrap">{money(total((row) => row.total))}</td>
            <td className="text-right whitespace-nowrap">{money(total((row) => row.profit))}</td>
            <td />
            <td />
            {showDistribution ? (
              <>
                <td className="text-right whitespace-nowrap">
                  {money(total((row) => row.custodyFee))}
                </td>
                <td className="text-right whitespace-nowrap">
                  {money(total((row) => row.netProfit))}
                </td>
                <td />
                <td className="text-right whitespace-nowrap">
                  {money(total((row) => row.clientShare))}
                </td>
                <td className="text-right whitespace-nowrap">
                  {money(total((row) => row.firmShare))}
                </td>
              </>
            ) : null}
            {onCollect ? <td /> : null}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * The collect control, on the one row a collection actually moves.
 *
 * It carries its own date, because cash is banked on a day and routinely
 * recorded a day or two later: the date is what the postings are dated, and
 * what the schedule is read at, so a repayment banked on the 12th lands on
 * the 12th however late it is keyed in. It defaults to today, which is the
 * ordinary case, and the service refuses a future one.
 */
function CollectCell({
  row,
  isNext,
  busy,
  onCollect,
}: {
  row: ScheduleRow;
  isNext: boolean;
  busy: boolean;
  onCollect: (collectedOn: string) => void;
}) {
  const [collectedOn, setCollectedOn] = useState(today());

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
    <div className="flex items-center gap-1.5">
      <Input
        type="date"
        aria-label="Date collected"
        title="The day the money came in. Postings carry this date."
        className="!py-1 !px-1.5 !w-[8.5rem]"
        value={collectedOn}
        max={today()}
        disabled={busy}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => setCollectedOn(event.target.value)}
      />
      <button
        type="button"
        className="btn-secondary !py-1 !px-2"
        disabled={busy || !collectedOn}
        onClick={(event) => {
          event.stopPropagation();
          onCollect(collectedOn);
        }}
      >
        {busy ? "Collecting…" : "Collect"}
      </button>
    </div>
  );
}

/** Today as YYYY-MM-DD, in the viewer's own calendar. */
function today(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/* ---- Changing the split ---- */

/** The current month, as YYYY-MM — what a renegotiation defaults to taking
 *  effect from, which is the ordinary case: a change agreed now. */
function thisMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The renegotiation form. Opening and closing it belongs to the caller, so
 * the button that opens it can sit in the toolbar beside Excel while the
 * form itself opens full width underneath — rather than expanding inside
 * the toolbar and pushing the other controls onto another line.
 */
function SplitPanel({
  schedule,
  onChanged,
  onClose,
}: {
  schedule: PrivateFinancingSchedule;
  onChanged: (message: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(String(schedule.terms.client_share_pct));
  const [from, setFrom] = useState(thisMonth());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = Number(value);
  const valid =
    value.trim() !== "" &&
    Number.isFinite(next) &&
    next >= 0 &&
    next <= 100 &&
    /^\d{4}-\d{2}$/.test(from);

  // What the change actually moves: every repayment falling in that month or
  // later. One already collected was divided on the terms in force when it
  // was and its postings stand, so those are out whatever their date.
  const affected = schedule.repayments.filter((row) => row.period >= from && !row.collected)
    .length;
  // What the facility divides on immediately before the change bites, which
  // on a facility renegotiated before is not its base split.
  const standing =
    [...(schedule.terms.share_changes ?? [])]
      .filter((change) => change.effective_from <= from)
      .map((change) => change.client_share_pct)
      .pop() ?? schedule.terms.client_share_pct;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateFacilityProfitSplit(schedule.order_id, next, from);
      onChanged(
        `Split changed to ${formatPercent(next, 0)} client / ${formatPercent(100 - next, 0)} SIBK ` +
          `from ${monthInWords(from)}. It applies to the ${affected} repayment${
            affected === 1 ? "" : "s"
          } falling then or later; earlier ones keep the split they were divided on.`,
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The split could not be changed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded border p-3 mb-3.5">
      <FormError message={error} />
      <p className="mt-0">
        <b>Renegotiate the profit split.</b> A change takes effect from the start of the month it
        names, and applies to every repayment falling then or later. Repayments before that month
        were divided on the split in force at the time and are not rewritten — and on a facility
        repaying twice a month, both of a month&rsquo;s repayments move together.
      </p>
      <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2">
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
        <Field label="Effective from" hint="The month the new split starts applying.">
          <Input type="month" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
      </div>
      <p className={valid ? "muted" : "text-negative"}>
        {valid ? (
          <>
            From {monthInWords(from)}: {formatPercent(standing, 0)} →{" "}
            <b>{formatPercent(next, 0)}</b> client · {formatPercent(100 - standing, 0)} →{" "}
            <b>{formatPercent(100 - next, 0)}</b> SIBK. Moves {affected} repayment
            {affected === 1 ? "" : "s"}.
          </>
        ) : (
          "Give a client share between 0 and 100, and a month to apply it from."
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
            setValue(String(schedule.terms.client_share_pct));
            setFrom(thisMonth());
            setError(null);
            onClose();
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

const ALL_YEARS = "";

export function FacilitySchedule({
  schedule,
  canAct,
  onCollect,
  collectingPeriod,
  onChanged,
}: {
  schedule: PrivateFinancingSchedule;
  canAct: boolean;
  onCollect: (collectedOn: string) => void;
  collectingPeriod: string | null;
  onChanged: (message: string) => void;
}) {
  const money = (value: number) => formatMoney(value, schedule.currency);
  const open = schedule.status === "APPROVED";

  const [view, setView] = useState<View>(VIEW_REPAYMENT);
  const [year, setYear] = useState(ALL_YEARS);
  const [showDistribution, setShowDistribution] = useState(true);
  const [editingSplit, setEditingSplit] = useState(false);

  // A facility repaying once a period has nothing to roll up: the two views
  // would be the same table, so the toggle is not offered.
  const semiMonthly = schedule.terms.periods_per_year === 24;
  const activeView: View = semiMonthly ? view : VIEW_REPAYMENT;
  const days = schedule.terms.semi_monthly_days;

  const rows = useMemo(() => {
    const all =
      activeView === VIEW_MONTH
        ? schedule.months.map(periodRow)
        : schedule.repayments.map(repaymentRow);
    return year === ALL_YEARS ? all : all.filter((row) => String(row.facilityYear) === year);
  }, [activeView, schedule.months, schedule.repayments, year]);

  function exportCsv() {
    const reducing = schedule.terms.profit_basis === REDUCING;
    downloadCsv(
      `facility-${schedule.order_number || schedule.order_id}-${activeView}.csv`,
      [
        "#",
        "Due",
        ...(reducing ? ["Opening balance"] : []),
        "Principal",
        "Payment",
        "Profit",
        "Outstanding principal",
        "Ending balance",
        "Custody fee",
        "Net profit",
        "Client / SIBK %",
        "Client share",
        "SIBK share",
        "State",
      ],
      rows.map((row) => [
        row.number,
        row.when,
        ...(reducing ? [row.openingBalance] : []),
        row.principal,
        row.total,
        row.profit,
        row.closingBalance,
        row.endingBalance,
        row.custodyFee,
        row.netProfit,
        splitInWords(row.sharePcts),
        row.clientShare,
        row.firmShare,
        row.collected ? "Collected" : row.due ? "Due" : "Scheduled",
      ]),
    );
  }

  if (schedule.repayments.length === 0) {
    return (
      <>
        <TermsNote schedule={schedule} />
        <p className="muted">
          This facility carries no repayment schedule. Capture either the number of repayments or
          the facility period in years against it first.
        </p>
      </>
    );
  }

  return (
    <>
      <Grid cols={3}>
        <KpiCard
          label="Principal"
          value={money(schedule.principal)}
          hint={
            schedule.advance > 0
              ? `${money(schedule.advance)} advanced · ${money(schedule.financed_principal)} financed`
              : undefined
          }
        />
        <KpiCard
          label="Outstanding balance"
          value={money(schedule.outstanding)}
          hint={`${money(schedule.principal_repaid_to_date)} repaid`}
          tone={schedule.outstanding > 0 ? "neutral" : "positive"}
        />
        <KpiCard
          label="Profit collected"
          value={money(schedule.profit_received_to_date)}
          hint={`${money(schedule.total_profit)} over the whole term`}
        />
      </Grid>

      <Grid cols={3} className="mt-3.5">
        <KpiCard
          label="Total profit"
          value={money(schedule.total_profit)}
          hint={`${formatPercent(schedule.profit_rate, 2)} over ${schedule.terms.years} year(s)`}
        />
        <KpiCard
          label="Cost price"
          value={money(schedule.cost_price)}
          hint="Financed principal + total profit"
        />
        <KpiCard
          label="Payment"
          value={money(schedule.payment_per_repayment)}
          hint={`${schedule.terms.repayments} × ${schedule.terms.repayment_frequency.toLowerCase()}`}
        />
      </Grid>

      <TermsNote schedule={schedule} />

      <div className="flex flex-wrap items-end gap-3 mb-3">
        {semiMonthly ? (
          <div className="seg" role="group" aria-label="Schedule view">
            <button
              type="button"
              data-active={activeView === VIEW_REPAYMENT}
              aria-pressed={activeView === VIEW_REPAYMENT}
              onClick={() => setView(VIEW_REPAYMENT)}
            >
              Per repayment{days ? ` (${days.join(" / ")})` : ""}
            </button>
            <button
              type="button"
              data-active={activeView === VIEW_MONTH}
              aria-pressed={activeView === VIEW_MONTH}
              onClick={() => setView(VIEW_MONTH)}
            >
              Per month{days ? ` (${days.join(" + ")})` : ""}
            </button>
          </div>
        ) : null}

        {schedule.years.length > 1 ? (
          <Field label="Facility year">
            <Select value={year} onChange={(event) => setYear(event.target.value)}>
              <option value={ALL_YEARS}>All years</option>
              {schedule.years.map((entry) => (
                <option key={entry.facility_year} value={String(entry.facility_year)}>
                  Year {entry.facility_year}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <label className="flex items-center gap-2 muted">
          <input
            type="checkbox"
            checked={showDistribution}
            onChange={(event) => setShowDistribution(event.target.checked)}
          />
          Show profit distribution
        </label>

        <span className="grow" />

        {/* Beside Excel, and in the primary colour: it is the one term of a
            facility the desk actually changes, and every share figure in the
            table follows from it, so it should not read as just another
            secondary control. Closing the facility out stays at the foot —
            that one is irreversible and does not belong up here. */}
        {canAct && open ? (
          <button
            type="button"
            className="btn-primary"
            aria-expanded={editingSplit}
            title={`Currently client ${schedule.terms.client_share_pct}% / SIBK ${schedule.terms.firm_share_pct}%`}
            onClick={() => setEditingSplit((isOpen) => !isOpen)}
          >
            Change profit split ({formatPercent(schedule.terms.client_share_pct, 0)} /{" "}
            {formatPercent(schedule.terms.firm_share_pct, 0)})
          </button>
        ) : null}

        <button type="button" className="btn-secondary" onClick={exportCsv}>
          Excel
        </button>
      </div>

      {canAct && open && editingSplit ? (
        <SplitPanel
          schedule={schedule}
          onChanged={onChanged}
          onClose={() => setEditingSplit(false)}
        />
      ) : null}

      {activeView === VIEW_MONTH ? (
        <p className="muted mt-0">
          Each line is one calendar month — both of its repayments together. Switch to per
          repayment to collect one.
        </p>
      ) : null}

      <ScheduleTable
        schedule={schedule}
        rows={rows}
        grouped={year === ALL_YEARS && schedule.years.length > 1}
        showDistribution={showDistribution}
        onCollect={canAct && open && activeView === VIEW_REPAYMENT ? onCollect : undefined}
        collectingPeriod={collectingPeriod}
      />

      {canAct && open ? (
        <div className="flex flex-wrap gap-2 mt-3">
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
  async function onCollect(collectedOn: string) {
    const period = data?.repayments.find((row) => row.due && !row.collected)?.period ?? null;
    setCollectingPeriod(period);
    setActionError(null);
    try {
      const result = await recordFacilityRepayment(orderID, collectedOn);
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
