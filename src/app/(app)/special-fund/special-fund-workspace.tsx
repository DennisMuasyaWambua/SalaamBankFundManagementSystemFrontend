"use client";

import { useCallback, useMemo, useState } from "react";
import { usePanelData } from "@/app/(app)/accounting/use-panel-data";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Field, FormError, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  closeSpecialFundMonth,
  fetchSpecialFundSchedule,
  fetchSpecialFunds,
  recordSpecialFundMonth,
  saveSpecialFundSettings,
} from "@/lib/api/special-fund";
import { useAuth } from "@/lib/auth/auth-context";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney } from "@/lib/format";
import type {
  SpecialFund,
  SpecialFundMonthRow,
  SpecialFundRates,
  SpecialFundSchedule,
} from "@/lib/types";

/** Whether two rate sets would make the same month come out the same way. */
function ratesEqual(a: SpecialFundRates, b: SpecialFundRates) {
  return (
    a.custody_rate_pct === b.custody_rate_pct &&
    a.excise_duty_pct === b.excise_duty_pct &&
    a.vat_pct === b.vat_pct &&
    a.client_share_pct === b.client_share_pct
  );
}

/**
 * The special fund register and one holding's monthly schedule.
 *
 * A special fund is the one class whose profit the firm does not compute: the
 * fund manager declares what the holding earned and what it is worth, and the
 * custodian charges on that declared value. So the two figures are recorded
 * month by month here, and closing a month is what posts it.
 *
 * The register and the schedule share a page rather than sitting behind
 * separate routes: a fund's name can carry anything a desk types, so keeping
 * the selection in state avoids encoding it into a URL segment, and the two
 * are read together anyway.
 */
export function SpecialFundWorkspace() {
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(() => fetchSpecialFunds(), []);
  const state = usePanelData(load);
  const funds = useMemo(() => state.data?.funds ?? [], [state.data]);

  // Follow the register: a fund selected before a reload that no longer
  // exists falls back to nothing rather than to a dead schedule.
  const active = funds.find((fund) => fund.key === selected) ?? null;

  const totalPlaced = funds.reduce((sum, fund) => sum + fund.total_placed, 0);
  const currency = funds[0]?.currency ?? "USD";

  const totalNet = funds.reduce((sum, fund) => sum + fund.net_profit, 0);
  const totalCurrentValue = funds.reduce((sum, fund) => sum + fund.current_value, 0);

  // A cost (a month that made less than it cost) reads in brackets, the
  // same convention the monthly schedule itself uses, rather than with a
  // minus sign that is easy to miss down a column of money.
  const signed = useCallback(
    (value: number, ccy: string) =>
      value < 0 ? `(${formatMoney(Math.abs(value), ccy)})` : formatMoney(value, ccy),
    [],
  );

  const columns: Column<SpecialFund>[] = [
    {
      header: "Fund",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.fund_name}</span>
          <div className="muted">
            {row.fund_type ? `${row.fund_type} · ` : ""}
            {row.custodian}
          </div>
        </>
      ),
    },
    {
      header: "Client / portfolio",
      cell: (row) => (
        <>
          {row.client_name}
          <div className="muted">{row.portfolio_name}</div>
        </>
      ),
    },
    {
      header: "Placements",
      align: "right",
      cell: (row) => (
        <>
          {row.placements.length}
          <div className="muted">
            {row.first_placed ? `from ${formatDate(row.first_placed)}` : "undated"}
          </div>
        </>
      ),
    },
    {
      header: "Total placed",
      align: "right",
      cell: (row) => <b>{formatMoney(row.total_placed, row.currency)}</b>,
    },
    {
      header: "Gross profit",
      align: "right",
      cell: (row) => formatMoney(row.gross_profit, row.currency),
    },
    {
      header: "Custody fees",
      align: "right",
      cell: (row) => formatMoney(row.custody_fees, row.currency),
    },
    {
      header: "Net profit / (cost)",
      align: "right",
      cell: (row) => <b>{signed(row.net_profit, row.currency)}</b>,
    },
    {
      header: "Net % on total",
      align: "right",
      cell: (row) => `${row.total_placed ? ((row.net_profit / row.total_placed) * 100).toFixed(2) : "0.00"}%`,
    },
    {
      header: "Current value",
      align: "right",
      cell: (row) => formatMoney(row.current_value, row.currency),
    },
    {
      header: "Months",
      align: "right",
      cell: (row) => (
        <>
          <Pill tone={row.closed_months > 0 ? "green" : "grey"}>{row.closed_months} closed</Pill>
          {row.open_months > 0 ? <span className="muted"> · {row.open_months} open</span> : null}
        </>
      ),
    },
    {
      header: "",
      align: "right",
      cell: (row) => (
        <button
          type="button"
          className={row.key === selected ? "btn-primary" : "btn-secondary"}
          onClick={() => setSelected(row.key === selected ? null : row.key)}
        >
          {row.key === selected ? "Hide schedule" : "Schedule"}
        </button>
      ),
    },
  ];

  return (
    <>
      <Grid cols={3}>
        <KpiCard
          label={`Total placed (${currency})`}
          value={formatMoney(totalPlaced, currency)}
          hint="Every subscription, at the rate on the day it was placed"
        />
        <KpiCard
          label={`Current value (${currency})`}
          value={formatMoney(totalCurrentValue, currency)}
          hint="Total placed plus net profit after custody fees"
        />
        <KpiCard
          label={`Net profit after custody fees (${currency})`}
          value={signed(totalNet, currency)}
          tone={totalNet < 0 ? "negative" : "positive"}
        />
      </Grid>

      <ApiErrorPanel error={state.error} forbidden={state.forbidden} />

      <Card className="mt-3.5" title="Special fund summary — all placements combined">
        <p className="muted mt-0">
          Placements made at different dates roll up into one total per special fund. Profit is
          recorded on the total placed, never per placement. No withholding tax applies; custody
          fees are deducted on the month-end market value before the profit is shared with the
          client — see each fund&rsquo;s own schedule for its rates.
        </p>
        {state.pending && funds.length === 0 ? (
          <p className="muted text-center py-10 m-0">Loading…</p>
        ) : (
          <DataTable
            columns={columns}
            rows={funds}
            rowKey={(row) => row.key}
            empty="No approved special fund subscription is on the book."
          />
        )}
      </Card>

      {active ? (
        <>
          <SpecialFundPlacementsCard key={`${active.key}-placements`} fund={active} />
          {/* Keyed on the fund so switching the selection remounts the card
              rather than reusing one still holding the old fund's rates
              draft and schedule. */}
          <SpecialFundScheduleCard
            key={active.key}
            fund={active}
            funds={funds}
            onSelectFund={setSelected}
            onChanged={state.reload}
          />
        </>
      ) : null}
    </>
  );
}

/** Every individual subscription behind the selected fund, with the total
 *  it rolls up into — the placements a reader cannot see on the summary
 *  row above, which only carries the fund's own combined figures. */
function SpecialFundPlacementsCard({ fund }: { fund: SpecialFund }) {
  const placements = [...fund.placements].sort((a, b) =>
    (b.placement_date ?? "").localeCompare(a.placement_date ?? ""),
  );
  // The fund's own overall return — net profit over total placed — shown
  // against every placement row uniformly rather than struck per order:
  // profit is recorded on the fund's total, never on one placement, so no
  // placement-level rate actually exists to show instead.
  const rate = fund.total_placed ? (fund.net_profit / fund.total_placed) * 100 : 0;
  const ratePct = `${rate.toFixed(2)}%`;

  return (
    <Card
      className="mt-3.5"
      title="Placements"
      action={
        <span className="muted">
          Rate is the gross profit recorded on the fund total, applied to every placement
        </span>
      }
    >
      <div className="overflow-x-auto">
        <table className="table table-dense">
          <thead>
            <tr>
              <th>Order</th>
              <th>Portfolio</th>
              <th>Client</th>
              <th>Custodian</th>
              <th className="text-right">Amount</th>
              <th className="text-right">Amount (USD)</th>
              <th className="text-right">Rate</th>
              <th>Placed</th>
              <th>Maturity</th>
            </tr>
          </thead>
          <tbody>
            {placements.map((placement) => (
              <tr key={placement.order_id}>
                <td className="whitespace-nowrap">{placement.order_number}</td>
                <td className="whitespace-nowrap">{fund.portfolio_name}</td>
                <td className="whitespace-nowrap">{fund.client_name}</td>
                <td className="whitespace-nowrap">{fund.custodian}</td>
                <td className="text-right whitespace-nowrap">
                  {formatMoney(placement.amount, placement.currency)}
                </td>
                <td className="text-right whitespace-nowrap">
                  {formatMoney(placement.amount_usd, "USD")}
                </td>
                <td className="text-right whitespace-nowrap">{ratePct}</td>
                <td className="whitespace-nowrap">
                  {placement.placement_date ? formatDate(placement.placement_date) : "Undated"}
                </td>
                <td className="whitespace-nowrap">
                  {placement.maturity_date ? formatDate(placement.maturity_date) : "—"}
                </td>
              </tr>
            ))}
            {placements.length === 0 ? (
              <tr>
                <td colSpan={9} className="muted text-center">
                  No subscription is on file for this fund.
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={4}>
                Total placed — {fund.fund_name} ({placements.length} placement
                {placements.length === 1 ? "" : "s"})
              </td>
              <td colSpan={2} className="text-right whitespace-nowrap">
                {formatMoney(fund.total_placed, "USD")}
              </td>
              <td className="text-right whitespace-nowrap">{ratePct}</td>
              <td colSpan={2}>
                Net profit: {formatMoney(fund.net_profit, "USD")}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** One holding's schedule, with the two inputs and the close beside it. */
function SpecialFundScheduleCard({
  fund,
  funds,
  onSelectFund,
  onChanged,
}: {
  fund: SpecialFund;
  /** Every holding, so the toolbar's own fund selector can switch between
   *  them without the reader scrolling back up to the summary table. */
  funds: SpecialFund[];
  onSelectFund: (key: string) => void;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const [schedule, setSchedule] = useState<SpecialFundSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<SpecialFundMonthRow | null>(null);
  // Edited inline in the toolbar rather than behind a separate modal — the
  // rates, what they are saved as, and the live formula below all read
  // off this one draft, which starts out as whatever the fund's own
  // schedule reports.
  const [ratesDraft, setRatesDraft] = useState<SpecialFundRates | null>(null);
  const [savingRates, setSavingRates] = useState(false);

  const load = useCallback(() => fetchSpecialFundSchedule(fund.key), [fund.key]);
  const state = usePanelData(load);
  // The schedule each action hands back is newer than the fetched one, so it
  // wins until the next fetch replaces it.
  const data = schedule ?? state.data;

  const canRecord = can(PERMISSIONS.ordersCreate);
  const canClose = can(PERMISSIONS.accountingPost);
  const canSetRates = can(PERMISSIONS.assetClassesWrite);

  // The rates the formula and the toolbar's own fields read: the draft once
  // the fund's own schedule has loaded and seeded one, its live figures
  // before then.
  if (data && !ratesDraft) {
    // Not an effect: there is nothing to clean up, and seeding the draft
    // the moment the data a render already depends on arrives is simpler
    // than a second pass through useEffect to reach the same state.
    setRatesDraft(data.rates);
  }
  const liveRates = ratesDraft ?? data?.rates;

  const currency = data?.currency ?? "USD";
  const money = useCallback((value: number) => formatMoney(value, currency), [currency]);
  // A cost reads in brackets, the way the schedule's own net does, rather
  // than with a minus sign that is easy to miss down a column.
  const signed = useCallback(
    (value: number) => (value < 0 ? `(${money(Math.abs(value))})` : money(value)),
    [money],
  );

  function apply(next: SpecialFundSchedule, note: string) {
    setSchedule(next);
    setRatesDraft(next.rates);
    setMessage(note);
    setError(null);
    onChanged();
  }

  function fail(cause: unknown) {
    setError(cause instanceof ApiError ? cause.message : "Something went wrong.");
    setMessage(null);
  }

  async function close(month: string) {
    try {
      apply(await closeSpecialFundMonth(fund.key, month), `${month} closed and posted.`);
    } catch (cause) {
      fail(cause);
    }
  }

  const ratesChanged = Boolean(data && ratesDraft && !ratesEqual(ratesDraft, data.rates));

  async function saveRates() {
    if (!ratesDraft) return;
    setSavingRates(true);
    try {
      const result = await saveSpecialFundSettings(fund.key, ratesDraft);
      setMessage(
        `Rates saved — they apply to ${result.months_affected} open month(s); ${result.months_closed} closed month(s) keep the rates they were closed on.`,
      );
      setError(null);
      setSchedule(null);
      state.reload();
      onChanged();
    } catch (cause) {
      fail(cause);
    } finally {
      setSavingRates(false);
    }
  }

  function exportCsv() {
    if (!data) return;
    downloadCsv(
      `special-fund-${fund.fund_name}-${fund.portfolio_name}.csv`,
      [
        "Month",
        "Placed in month",
        "Placed to date",
        "Profit recorded",
        "Market value",
        "Estimated",
        "Custody fee",
        "Excise",
        "VAT",
        "Total custody fees",
        "Net after fees",
        "Client",
        "SIBK",
        "Basis",
        "Closed",
      ],
      [
        ...data.months.map((row) => [
          row.month,
          row.placed_in_month,
          row.placed_to_date,
          row.gross_profit,
          row.market_value,
          row.market_value_estimated ? "est." : "",
          row.custody_fee,
          row.excise_duty,
          row.vat,
          row.total_custody,
          row.net_profit,
          row.client_share,
          row.firm_share,
          row.basis,
          row.closed ? "closed" : "",
        ]),
        [
          "Total",
          data.totals.placed,
          "",
          data.totals.gross_profit,
          "",
          "",
          data.totals.custody_fee,
          data.totals.excise_duty,
          data.totals.vat,
          data.totals.total_custody,
          data.totals.net_profit,
          data.totals.client_share,
          data.totals.firm_share,
          "",
          "",
        ],
      ],
    );
  }

  const rateField = (label: string, key: keyof SpecialFundRates) => (
    <label className="field-label" style={{ display: "block", minWidth: 110 }}>
      {label}
      <Input
        type="number"
        step="0.0001"
        min={0}
        max={100}
        disabled={!canSetRates || !ratesDraft}
        value={ratesDraft ? String(ratesDraft[key]) : ""}
        onChange={(event) =>
          setRatesDraft((prev) => (prev ? { ...prev, [key]: Number(event.target.value) } : prev))
        }
      />
    </label>
  );

  return (
    <Card
      className="mt-3.5"
      title={`${fund.fund_name} — monthly schedule — custody fees and profit sharing`}
      action={
        <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!data}>
          Excel
        </button>
      }
    >
      <p className="muted mt-0">
        Every month from the first subscription to this one, whether anything was recorded against
        it or not: with no profit the custody fees still stand, charged on the month-end market
        value and shared between client and SIBK in the same ratio (negatives in brackets). A
        market value marked <i>est.</i> is placed to date plus profit, until you record it.
      </p>

      <div className="flex flex-wrap items-end gap-3 mb-3">
        <label className="field-label" style={{ display: "block", minWidth: 160 }}>
          Special fund
          <Select value={fund.key} onChange={(event) => onSelectFund(event.target.value)}>
            {funds.map((option) => (
              <option key={option.key} value={option.key}>
                {option.fund_name}
              </option>
            ))}
          </Select>
        </label>
        {rateField("Custody fee % p.a.", "custody_rate_pct")}
        {rateField("Excise on fee %", "excise_duty_pct")}
        {rateField("VAT on fee + excise %", "vat_pct")}
        {rateField("Client share %", "client_share_pct")}
        {liveRates ? (
          <span className="muted">
            SIBK share {(100 - liveRates.client_share_pct).toFixed(2)}% · No withholding tax
          </span>
        ) : null}
        {canSetRates && ratesChanged ? (
          <button type="button" className="btn-primary" onClick={saveRates} disabled={savingRates}>
            {savingRates ? "Saving…" : "Save rates"}
          </button>
        ) : null}
      </div>

      {liveRates ? (
        // Reflects whatever is typed above as you type it, so the wording
        // always names the rates the fields currently hold — but the table
        // below keeps showing the schedule as the server last computed it:
        // an edit here is a plan, not yet a recalculation, until "Save
        // rates" actually reaches the backend and the schedule reloads.
        <div className="formula mb-3">
          Custody fee = market value × {liveRates.custody_rate_pct}% ÷ 12 · Excise duty ={" "}
          {liveRates.excise_duty_pct}% of the fee · VAT = {liveRates.vat_pct}% of (fee + excise
          duty) · Total custody fees = fee + excise + VAT · Net = profit − total custody fees,
          shared {liveRates.client_share_pct}% client /{" "}
          {(100 - liveRates.client_share_pct).toFixed(2)}% SIBK.
        </div>
      ) : null}

      <ApiErrorPanel error={state.error} forbidden={state.forbidden} />
      <FormError message={error} />
      <FormSuccess message={message} />

      {state.pending && !data ? <p className="muted text-center py-10 m-0">Loading…</p> : null}

      {data ? (
        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Month</th>
                <th className="text-right">Placed in month</th>
                <th className="text-right">Placed to date</th>
                <th className="text-right">Profit recorded</th>
                <th className="text-right">Market value</th>
                <th className="text-right">Custody fee</th>
                <th className="text-right">Excise</th>
                <th className="text-right">VAT</th>
                <th className="text-right">Total custody fees</th>
                <th className="text-right">Net after fees</th>
                <th className="text-right">Client</th>
                <th className="text-right">SIBK</th>
                <th>Basis</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.months.map((row) => (
                <tr key={row.month}>
                  <td className="whitespace-nowrap">
                    {row.label}
                    {row.closed ? (
                      <span className="ml-1.5">
                        <Pill tone="green">Closed</Pill>
                      </span>
                    ) : null}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {row.placed_in_month ? money(row.placed_in_month) : "—"}
                  </td>
                  <td className="text-right whitespace-nowrap">{money(row.placed_to_date)}</td>
                  <td className="text-right whitespace-nowrap">{money(row.gross_profit)}</td>
                  <td className="text-right whitespace-nowrap">
                    {money(row.market_value)}
                    {row.market_value_estimated ? <span className="muted"> est.</span> : null}
                  </td>
                  <td className="text-right whitespace-nowrap">{money(row.custody_fee)}</td>
                  <td className="text-right whitespace-nowrap">{money(row.excise_duty)}</td>
                  <td className="text-right whitespace-nowrap">{money(row.vat)}</td>
                  <td className="text-right whitespace-nowrap">{money(row.total_custody)}</td>
                  <td className="text-right whitespace-nowrap">{signed(row.net_profit)}</td>
                  <td className="text-right whitespace-nowrap">{signed(row.client_share)}</td>
                  <td className="text-right whitespace-nowrap">{signed(row.firm_share)}</td>
                  <td className="whitespace-nowrap muted">{row.basis}</td>
                  <td className="text-right whitespace-nowrap">
                    {row.closed ? (
                      <span className="muted" title={row.closed_at ? formatDate(row.closed_at) : ""}>
                        Signed off
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {canRecord ? (
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2"
                            onClick={() => setEditing(row)}
                          >
                            Record
                          </button>
                        ) : null}
                        {canClose && data.next_to_close === row.month ? (
                          <button
                            type="button"
                            className="btn-primary !py-1 !px-2"
                            onClick={() => close(row.month)}
                            disabled={row.market_value_estimated}
                            title={
                              row.market_value_estimated
                                ? "Record the month-end market value first — the custodian charges on that value, not on an estimate."
                                : "Close this month and post it"
                            }
                          >
                            Close
                          </button>
                        ) : null}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total for the period</td>
                <td className="text-right whitespace-nowrap">{money(data.totals.placed)}</td>
                <td />
                <td className="text-right whitespace-nowrap">{money(data.totals.gross_profit)}</td>
                <td />
                <td className="text-right whitespace-nowrap">{money(data.totals.custody_fee)}</td>
                <td className="text-right whitespace-nowrap">{money(data.totals.excise_duty)}</td>
                <td className="text-right whitespace-nowrap">{money(data.totals.vat)}</td>
                <td className="text-right whitespace-nowrap">{money(data.totals.total_custody)}</td>
                <td className="text-right whitespace-nowrap">{signed(data.totals.net_profit)}</td>
                <td className="text-right whitespace-nowrap">{signed(data.totals.client_share)}</td>
                <td className="text-right whitespace-nowrap">{signed(data.totals.firm_share)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}

      {editing ? (
        <RecordMonthModal
          fundKey={fund.key}
          row={editing}
          currency={currency}
          onClose={() => setEditing(null)}
          onRecorded={(next) => {
            apply(next, `${editing.month} recorded.`);
            setEditing(null);
          }}
          onError={fail}
        />
      ) : null}

    </Card>
  );
}

/** The month's two recorded figures. Either alone is accepted. */
function RecordMonthModal({
  fundKey,
  row,
  currency,
  onClose,
  onRecorded,
  onError,
}: {
  fundKey: string;
  row: SpecialFundMonthRow;
  currency: string;
  onClose: () => void;
  onRecorded: (schedule: SpecialFundSchedule) => void;
  onError: (cause: unknown) => void;
}) {
  const [profit, setProfit] = useState(String(row.gross_profit));
  // An estimated value is the schedule's own guess, not something recorded,
  // so the field opens empty rather than inviting the guess to be confirmed.
  const [value, setValue] = useState(row.market_value_estimated ? "" : String(row.market_value));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const payload: { month: string; gross_profit?: number; market_value?: number; notes?: string } =
        { month: row.month };
      if (profit.trim() !== "") payload.gross_profit = Number(profit);
      if (value.trim() !== "") payload.market_value = Number(value);
      if (notes.trim() !== "") payload.notes = notes.trim();
      onRecorded(await recordSpecialFundMonth(fundKey, payload));
    } catch (cause) {
      onError(cause);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Record ${row.label}`}
      description="What the fund manager declared the holding earned over the month, and what it was worth at the end of it. The custodian charges on that month-end value, so a month cannot be closed until it is recorded."
    >
      <Field label={`Profit recorded (${currency})`}>
        <Input
          type="number"
          step="0.01"
          value={profit}
          onChange={(event) => setProfit(event.target.value)}
        />
      </Field>
      <Field
        label={`Month-end market value (${currency})`}
        hint={
          row.market_value_estimated
            ? `Nothing recorded yet — the schedule is estimating ${formatMoney(row.market_value, currency)}.`
            : undefined
        }
      >
        <Input
          type="number"
          step="0.01"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <Field label="Notes">
        <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <div className="flex justify-end gap-2 mt-3.5">
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
          {saving ? "Recording…" : "Record"}
        </button>
      </div>
    </Modal>
  );
}

