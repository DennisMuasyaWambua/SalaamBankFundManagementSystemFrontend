"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { FormError, FormSuccess } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { rebuildExpectedIncome } from "@/lib/api/ledger";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { ExpectedIncomeCalendar as Calendar, ExpectedIncomeLine } from "@/lib/types";

/**
 * When the book's profit is next due, by asset class and by month.
 *
 * Nothing here is worked out in the browser. Each asset class already
 * computes when its own profit falls due — a deposit month by month, a sukuk
 * coupon by coupon, a facility repayment by repayment — and the service fans
 * out over those same engines, so this calendar and a placement's own
 * schedule cannot disagree. See services/expected_income.go.
 *
 * Amounts are the net expected: what the payer actually hands over, after
 * the withholding it deducts at source. That is the figure a receipt gets
 * matched against, so it is the one a calendar should total.
 */
export function ExpectedIncomeCalendar({
  calendar,
  /** What the page calls these payments, for the headings. */
  noun = "payment",
  empty,
}: {
  calendar: Calendar;
  noun?: string;
  empty: string;
}) {
  const { can } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The first payment not already late — what the desk is actually waiting
  // for, as against what it should already have chased.
  const next = calendar.lines.find((line) => !line.overdue);

  async function rebuild() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await rebuildExpectedIncome();
      setMessage(
        `${formatNumber(result.written)} ${noun}(s) expected across ${formatNumber(
          result.placements,
        )} placement(s)${
          result.removed > 0 ? `, ${formatNumber(result.removed)} no longer expected` : ""
        }.`,
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The forecast could not be rebuilt");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label={`Expected (${calendar.currency})`}
          value={formatMoney(calendar.total, calendar.currency)}
          hint={`${formatNumber(calendar.lines.length)} ${noun}(s) still to come`}
        />
        <KpiCard
          label={`Overdue (${calendar.currency})`}
          value={formatMoney(calendar.overdue_total, calendar.currency)}
          tone={calendar.overdue_total > 0 ? "negative" : "positive"}
          hint="Past its date with nothing received against it"
        />
        <KpiCard
          label="Next due"
          value={next ? formatDate(next.pay_date) : "—"}
          hint={
            next
              ? `${next.asset_class} · ${formatMoney(next.net_expected, next.currency)}`
              : "Nothing further scheduled"
          }
        />
        <KpiCard
          label="Asset classes"
          value={formatNumber(calendar.by_asset_class.length)}
          hint={`Carrying a ${noun} still to be paid`}
        />
      </Grid>

      {can(PERMISSIONS.ledgerWrite) ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary" disabled={busy} onClick={rebuild}>
            {busy ? "Rebuilding…" : "Rebuild forecast"}
          </button>
          <span className="muted">
            Re-reads every placement&rsquo;s own schedule. Nothing posts, and a {noun} already
            confirmed or matched is left as it is.
          </span>
        </div>
      ) : null}
      <FormError message={error} />
      <FormSuccess message={message} />

      <SplitGrid className="mt-3.5">
        <Card title="By asset class" action={<span className="muted">Net expected</span>}>
          <DataTable
            columns={classColumns(calendar.currency)}
            rows={calendar.by_asset_class}
            rowKey={(row) => row.key}
            empty="No asset class carries anything still to be paid."
          />
        </Card>
        <Card title="By month" action={<span className="muted">When it falls due</span>}>
          <DataTable
            columns={monthColumns(calendar.currency)}
            rows={calendar.by_month}
            rowKey={(row) => row.key}
            empty="Nothing is scheduled."
          />
        </Card>
      </SplitGrid>

      <Card className="mt-3.5" title="Schedule" action={<span className="muted">Earliest first</span>}>
        <DataTable
          columns={lineColumns(calendar.currency)}
          rows={calendar.lines}
          rowKey={(row) => row.id}
          empty={empty}
        />
      </Card>

      {calendar.unforecastable && calendar.unforecastable.length > 0 ? (
        <Card className="mt-3.5" title="Not forecastable">
          <p className="muted mt-0">
            These placements carry nothing the calendar above can be worked out from, so they are
            named here rather than left to read as though nothing were due on them.
          </p>
          <ul className="m-0 pl-5">
            {calendar.unforecastable.map((row) => (
              <li key={row.order_id}>
                <b>{row.order_number}</b> <span className="muted">{row.asset_class}</span> —{" "}
                {row.reason}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

const classColumns = (currency: string): Column<Calendar["by_asset_class"][number]>[] => [
  { header: "Asset class", cell: (row) => row.label },
  { header: "Payments", cell: (row) => formatNumber(row.count), align: "right" },
  {
    header: `Expected (${currency})`,
    cell: (row) => formatMoney(row.amount, currency),
    align: "right",
  },
  {
    header: `Overdue (${currency})`,
    cell: (row) =>
      row.overdue ? (
        <span className="text-negative">{formatMoney(row.overdue, currency)}</span>
      ) : (
        <span className="muted">—</span>
      ),
    align: "right",
  },
];

const monthColumns = (currency: string): Column<Calendar["by_month"][number]>[] => [
  { header: "Month", cell: (row) => row.label },
  { header: "Payments", cell: (row) => formatNumber(row.count), align: "right" },
  {
    header: `Expected (${currency})`,
    cell: (row) => formatMoney(row.amount, currency),
    align: "right",
  },
];

const lineColumns = (currency: string): Column<ExpectedIncomeLine>[] => [
  {
    header: "Due",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {formatDate(row.pay_date)}
        {row.overdue ? (
          <span className="block">
            <Pill tone="amber">Overdue</Pill>
          </span>
        ) : null}
      </span>
    ),
  },
  { header: "Asset class", cell: (row) => row.asset_class },
  {
    header: "Placement",
    cell: (row) => (
      <span>
        {row.counterparty || row.instrument || row.order_number || "—"}
        {row.order_number ? (
          <span className="muted block text-[10px]">{row.order_number}</span>
        ) : null}
      </span>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || "—" },
  { header: "Portfolio", cell: (row) => row.portfolio_name || "—" },
  {
    header: "Period",
    cell: (row) =>
      row.period_start && row.period_end ? (
        <span className="muted whitespace-nowrap">
          {formatDate(row.period_start)} → {formatDate(row.period_end)}
        </span>
      ) : (
        // A maturity returns the capital on a date; it does not earn over a
        // period, and an invented one would read as though it had.
        <span className="muted">—</span>
      ),
  },
  { header: "Gross", cell: (row) => formatMoney(row.gross_expected, row.currency), align: "right" },
  {
    header: "WHT",
    cell: (row) =>
      row.withholding_expected > 0 ? (
        formatMoney(row.withholding_expected, row.currency)
      ) : (
        <span className="muted">—</span>
      ),
    align: "right",
  },
  { header: "Net", cell: (row) => formatMoney(row.net_expected, row.currency), align: "right" },
  {
    header: `Net (${currency})`,
    cell: (row) => formatMoney(row.net_expected_base, currency),
    align: "right",
  },
];
