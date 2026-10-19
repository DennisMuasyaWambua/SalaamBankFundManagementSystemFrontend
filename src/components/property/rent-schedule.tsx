"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { api, ApiError } from "@/lib/api/http";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { downloadCsv } from "@/lib/csv";
import { formatKsh, formatPercent } from "@/lib/format";
import type { RentInvoiceSchedule, RentMonth, RentSchedule } from "@/lib/types";

/**
 * One lease's rent over its whole term.
 *
 * A lease is not a loan, and the table has to show the differences:
 *
 *   - Rent is area by rate, not a principal, and it is billed a quarter in
 *     advance — so the unit here is the quarterly invoice, not the month.
 *   - It escalates on each anniversary, so the rate each invoice was struck
 *     at is shown beside it.
 *   - Only the rent is shared. The service charge reimburses a cost: it is
 *     billed to the tenant and kept whole, never split with the client, so
 *     the distribution columns deliberately do not add to the net invoice.
 *   - A renegotiation bites at a month boundary, and a quarter can straddle
 *     one — so an invoice spanning a change shows both percentages, and the
 *     per-month view exists to show how it actually divided.
 */

const QUARTER = "quarter";
const MONTH = "month";
type View = typeof QUARTER | typeof MONTH;
const ALL_YEARS = "";

function fetchRentSchedule(leaseID: string) {
  return api.get<RentSchedule>(APP_ROUTES.proxy(BACKEND_ROUTES.property.rentSchedule(leaseID)));
}

function useRentSchedule(leaseID: string, open: boolean) {
  const [data, setData] = useState<RentSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // Nothing is reset here on the way in: each button belongs to one
    // lease, so the schedule it already holds is still that lease's, and
    // clearing it synchronously would only make the dialog flash empty.
    fetchRentSchedule(leaseID)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((problem) => {
        if (cancelled) return;
        setError(
          problem instanceof ApiError ? problem.message : "The rent schedule could not be read",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [leaseID, open]);

  return { data, error };
}

/** The split a row was divided on, as "30 / 70" — or both figures where a
 *  quarter straddles a renegotiation. */
function splitInWords(pcts: number[]): string {
  if (pcts.length === 0) return "—";
  if (pcts.length === 1) return `${pcts[0]} / ${Math.round((100 - pcts[0]) * 100) / 100}`;
  return pcts.join(" → ");
}

/** The two views flatten onto one row shape so the table is written once. */
interface ScheduleRow {
  key: string;
  number: number;
  when: string;
  leaseYear: number;
  rate: number | null;
  rent: number;
  serviceCharge: number;
  net: number;
  sharePcts: number[];
  clientShare: number;
  firmShare: number;
  due: boolean;
}

const invoiceRow = (row: RentInvoiceSchedule): ScheduleRow => ({
  key: `q${row.number}`,
  number: row.number,
  when: row.label,
  leaseYear: row.lease_year,
  rate: row.rate_per_sqft,
  rent: row.rent,
  serviceCharge: row.service_charge,
  net: row.net,
  sharePcts: row.client_share_pcts,
  clientShare: row.client_share,
  firmShare: row.firm_share,
  due: row.due,
});

const monthRow = (row: RentMonth): ScheduleRow => ({
  key: `m${row.invoice_number}-${row.period}`,
  number: row.invoice_number,
  when: row.label,
  leaseYear: row.lease_year,
  rate: null,
  rent: row.rent,
  serviceCharge: row.service_charge,
  net: row.net,
  sharePcts: [row.client_share_pct],
  clientShare: row.client_share,
  firmShare: row.firm_share,
  due: true,
});

export function RentScheduleView({ schedule }: { schedule: RentSchedule }) {
  const [view, setView] = useState<View>(QUARTER);
  const [year, setYear] = useState(ALL_YEARS);
  const [showDistribution, setShowDistribution] = useState(true);

  const years = useMemo(
    () => [...new Set(schedule.invoices.map((invoice) => invoice.lease_year))],
    [schedule.invoices],
  );

  const rows = useMemo(() => {
    const all =
      view === MONTH ? schedule.months.map(monthRow) : schedule.invoices.map(invoiceRow);
    return year === ALL_YEARS ? all : all.filter((row) => String(row.leaseYear) === year);
  }, [schedule.invoices, schedule.months, view, year]);

  const grouped = year === ALL_YEARS && years.length > 1;
  const total = (pick: (row: ScheduleRow) => number) =>
    Math.round(rows.reduce((sum, row) => sum + pick(row), 0) * 100) / 100;

  const { terms } = schedule;
  const perInvoice = terms.months_per_invoice === 3 ? "a month" : "a quarter";

  function exportCsv() {
    downloadCsv(
      `rent-schedule-${schedule.tenant_name || schedule.lease_id}-${view}.csv`,
      [
        view === MONTH ? "Month" : "Invoice",
        "Tenant",
        view === MONTH ? "Period" : "Quarter billed in advance",
        ...(view === QUARTER ? ["Rate per sqft"] : []),
        "Rent & parking",
        "Service charge",
        "Net invoice",
        "Client / SIBK %",
        "Client share",
        "SIBK share",
      ],
      rows.map((row) => [
        view === MONTH ? row.when : `INV-${String(row.number).padStart(3, "0")}`,
        schedule.tenant_name,
        row.when,
        ...(view === QUARTER ? [row.rate ?? ""] : []),
        row.rent,
        row.serviceCharge,
        row.net,
        splitInWords(row.sharePcts),
        row.clientShare,
        row.firmShare,
      ]),
    );
  }

  if (schedule.invoices.length === 0) {
    return (
      <p className="muted">
        This lease carries no lettable area and rate, so there is no rent schedule to run.
      </p>
    );
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Quarterly invoice (year 1)"
          value={formatKsh(schedule.first_invoice_net)}
          hint={`${formatKsh(schedule.invoices[0].rent)} rent · ${formatKsh(schedule.invoices[0].service_charge)} service charge`}
        />
        <KpiCard
          label="Net invoiced over the term"
          value={formatKsh(schedule.total_net)}
          hint={`${terms.invoices} quarterly invoices over ${terms.years} year(s)`}
        />
        <KpiCard
          label="Client share of rent"
          value={formatKsh(schedule.total_client_share)}
          hint={`SIBK ${formatKsh(schedule.total_firm_share)} · service charge not shared`}
        />
        <KpiCard
          label="Service charge"
          value={formatKsh(schedule.total_service_charge)}
          hint="Billed to the tenant and kept whole"
        />
      </Grid>

      <p className="muted">
        {terms.area_sqft.toLocaleString()} sqft at {schedule.invoices[0].rate_per_sqft} {perInvoice}{" "}
        for rent and parking, plus {terms.service_rate_per_sqft} {perInvoice} service charge —
        billed a quarter in advance
        {terms.escalation_pct > 0
          ? `, escalating ${formatPercent(terms.escalation_pct, 2)} on each anniversary${
              terms.escalate_service ? " on both" : " on the rent only"
            }`
          : ""}
        . Only the rent divides: client {formatPercent(terms.client_share_pct, 0)}, SIBK{" "}
        {formatPercent(terms.firm_share_pct, 0)}. The service charge reimburses a cost and is kept
        whole, so the shares below add to the rent, not to the net invoice.
        {terms.share_changes && terms.share_changes.length > 0 ? (
          <>
            {" "}
            <b>Renegotiated</b>
            {terms.share_changes.map((change) => (
              <span key={change.effective_from}>
                {" · "}from {change.effective_from} {formatPercent(change.client_share_pct, 0)}
              </span>
            ))}
            . A quarter straddling a change carries both percentages; earlier months are never
            restated.
          </>
        ) : null}
      </p>

      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="seg" role="group" aria-label="Rent schedule view">
          <button
            type="button"
            data-active={view === QUARTER}
            aria-pressed={view === QUARTER}
            onClick={() => setView(QUARTER)}
          >
            Per quarterly invoice
          </button>
          <button
            type="button"
            data-active={view === MONTH}
            aria-pressed={view === MONTH}
            onClick={() => setView(MONTH)}
          >
            Per month
          </button>
        </div>

        {years.length > 1 ? (
          <Field label="Lease year">
            <Select value={year} onChange={(event) => setYear(event.target.value)}>
              <option value={ALL_YEARS}>All lease years</option>
              {years.map((entry) => (
                <option key={entry} value={String(entry)}>
                  Lease year {entry}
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
          Show rent distribution
        </label>

        <span className="grow" />

        <button type="button" className="btn-secondary" onClick={exportCsv}>
          Excel
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="table table-dense">
          <thead>
            <tr>
              <th>{view === MONTH ? "Month" : "Invoice"}</th>
              <th>{view === MONTH ? "Period" : "Quarter billed in advance"}</th>
              {view === QUARTER ? (
                <th className="text-right" title="After escalation and any captured rate change">
                  Rate / sqft
                </th>
              ) : null}
              <th className="text-right">Rent &amp; parking</th>
              <th className="text-right" title="Billed to the tenant and never shared">
                Service charge
              </th>
              <th className="text-right">Net invoice</th>
              {showDistribution ? (
                <>
                  <th className="text-right" title="The split the rent was divided on">
                    Client / SIBK %
                  </th>
                  <th className="text-right">Client share</th>
                  <th className="text-right">SIBK share</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const opensYear =
                grouped && (index === 0 || rows[index - 1].leaseYear !== row.leaseYear);
              return (
                <Fragment key={row.key}>
                  {opensYear ? (
                    <tr className="bg-[#e4efea] font-semibold">
                      <td colSpan={showDistribution ? (view === QUARTER ? 9 : 8) : view === QUARTER ? 6 : 5}>
                        Lease year {row.leaseYear}
                      </td>
                    </tr>
                  ) : null}
                  <tr>
                    <td className="whitespace-nowrap">
                      {view === MONTH ? row.when : `INV-${String(row.number).padStart(3, "0")}`}
                      {view === QUARTER && !row.due ? (
                        <span className="muted"> · upcoming</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">
                      {view === MONTH ? (
                        <span className="muted">
                          INV-{String(row.number).padStart(3, "0")}
                        </span>
                      ) : (
                        row.when
                      )}
                    </td>
                    {view === QUARTER ? (
                      <td className="text-right whitespace-nowrap muted">
                        {row.rate?.toFixed(4)}
                      </td>
                    ) : null}
                    <td className="text-right whitespace-nowrap">{formatKsh(row.rent)}</td>
                    <td className="text-right whitespace-nowrap muted">
                      {formatKsh(row.serviceCharge)}
                    </td>
                    <td className="text-right whitespace-nowrap font-semibold">
                      {formatKsh(row.net)}
                    </td>
                    {showDistribution ? (
                      <>
                        <td className="text-right whitespace-nowrap muted">
                          {splitInWords(row.sharePcts)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatKsh(row.clientShare)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatKsh(row.firmShare)}
                        </td>
                      </>
                    ) : null}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={view === QUARTER ? 3 : 2}>
                Total ({rows.length} {view === MONTH ? "months" : "invoices"})
              </td>
              <td className="text-right whitespace-nowrap">{formatKsh(total((r) => r.rent))}</td>
              <td className="text-right whitespace-nowrap">
                {formatKsh(total((r) => r.serviceCharge))}
              </td>
              <td className="text-right whitespace-nowrap">{formatKsh(total((r) => r.net))}</td>
              {showDistribution ? (
                <>
                  <td />
                  <td className="text-right whitespace-nowrap">
                    {formatKsh(total((r) => r.clientShare))}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {formatKsh(total((r) => r.firmShare))}
                  </td>
                </>
              ) : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export function RentScheduleButton({
  leaseID,
  name,
  className = "btn-secondary !py-1 !px-2",
}: {
  leaseID: string;
  /** Tenant and property, for the dialog's heading. */
  name: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data, error } = useRentSchedule(leaseID, open);

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        Rent schedule
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Rent schedule — ${name}`}
        description={
          data
            ? `${data.property_name} · ${data.start_date} → ${data.end_date} · billed quarterly in advance`
            : "Quarter by quarter over the lease's own term."
        }
      >
        <FormError message={error} />
        {data ? (
          <RentScheduleView schedule={data} />
        ) : error ? null : (
          <p className="muted">Working out the schedule…</p>
        )}
      </Modal>
    </>
  );
}

/** A lease with no area and rate has no schedule; the button says so rather
 *  than opening an empty dialog. */
export function RentScheduleCell({ lease }: { lease: { id: string; area_sqft: number; rent_rate_per_sqft: number; tenant_name: string; property_name: string } }) {
  if (!lease.area_sqft || !lease.rent_rate_per_sqft) {
    return (
      <span className="muted" title="Capture the lettable area and rate against this lease">
        <Pill tone="grey">No schedule</Pill>
      </span>
    );
  }
  return (
    <RentScheduleButton
      leaseID={lease.id}
      name={`${lease.tenant_name} · ${lease.property_name}`}
    />
  );
}
