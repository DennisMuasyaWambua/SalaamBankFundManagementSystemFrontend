"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { ApiError } from "@/lib/api/http";
import { fetchClientFixedDepositSchedule, fetchProfitSchedule } from "@/lib/api/operations";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type {
  ClientFixedDepositSchedule,
  FixedDepositProfitSchedule,
  ProfitScheduleFigures,
  ProfitScheduleMonth,
  ProfitScheduleTerms,
} from "@/lib/types";

/**
 * A Wakala fixed deposit's profit schedule, month by month over its own term:
 * what the deposit earns, what comes off it, and how what is left is split
 * between the client and the firm.
 *
 * Two ways in, both of which open the same table. One deposit's schedule is
 * read from the placement itself; a client's is every deposit they hold,
 * combined on one calendar and converted to shillings, since a client may
 * hold placements in more than one currency and only a common currency can
 * be added up.
 */

/* ---- The table ---- */

/** How a figure is shown: in the placement's own currency, or converted. */
type MoneyRenderer = (value: number) => ReactNode;

const inCurrency =
  (currency: string): MoneyRenderer =>
  (value) =>
    formatMoney(value, currency);

/** Shillings, so the page's currency switcher applies. */
const inShillings: MoneyRenderer = (value) => <Money kes={value} />;

const FIGURE_COLUMNS: Array<{
  header: string;
  title?: string;
  value: (figures: ProfitScheduleFigures) => number;
  emphasis?: boolean;
}> = [
  { header: "Gross profit", value: (f) => f.gross_profit, emphasis: true },
  {
    header: "WHT at source",
    title: "Withholding tax the bank deducts from gross profit before it pays it over",
    value: (f) => f.withholding_tax,
  },
  {
    header: "WHT final",
    title: "The final withholding tax due to KRA on the same gross profit",
    value: (f) => f.final_withholding_tax,
  },
  {
    header: "Custody fee",
    title: "Charged on the principal, a twelfth of the annual fee each month",
    value: (f) => f.custody_fee,
  },
  { header: "VAT", title: "On the custody fee, not on the profit", value: (f) => f.vat },
  { header: "Excise", title: "On the custody fee, not on the profit", value: (f) => f.excise_duty },
  { header: "Expenses", value: (f) => f.total_expenses },
  { header: "Net", title: "Gross profit less every expense", value: (f) => f.net_distributable, emphasis: true },
  { header: "Client share", value: (f) => f.client_share, emphasis: true },
  { header: "Firm share", value: (f) => f.firm_share },
];

export function ProfitScheduleTable({
  months,
  total,
  money,
}: {
  months: ProfitScheduleMonth[];
  total: ProfitScheduleFigures;
  money: MoneyRenderer;
}) {
  if (months.length === 0) {
    return <p className="muted">No month of this term carries a profit to schedule.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Month</th>
            <th>Covering</th>
            <th className="text-right">Days</th>
            {FIGURE_COLUMNS.map((column) => (
              <th key={column.header} className="text-right" title={column.title}>
                {column.header}
              </th>
            ))}
            <th>State</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.period}>
              <td className="whitespace-nowrap font-semibold">{month.label}</td>
              <td className="whitespace-nowrap muted">
                {formatDate(month.start)} → {formatDate(month.end)}
              </td>
              <td className="text-right">{month.days}</td>
              {FIGURE_COLUMNS.map((column) => (
                <td
                  key={column.header}
                  className={`text-right whitespace-nowrap ${column.emphasis ? "font-semibold" : ""}`}
                >
                  {money(column.value(month))}
                </td>
              ))}
              <td>
                {month.elapsed ? (
                  <Pill tone="green">Earned</Pill>
                ) : (
                  <Pill tone="grey">Projected</Pill>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td>Total</td>
            <td />
            <td className="text-right">{total.days || "—"}</td>
            {FIGURE_COLUMNS.map((column) => (
              <td key={column.header} className="text-right whitespace-nowrap">
                {money(column.value(total))}
              </td>
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** The rates the schedule was worked out under, stated rather than assumed. */
function TermsNote({ terms, currency }: { terms: ProfitScheduleTerms; currency?: string }) {
  return (
    <p className="muted mt-0">
      Gross profit = principal × rate × days held ÷ {terms.day_count_basis}
      {currency ? ` (${currency})` : ""} · withholding {formatPercent(terms.withholding_tax_pct, 0)} at
      source and {formatPercent(terms.final_withholding_tax_pct, 0)} final · custody fee{" "}
      {formatPercent(terms.custody_fee_pct, 2)} p.a. with VAT {formatPercent(terms.vat_pct, 0)} and
      excise {formatPercent(terms.excise_duty_pct, 0)} on it · client takes{" "}
      {formatPercent(terms.client_share_pct, 0)} of the net.{" "}
      {terms.day_count === "inclusive"
        ? "Days are counted inclusive of the first."
        : "Days held in a month are end − start."}{" "}
      {terms.overridden ? (
        <Pill tone="amber">On this placement&rsquo;s own terms</Pill>
      ) : (
        <span>On the firm&rsquo;s standard terms.</span>
      )}
    </p>
  );
}

/* ---- One deposit ---- */

export function DepositProfitSchedule({ schedule }: { schedule: FixedDepositProfitSchedule }) {
  const currency = schedule.currency || "KES";
  const money = inCurrency(currency);
  const text = (value: number) => formatMoney(value, currency);
  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Principal"
          value={text(schedule.principal)}
          hint={`${schedule.custodian} · ${formatPercent(schedule.profit_rate, 2)} p.a.`}
        />
        <KpiCard
          label="Term"
          value={`${formatDate(schedule.placement_date)} → ${formatDate(schedule.maturity_date)}`}
          hint={`${schedule.months.length} month(s) · ${schedule.total.days} days held`}
        />
        <KpiCard
          label="Gross profit over the term"
          value={text(schedule.total.gross_profit)}
          hint={`Earned to ${formatDate(schedule.as_of)}: ${text(schedule.earned_to_date.gross_profit)}`}
        />
        <KpiCard
          label="Client share over the term"
          value={text(schedule.total.client_share)}
          tone="positive"
          hint={`Firm ${text(schedule.total.firm_share)} · earned to date ${text(
            schedule.earned_to_date.client_share,
          )}`}
        />
      </Grid>

      <Card className="mt-3.5" title="How the profit is worked out">
        <TermsNote terms={schedule.terms} currency={schedule.currency} />
        <ProfitScheduleTable months={schedule.months} total={schedule.total} money={money} />
      </Card>
    </>
  );
}

/* ---- One client, every deposit they hold ---- */

export function ClientProfitSchedule({ schedule }: { schedule: ClientFixedDepositSchedule }) {
  const [openDeposit, setOpenDeposit] = useState<string | null>(
    schedule.deposits.length === 1 ? schedule.deposits[0]?.order_id ?? null : null,
  );

  if (schedule.deposits.length === 0) {
    return (
      <p className="muted">
        This client holds no fixed deposit with both a start and a maturity date on file, so there
        is nothing to schedule.
      </p>
    );
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Placed"
          value={<Money kes={schedule.principal_kes} />}
          hint={`${schedule.deposits.length} placement(s)${
            schedule.mixed_currency ? ` in ${schedule.currencies.join(", ")}` : ""
          }`}
        />
        <KpiCard
          label="Gross profit over the terms"
          value={<Money kes={schedule.total.gross_profit} />}
          hint={
            <>
              Earned to {formatDate(schedule.as_of)}:{" "}
              <Money kes={schedule.earned_to_date.gross_profit} />
            </>
          }
        />
        <KpiCard
          label="Client share over the terms"
          value={<Money kes={schedule.total.client_share} />}
          tone="positive"
          hint={<>Earned to date <Money kes={schedule.earned_to_date.client_share} /></>}
        />
        <KpiCard
          label="Firm share over the terms"
          value={<Money kes={schedule.total.firm_share} />}
          hint={<>Earned to date <Money kes={schedule.earned_to_date.firm_share} /></>}
        />
      </Grid>

      <Card
        className="mt-3.5"
        title="Combined schedule"
        action={
          schedule.mixed_currency ? (
            <Pill tone="amber">Converted to {schedule.currency}</Pill>
          ) : (
            <Pill tone="grey">{schedule.currency}</Pill>
          )
        }
      >
        <p className="muted mt-0">
          Every placement this client holds, month by month on one calendar. A month counts as
          earned only once every placement running in it has closed the month out. Days are the
          longest any one placement was held that month, not a sum.
        </p>
        <ProfitScheduleTable
          months={schedule.months}
          total={schedule.total}
          money={inShillings}
        />
      </Card>

      <Card className="mt-3.5" title="By placement">
        <div className="flex flex-col gap-2">
          {schedule.deposits.map((deposit) => {
            const money = inCurrency(deposit.currency || "KES");
            const open = openDeposit === deposit.order_id;
            return (
              <div key={deposit.order_id} className="border border-line rounded-lg p-3">
                <button
                  type="button"
                  className="btn-secondary w-full !justify-between flex items-center gap-3 text-left"
                  aria-expanded={open}
                  onClick={() => setOpenDeposit(open ? null : deposit.order_id)}
                >
                  <span>
                    <b>{deposit.counterparty || deposit.instrument_id}</b>{" "}
                    <span className="muted">
                      {money(deposit.principal)} at {formatPercent(deposit.profit_rate, 2)} ·{" "}
                      {formatDate(deposit.placement_date)} → {formatDate(deposit.maturity_date)}
                    </span>
                  </span>
                  <span className="muted">
                    client {money(deposit.total.client_share)} {open ? "▴" : "▾"}
                  </span>
                </button>
                {open ? (
                  <div className="mt-3">
                    <TermsNote terms={deposit.terms} currency={deposit.currency} />
                    <ProfitScheduleTable
                      months={deposit.months}
                      total={deposit.total}
                      money={money}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}

/* ---- The two ways in ---- */

/** Loads once the dialog is opened, so a table of placements costs nothing. */
function useLoaded<T>(load: () => Promise<T>, open: boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((problem) => {
        if (cancelled) return;
        setError(
          problem instanceof ApiError ? problem.message : "The profit schedule could not be read",
        );
      });
    return () => {
      cancelled = true;
    };
    // load is rebuilt each render; the identifiers it closes over are what
    // actually decide the request, and the caller keeps those stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return { data, error };
}

export function DepositProfitScheduleButton({
  orderID,
  name,
  label = "Profit schedule",
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the placement is called, for the dialog's heading. */
  name: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data, error } = useLoaded(() => fetchProfitSchedule(orderID), open);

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
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Profit schedule — ${name}`}
        description={
          data
            ? `${data.client_name || "Unassigned client"} · ${data.portfolio_name} · ${data.bank || data.counterparty}`
            : "Month by month over the placement's own term."
        }
      >
        <FormError message={error} />
        {data ? <DepositProfitSchedule schedule={data} /> : error ? null : <p className="muted">Working out the schedule…</p>}
      </Modal>
    </>
  );
}

export function ClientProfitScheduleButton({
  clientID,
  clientName,
  label = "Profit schedule",
  className = "btn-secondary !py-1 !px-2",
}: {
  clientID: string;
  clientName: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data, error } = useLoaded(() => fetchClientFixedDepositSchedule(clientID), open);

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
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Fixed deposit profit schedule — ${clientName}`}
        description="Every Wakala fixed deposit this client holds, month by month, combined and by placement."
      >
        <FormError message={error} />
        {data ? <ClientProfitSchedule schedule={data} /> : error ? null : <p className="muted">Working out the schedule…</p>}
      </Modal>
    </>
  );
}
