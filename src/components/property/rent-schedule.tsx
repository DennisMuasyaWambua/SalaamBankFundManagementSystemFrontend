"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { toAmount } from "@/lib/calc";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { api, ApiError } from "@/lib/api/http";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { downloadCsv } from "@/lib/csv";
import { formatKsh, formatPercent } from "@/lib/format";
import type { RentInvoiceSchedule, RentMonth, RentSchedule } from "@/lib/types";

const DEFAULT_INCOME_ACCOUNT = "2011 Accrued Income";

/** How a lease's frequency reads in a sentence. */
function frequencyWords(frequency: string): string {
  switch (frequency) {
    case "MONTHLY":
      return "monthly";
    case "SEMI_ANNUAL":
      return "semi-annually";
    case "ANNUAL":
      return "annually";
    default:
      return "quarterly";
  }
}

/** Raises the real bill for one schedule row: posts a rent invoice carrying
 *  the row's own rent, service charge and tax breakdown and the client/SIBK
 *  split, so the bill's figures never drift from what the schedule showed.
 *  Dated on the first day of the period it bills — rent is raised in
 *  advance, so that is the day the bill is actually struck on — with the
 *  due date the same, as the prototype's own invoice dialog defaults it. */
function createBillFromInvoice(
  leaseID: string,
  row: RentInvoiceSchedule,
  incomeAccount: string,
) {
  const invoiceDate = `${row.period}-01`;
  return api.post(APP_ROUTES.proxy(BACKEND_ROUTES.property.rentInvoices), {
    lease_id: leaseID,
    period: row.label,
    amount: row.total,
    issue_date: invoiceDate,
    due_date: invoiceDate,
    rent_amount: row.rent,
    service_amount: row.service_charge,
    tax_amount: row.sales_tax,
    client_share: row.client_share,
    sibk_share: row.firm_share,
    description: `Rent (${row.label}) — ${incomeAccount}`,
  });
}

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
 *   - A renegotiation bites at a month boundary, and an invoice can straddle
 *     one — so an invoice spanning a change shows both percentages, and the
 *     calendar-quarter view exists to show how it actually divided across
 *     Jan–Mar, Apr–Jun and so on, regardless of the lease's own billing
 *     period.
 */

const QUARTER = "quarter";
/** The calendar-quarter view — Jan–Mar, Apr–Jun and so on — not to be
 *  confused with QUARTER above, which is the per-invoice view and reads
 *  quarterly only when the lease itself bills quarterly; see bucketQuarters. */
const CAL_QUARTER = "calendar-quarter";
type View = typeof QUARTER | typeof CAL_QUARTER;
const ALL_YEARS = "";

function fetchRentSchedule(leaseID: string, salesTaxPct?: number) {
  return api.get<RentSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.property.rentSchedule(leaseID, salesTaxPct)),
  );
}

function useRentSchedule(leaseID: string, open: boolean, salesTaxPct?: number) {
  const [data, setData] = useState<RentSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open || !leaseID) return;
    let cancelled = false;
    // Nothing is reset here on the way in: the schedule shown is still the
    // selected lease's own, and clearing it synchronously on every refetch
    // (a lease switch, a tax-rate edit, a renegotiation) would only make the
    // panel flash empty.
    fetchRentSchedule(leaseID, salesTaxPct)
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
  }, [leaseID, open, salesTaxPct, reloadKey]);

  return { data, error, reload: () => setReloadKey((key) => key + 1) };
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
  salesTax: number | null;
  total: number | null;
  sharePcts: number[];
  clientShare: number;
  firmShare: number;
  due: boolean;
  /** Set on an invoice row — a bill can only be raised a whole period at a
   *  time, never for one month inside it. */
  invoice?: RentInvoiceSchedule;
  /** Set on a calendar-quarter row: which invoice(s) its months were billed
   *  under, since a calendar quarter need not be the lease's own billing
   *  period — see bucketQuarters. */
  invoiceRef?: string;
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
  salesTax: row.sales_tax,
  total: row.total,
  sharePcts: row.client_share_pcts,
  clientShare: row.client_share,
  firmShare: row.firm_share,
  due: row.due,
  invoice: row,
});

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec — the calendar's own quarters, not the
 *  lease's: a lease bills in advance from whatever month it started in
 *  (quarterly, monthly, semi-annually or annually), so its own invoice
 *  periods need not land on a calendar quarter at all. This reads the book
 *  the way a calendar does instead, by summing the months that fall in each
 *  one — which is also why a bucket here does not carry a single invoice
 *  number: it can span more than one. */
function bucketQuarters(months: RentMonth[]): ScheduleRow[] {
  const byQuarter = new Map<string, RentMonth[]>();
  for (const month of months) {
    const [year, monthNo] = month.period.split("-").map(Number);
    const quarter = Math.floor((monthNo - 1) / 3) + 1;
    const key = `${year}-Q${quarter}`;
    const bucket = byQuarter.get(key);
    if (bucket) bucket.push(month);
    else byQuarter.set(key, [month]);
  }

  const rows: ScheduleRow[] = [];
  let number = 0;
  for (const key of [...byQuarter.keys()].sort()) {
    const bucket = byQuarter.get(key) ?? [];
    number += 1;
    const [year, quarterLabel] = key.split("-Q");
    const invoiceNumbers = [...new Set(bucket.map((month) => month.invoice_number))].sort(
      (a, b) => a - b,
    );
    const invoiceRef =
      invoiceNumbers.length === 1
        ? `INV-${String(invoiceNumbers[0]).padStart(3, "0")}`
        : `INV-${String(invoiceNumbers[0]).padStart(3, "0")} – INV-${String(invoiceNumbers[invoiceNumbers.length - 1]).padStart(3, "0")}`;
    rows.push({
      key: `c${key}`,
      number,
      when: `Q${quarterLabel} ${year}`,
      leaseYear: bucket[0].lease_year,
      rate: null,
      rent: round2(bucket.reduce((sum, month) => sum + month.rent, 0)),
      serviceCharge: round2(bucket.reduce((sum, month) => sum + month.service_charge, 0)),
      net: round2(bucket.reduce((sum, month) => sum + month.net, 0)),
      salesTax: null,
      total: null,
      sharePcts: [...new Set(bucket.map((month) => month.client_share_pct))],
      clientShare: round2(bucket.reduce((sum, month) => sum + month.client_share, 0)),
      firmShare: round2(bucket.reduce((sum, month) => sum + month.firm_share, 0)),
      due: true,
      invoiceRef,
    });
  }
  return rows;
}

/**
 * The Expenses tab's own content — the prototype's rent-billing workbench,
 * not a modal: pick a lease, tune the sales tax and the income account a
 * bill carries, renegotiate the rent share or the rate from a given month,
 * and raise bills straight off the schedule. Defaults to the first lease a
 * desk is most likely to want: an active one.
 */
export function RentBillingPanel({
  leases,
}: {
  leases: Array<{
    id: string;
    tenant_name: string;
    property_name: string;
    area_sqft: number;
    rent_rate_per_sqft: number;
    service_rate_per_sqft: number;
    rate_basis: string;
    frequency: string;
    escalation_pct: number;
    escalate_service: boolean;
    start_date: string;
    end_date: string;
    status: string;
  }>;
}) {
  const billable = leases.filter((lease) => lease.area_sqft > 0 && lease.rent_rate_per_sqft > 0);
  const defaultLease = billable.find((lease) => lease.status === "ACTIVE") ?? billable[0] ?? null;
  const [leaseID, setLeaseID] = useState(defaultLease?.id ?? "");
  const selected = billable.find((lease) => lease.id === leaseID) ?? defaultLease;

  const [salesTaxPct, setSalesTaxPct] = useState(16);
  const [incomeAccount, setIncomeAccount] = useState(DEFAULT_INCOME_ACCOUNT);
  const [shareMonth, setShareMonth] = useState("");
  const [sharePct, setSharePct] = useState("");
  const [rateMonth, setRateMonth] = useState("");
  const [ratePerSqft, setRatePerSqft] = useState("");
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);

  const { data, error, reload } = useRentSchedule(selected?.id ?? "", Boolean(selected), salesTaxPct);

  if (!billable.length) {
    return (
      <div className="rounded-xl border-2 border-dashed border-line p-10 text-center">
        <div className="text-4xl mb-2">🧾</div>
        <b>No leases to bill yet</b>
        <p className="muted mt-1">
          Rent is billed from a lease captured with its area and rate. Add one under Tenants &amp;
          Leases and its invoices, rent sharing and bills will appear here.
        </p>
      </div>
    );
  }

  async function run(action: () => Promise<unknown>) {
    setEditorBusy(true);
    setEditorError(null);
    try {
      await action();
      reload();
    } catch (cause) {
      setEditorError(cause instanceof ApiError ? cause.message : "The change could not be saved");
    } finally {
      setEditorBusy(false);
    }
  }

  function commitBaseShare(value: number) {
    if (!selected) return;
    if (data && value === data.terms.client_share_pct) return;
    void run(() =>
      api.patch(APP_ROUTES.proxy(BACKEND_ROUTES.property.leaseBaseShare(selected.id)), {
        client_share_pct: value,
      }),
    );
  }

  function addShareChange() {
    if (!selected) return;
    const value = toAmount(sharePct);
    if (!shareMonth || value === null || value < 0 || value > 100) {
      setEditorError("Enter a month and a client share between 0 and 100.");
      return;
    }
    void run(() =>
      api.post(APP_ROUTES.proxy(BACKEND_ROUTES.property.leaseShareChanges(selected.id)), {
        effective_from: shareMonth,
        client_share_pct: value,
      }),
    ).then(() => {
      setShareMonth("");
      setSharePct("");
    });
  }

  function removeShareChange(month: string) {
    if (!selected) return;
    void run(() =>
      api.delete(APP_ROUTES.proxy(BACKEND_ROUTES.property.leaseShareChange(selected.id, month))),
    );
  }

  function addRateChange() {
    if (!selected) return;
    const value = toAmount(ratePerSqft);
    if (!rateMonth || value === null || value < 0) {
      setEditorError("Enter a month and a rate that isn't negative.");
      return;
    }
    void run(() =>
      api.post(APP_ROUTES.proxy(BACKEND_ROUTES.property.leaseRateChanges(selected.id)), {
        effective_from: rateMonth,
        rate_per_sqft: value,
      }),
    ).then(() => {
      setRateMonth("");
      setRatePerSqft("");
    });
  }

  function removeRateChange(month: string) {
    if (!selected) return;
    void run(() =>
      api.delete(APP_ROUTES.proxy(BACKEND_ROUTES.property.leaseRateChange(selected.id, month))),
    );
  }

  return (
    <>
      <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: "2.2fr 1fr 1.4fr 1fr 1fr" }}>
        <Field label="Lease (tenant · property)">
          <Select value={selected?.id ?? ""} onChange={(event) => setLeaseID(event.target.value)}>
            {billable.map((lease) => (
              <option key={lease.id} value={lease.id}>
                {lease.tenant_name} · {lease.property_name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Sales tax (%)"
          hint="A workbench figure — previews bills differently, renegotiates nothing."
        >
          <Input
            type="number"
            step="0.1"
            min={0}
            max={100}
            value={salesTaxPct}
            onChange={(event) => setSalesTaxPct(Number(event.target.value) || 0)}
          />
        </Field>
        <Field label="Income account on bills">
          <Input value={incomeAccount} onChange={(event) => setIncomeAccount(event.target.value)} />
        </Field>
        {selected && data ? (
          <BaseShareFields
            key={selected.id}
            clientSharePct={data.terms.client_share_pct}
            onCommit={commitBaseShare}
          />
        ) : (
          <>
            <Field label="Base client share of rent (%)">
              <Input type="number" disabled value="" />
            </Field>
            <Field label="SIBK base share">
              <Input readOnly tabIndex={-1} value="" />
            </Field>
          </>
        )}
      </div>

      {selected ? (
        <p className="muted mb-3">
          From the lease: <b>{selected.tenant_name}</b> · {selected.property_name} ·{" "}
          {selected.area_sqft.toLocaleString()} sqft · rent &amp; parking{" "}
          {formatKsh(selected.rent_rate_per_sqft)} + service charge{" "}
          {formatKsh(selected.service_rate_per_sqft)} /sqft per month ·{" "}
          {selected.escalation_pct || 0}% escalation (
          {selected.escalate_service ? "incl. service charge" : "rent & parking only"}) ·{" "}
          {frequencyWords(selected.frequency)} billing · {selected.start_date} to{" "}
          {selected.end_date}
        </p>
      ) : null}

      <ChangeEditor
        label="Client rent-share changes"
        valueLabel="New client %"
        month={shareMonth}
        onMonth={setShareMonth}
        value={sharePct}
        onValue={setSharePct}
        onAdd={addShareChange}
        busy={editorBusy}
        base={data ? `Base ${data.terms.client_share_pct}%` : undefined}
        chips={
          data?.terms.share_changes?.map((change) => ({
            key: change.effective_from,
            label: `From ${change.effective_from} → ${change.client_share_pct}%`,
            onRemove: () => removeShareChange(change.effective_from),
          })) ?? []
        }
      />
      <ChangeEditor
        label="Price (rent & parking /sqft) changes"
        valueLabel="New rate"
        month={rateMonth}
        onMonth={setRateMonth}
        value={ratePerSqft}
        onValue={setRatePerSqft}
        onAdd={addRateChange}
        busy={editorBusy}
        chips={
          data?.terms.rate_changes?.map((change) => ({
            key: change.effective_from,
            label: `From ${change.effective_from} → ${formatKsh(change.rate_per_sqft)}`,
            onRemove: () => removeRateChange(change.effective_from),
          })) ?? []
        }
      />

      <FormError message={editorError ?? error} />

      {data ? (
        <RentSchedulePanel schedule={data} incomeAccount={incomeAccount} onBilled={reload} />
      ) : error ? null : (
        <p className="muted">Working out the schedule…</p>
      )}
    </>
  );
}

/** The base client-share input and its SIBK readout. Keyed by lease id from
 *  the caller, so switching leases starts it fresh from that lease's own
 *  base share without an effect reaching in to overwrite what's typed. */
function BaseShareFields({
  clientSharePct,
  onCommit,
}: {
  clientSharePct: number;
  onCommit: (value: number) => void;
}) {
  const [value, setValue] = useState(String(clientSharePct));
  const parsed = toAmount(value);
  const sibk = parsed === null ? null : Math.round((100 - parsed) * 100) / 100;

  function commit() {
    if (parsed === null || parsed < 0 || parsed > 100) return;
    onCommit(parsed);
  }

  return (
    <>
      <Field label="Base client share of rent (%)">
        <Input
          type="number"
          min={0}
          max={100}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commit}
        />
      </Field>
      <Field label="SIBK base share">
        <Input readOnly tabIndex={-1} value={sibk === null ? "" : `${sibk}%`} />
      </Field>
    </>
  );
}

/** One renegotiation editor: a month, a new value, an Add button, and the
 *  changes already on file as removable chips. */
function ChangeEditor({
  label,
  valueLabel,
  month,
  onMonth,
  value,
  onValue,
  onAdd,
  busy,
  base,
  chips,
}: {
  label: string;
  valueLabel: string;
  month: string;
  onMonth: (value: string) => void;
  value: string;
  onValue: (value: string) => void;
  onAdd: () => void;
  busy: boolean;
  base?: string;
  chips: Array<{ key: string; label: string; onRemove: () => void }>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-2 text-[11px]">
      <b>{label}</b>
      <span className="muted">from month</span>
      <input
        type="month"
        className="input !w-auto"
        value={month}
        onChange={(event) => onMonth(event.target.value)}
      />
      <input
        type="number"
        className="input !w-28"
        placeholder={valueLabel}
        value={value}
        onChange={(event) => onValue(event.target.value)}
      />
      <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy} onClick={onAdd}>
        Add
      </button>
      {base ? <Pill tone="grey">{base}</Pill> : null}
      {chips.map((chip) => (
        <span key={chip.key} className="inline-flex items-center gap-1">
          <Pill tone="grey">{chip.label}</Pill>
          <button
            type="button"
            className="text-negative border-0 bg-transparent cursor-pointer"
            title="Remove"
            onClick={chip.onRemove}
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

/** The schedule itself: the per-invoice/per-month toggle and the table with
 *  Create bill. */
function RentSchedulePanel({
  schedule,
  incomeAccount,
  onBilled,
}: {
  schedule: RentSchedule;
  incomeAccount: string;
  onBilled: () => void;
}) {
  const [view, setView] = useState<View>(QUARTER);
  const [year, setYear] = useState(ALL_YEARS);
  const [showDistribution, setShowDistribution] = useState(true);
  // Which invoice numbers a bill has been raised for this session, and
  // which one is posting right now — a schedule row has no notion of
  // "already billed" of its own, so this is purely what happened in this
  // panel since the lease was selected.
  const [billed, setBilled] = useState<Set<number>>(new Set());
  const [posting, setPosting] = useState<number | null>(null);
  const [billError, setBillError] = useState<string | null>(null);

  const years = useMemo(
    () => [...new Set(schedule.invoices.map((invoice) => invoice.lease_year))],
    [schedule.invoices],
  );

  const rows = useMemo(() => {
    const all =
      view === CAL_QUARTER ? bucketQuarters(schedule.months) : schedule.invoices.map(invoiceRow);
    return year === ALL_YEARS ? all : all.filter((row) => String(row.leaseYear) === year);
  }, [schedule.invoices, schedule.months, view, year]);

  const grouped = year === ALL_YEARS && years.length > 1;
  const total = (pick: (row: ScheduleRow) => number) =>
    Math.round(rows.reduce((sum, row) => sum + pick(row), 0) * 100) / 100;

  const { terms } = schedule;
  const perInvoice = terms.months_per_invoice === 1 ? "a month" : "a period";

  async function createBill(row: ScheduleRow) {
    if (!row.invoice) return;
    setPosting(row.number);
    setBillError(null);
    try {
      await createBillFromInvoice(schedule.lease_id, row.invoice, incomeAccount);
      setBilled((prior) => new Set(prior).add(row.number));
      onBilled();
    } catch (cause) {
      setBillError(cause instanceof ApiError ? cause.message : "The bill could not be raised");
    } finally {
      setPosting(null);
    }
  }

  function exportCsv() {
    downloadCsv(
      `rent-schedule-${schedule.tenant_name || schedule.lease_id}-${view}.csv`,
      [
        view === CAL_QUARTER ? "Quarter" : "Invoice",
        "Tenant",
        view === CAL_QUARTER ? "Invoice(s)" : "Period billed in advance",
        ...(view === QUARTER ? ["Rate per sqft"] : []),
        "Rent & parking",
        "Service charge",
        "Untaxed amount",
        ...(view === QUARTER ? ["Sales tax", "Total"] : []),
        "Client / SIBK %",
        "Client share",
        "SIBK share",
      ],
      rows.map((row) => [
        view === CAL_QUARTER ? row.when : `INV-${String(row.number).padStart(3, "0")}`,
        schedule.tenant_name,
        view === CAL_QUARTER ? (row.invoiceRef ?? "") : row.when,
        ...(view === QUARTER ? [row.rate ?? ""] : []),
        row.rent,
        row.serviceCharge,
        row.net,
        ...(view === QUARTER ? [row.salesTax ?? "", row.total ?? ""] : []),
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
      <p className="muted mt-3">
        {terms.area_sqft.toLocaleString()} sqft at {schedule.invoices[0].rate_per_sqft} a month for
        rent and parking, plus {terms.service_rate_per_sqft} a month service charge — billed{" "}
        {frequencyWords(terms.frequency)} in advance, {perInvoice} to a bill
        {terms.escalation_pct > 0
          ? `, escalating ${formatPercent(terms.escalation_pct, 2)} on each anniversary${
              terms.escalate_service ? " on both" : " on the rent only"
            }`
          : ""}
        . Only the rent divides: client {formatPercent(terms.client_share_pct, 0)}, SIBK{" "}
        {formatPercent(terms.firm_share_pct, 0)}. The service charge reimburses a cost and is kept
        whole, so the shares below add to the rent, not to the net invoice.
      </p>

      <FormError message={billError} />

      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="seg" role="group" aria-label="Rent schedule view">
          <button
            type="button"
            data-active={view === QUARTER}
            aria-pressed={view === QUARTER}
            onClick={() => setView(QUARTER)}
          >
            Per invoice
          </button>
          <button
            type="button"
            data-active={view === CAL_QUARTER}
            aria-pressed={view === CAL_QUARTER}
            onClick={() => setView(CAL_QUARTER)}
          >
            Per quarter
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
              <th>{view === CAL_QUARTER ? "Quarter" : "Invoice"}</th>
              <th>{view === CAL_QUARTER ? "Invoice(s)" : "Period billed in advance"}</th>
              {view === QUARTER ? (
                <th className="text-right" title="After escalation and any captured rate change">
                  Rate / sqft
                </th>
              ) : null}
              <th className="text-right">Rent &amp; parking</th>
              <th className="text-right" title="Billed to the tenant and never shared">
                Service charge
              </th>
              <th className="text-right">Untaxed amount</th>
              {view === QUARTER ? (
                <>
                  <th className="text-right">Sales tax</th>
                  <th className="text-right">Total</th>
                </>
              ) : null}
              {showDistribution ? (
                <>
                  <th className="text-right" title="The split the rent was divided on">
                    Client / SIBK %
                  </th>
                  <th className="text-right">Client share</th>
                  <th className="text-right">SIBK share</th>
                </>
              ) : null}
              {view === QUARTER ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const opensYear =
                grouped && (index === 0 || rows[index - 1].leaseYear !== row.leaseYear);
              const baseCols = view === QUARTER ? 6 : 4;
              const colSpan =
                baseCols +
                (view === QUARTER ? 2 : 0) +
                (showDistribution ? 3 : 0) +
                (view === QUARTER ? 1 : 0);
              return (
                <Fragment key={row.key}>
                  {opensYear ? (
                    <tr className="bg-[#e4efea] font-semibold">
                      <td colSpan={colSpan}>Lease year {row.leaseYear}</td>
                    </tr>
                  ) : null}
                  <tr>
                    <td className="whitespace-nowrap">
                      {view === CAL_QUARTER ? row.when : `INV-${String(row.number).padStart(3, "0")}`}
                      {view === QUARTER && !row.due ? (
                        <span className="muted"> · upcoming</span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap">
                      {view === CAL_QUARTER ? (
                        <span className="muted">{row.invoiceRef}</span>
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
                    {view === QUARTER ? (
                      <>
                        <td className="text-right whitespace-nowrap muted">
                          {formatKsh(row.salesTax ?? 0)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold">
                          {formatKsh(row.total ?? row.net)}
                        </td>
                      </>
                    ) : null}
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
                    {view === QUARTER ? (
                      <td className="text-right whitespace-nowrap">
                        {billed.has(row.number) ? (
                          <Pill tone="green">Bill raised</Pill>
                        ) : row.due ? (
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2"
                            disabled={posting === row.number}
                            onClick={() => void createBill(row)}
                          >
                            {posting === row.number ? "Raising…" : "Create bill"}
                          </button>
                        ) : (
                          <span className="muted" title="Not yet due">
                            —
                          </span>
                        )}
                      </td>
                    ) : null}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={view === QUARTER ? 3 : 2}>
                Total ({rows.length} {view === CAL_QUARTER ? "quarters" : "invoices"})
              </td>
              <td className="text-right whitespace-nowrap">{formatKsh(total((r) => r.rent))}</td>
              <td className="text-right whitespace-nowrap">
                {formatKsh(total((r) => r.serviceCharge))}
              </td>
              <td className="text-right whitespace-nowrap">{formatKsh(total((r) => r.net))}</td>
              {view === QUARTER ? (
                <>
                  <td className="text-right whitespace-nowrap">
                    {formatKsh(total((r) => r.salesTax ?? 0))}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {formatKsh(total((r) => r.total ?? r.net))}
                  </td>
                </>
              ) : null}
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
              {view === QUARTER ? <td /> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
