"use client";

import { useCallback, useMemo, useState } from "react";
import { usePanelData } from "@/app/(app)/accounting/use-panel-data";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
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

  const columns: Column<SpecialFund>[] = [
    {
      header: "Fund",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.fund_name}</span>
          <div className="muted">{row.custodian}</div>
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
      header: "Subscriptions",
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
      header: `Total placed (${currency})`,
      align: "right",
      cell: (row) => formatMoney(row.total_placed, row.currency),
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
        <KpiCard label="Funds held" value={funds.length} />
        <KpiCard
          label={`Total placed (${currency})`}
          value={formatMoney(totalPlaced, currency)}
          hint="Every subscription, at the rate on the day it was placed"
        />
        <KpiCard
          label="Months signed off"
          value={funds.reduce((sum, fund) => sum + fund.closed_months, 0)}
        />
      </Grid>

      <ApiErrorPanel error={state.error} forbidden={state.forbidden} />

      <Card className="mt-3.5" title="Holdings">
        <p className="muted mt-0">
          One row per fund within a portfolio. Subscriptions on different dates are top-ups of the
          same holding, so they roll into one total placed — which is what the fund manager declares
          a profit and a market value against each month.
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

      {active ? <SpecialFundScheduleCard fund={active} onChanged={state.reload} /> : null}
    </>
  );
}

/** One holding's schedule, with the two inputs and the close beside it. */
function SpecialFundScheduleCard({
  fund,
  onChanged,
}: {
  fund: SpecialFund;
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const [schedule, setSchedule] = useState<SpecialFundSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<SpecialFundMonthRow | null>(null);
  const [rates, setRates] = useState(false);

  const load = useCallback(() => fetchSpecialFundSchedule(fund.key), [fund.key]);
  const state = usePanelData(load);
  // The schedule each action hands back is newer than the fetched one, so it
  // wins until the next fetch replaces it.
  const data = schedule ?? state.data;

  const canRecord = can(PERMISSIONS.ordersCreate);
  const canClose = can(PERMISSIONS.accountingPost);
  const canSetRates = can(PERMISSIONS.assetClassesWrite);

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

  return (
    <Card
      className="mt-3.5"
      title={`${fund.fund_name} — monthly schedule`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {canSetRates ? (
            <button type="button" className="btn-secondary" onClick={() => setRates(true)}>
              Rates
            </button>
          ) : null}
          <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!data}>
            Excel
          </button>
        </div>
      }
    >
      <p className="muted mt-0">
        Every month from the first subscription to this one, whether anything was recorded against
        it or not: the custodian charges {data?.rates.custody_rate_pct ?? 0.1}% a year on the
        month-end value — a twelfth each month, plus {data?.rates.excise_duty_pct ?? 20}% excise
        duty and {data?.rates.vat_pct ?? 16}% VAT on the two together — so a month with no profit is
        a cost rather than an absence. What is left divides{" "}
        {data?.rates.client_share_pct ?? 70}% to the client, and SIBK takes the remainder.
      </p>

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

      {rates && data ? (
        <RatesModal
          fundKey={fund.key}
          rates={data.rates}
          onClose={() => setRates(false)}
          onSaved={(note) => {
            setRates(false);
            setMessage(note);
            setError(null);
            setSchedule(null);
            state.reload();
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

/** The four rates the fund's open months are worked out under. */
function RatesModal({
  fundKey,
  rates,
  onClose,
  onSaved,
  onError,
}: {
  fundKey: string;
  rates: SpecialFundRates;
  onClose: () => void;
  onSaved: (note: string) => void;
  onError: (cause: unknown) => void;
}) {
  const [draft, setDraft] = useState<SpecialFundRates>(rates);
  const [saving, setSaving] = useState(false);

  const field = (label: string, key: keyof SpecialFundRates, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        step="0.0001"
        value={String(draft[key])}
        onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
      />
    </Field>
  );

  async function submit() {
    setSaving(true);
    try {
      const result = await saveSpecialFundSettings(fundKey, draft);
      onSaved(
        `Rates saved — they apply to ${result.months_affected} open month(s); ${result.months_closed} closed month(s) keep the rates they were closed on.`,
      );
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
      title="Rates for this fund"
      description="Held per fund, and read only by months not yet closed: a closed month keeps the rates it was actually closed on, so a change here never rewrites a signed-off figure."
    >
      {field("Custody rate % a year", "custody_rate_pct", "A month takes a twelfth of this on the month-end market value.")}
      {field("Excise duty %", "excise_duty_pct", "Charged on the custody fee itself.")}
      {field("VAT %", "vat_pct", "Charged on the custody fee and the excise duty together.")}
      {field("Client share % of net", "client_share_pct", "SIBK takes the remainder, so the two always add back to the net.")}
      <div className="flex justify-end gap-2 mt-3.5">
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}
