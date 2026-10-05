"use client";

import { Fragment, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type {
  PortfolioProfitReport,
  ProfitScheduleFigures,
  ProfitReportSource,
} from "@/lib/types";

/**
 * The profit a client's holdings — or the whole book's — generated over each
 * period: what was earned, every tax and expense taken off it, and what is
 * left. Each period opens to show which placements earned it.
 *
 * Figures are in shillings. Where the holdings span more than one currency
 * they are converted at the published rate, since only a common currency can
 * be added up.
 */

interface MoneyColumn {
  header: string;
  title: string;
  pick: (figures: ProfitScheduleFigures) => number;
  /** The three figures the report is read for: profit, what came off, what is left. */
  emphasis?: boolean;
}

const COLUMNS: MoneyColumn[] = [
  {
    header: "Profit generated",
    title: "Gross profit the placements earned over the period",
    pick: (figures) => figures.gross_profit,
    emphasis: true,
  },
  {
    header: "WHT at source",
    title: "Withholding tax the bank deducts from the profit before it pays it over",
    pick: (figures) => figures.withholding_tax,
  },
  {
    header: "WHT final",
    title: "The final withholding tax due to KRA on the same gross profit",
    pick: (figures) => figures.final_withholding_tax,
  },
  {
    header: "Custody fee",
    title:
      "Charged on the principal, a twelfth of the annual fee each month — the month a term runs to maturity in is exempt",
    pick: (figures) => figures.custody_fee,
  },
  {
    header: "Excise",
    title: "Charged on the custody fee, not on the profit",
    pick: (figures) => figures.excise_duty,
  },
  {
    header: "VAT",
    title: "Charged on the custody fee and the excise duty on it together, not on the profit",
    pick: (figures) => figures.vat,
  },
  {
    header: "Tax / expense",
    title: "Withholding tax, custody fee, excise duty and VAT together",
    pick: (figures) => figures.total_expenses,
    emphasis: true,
  },
  {
    header: "Net amount",
    title: "The profit generated less every tax and expense charged on it",
    pick: (figures) => figures.net_distributable,
    emphasis: true,
  },
  {
    header: "Client share",
    title: "The client's share of the net amount",
    pick: (figures) => figures.client_share,
  },
  {
    header: "SIBK share",
    title: "What SIBK keeps of the net amount",
    pick: (figures) => figures.firm_share,
  },
];

/** What a placement is called on screen. */
function placementName(source: ProfitReportSource): string {
  return source.counterparty || source.bank || source.instrument_id || source.order_id;
}

export function ProfitReportPanel({ report }: { report: PortfolioProfitReport }) {
  const [open, setOpen] = useState<string | null>(null);
  const general = report.scope === "general";
  // Days under profit over the whole report. Read off the last period's
  // running count rather than the total, which the combined schedule leaves
  // at nought: one placement's days added to another's would count the same
  // calendar month twice.
  const totalDays = report.periods[report.periods.length - 1]?.cumulative_days ?? 0;

  if (report.periods.length === 0) {
    return (
      <p className="muted mt-0">
        {general
          ? "No Wakala fixed deposit on the book carries both a start and a maturity date, so there is no profit to report yet."
          : "This client holds no Wakala fixed deposit with both a start and a maturity date on file, so there is no profit to report yet."}
      </p>
    );
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Profit generated"
          value={<Money kes={report.total.gross_profit} />}
          hint={
            <>
              Earned to {formatDate(report.as_of)}:{" "}
              <Money kes={report.earned_to_date.gross_profit} />
            </>
          }
        />
        <KpiCard
          label="Tax & expense"
          value={<Money kes={report.total.total_expenses} />}
          hint="Withholding tax, custody fee, excise duty and VAT"
        />
        <KpiCard
          label="Net amount"
          value={<Money kes={report.total.net_distributable} />}
          tone="positive"
          hint={
            <>
              Earned to date:{" "}
              <Money kes={report.earned_to_date.net_distributable} />
            </>
          }
        />
        <KpiCard
          label="Placed"
          value={<Money kes={report.principal_kes} />}
          hint={`${report.placement_count} placement(s)${
            report.mixed_currency ? ` in ${report.currencies.join(", ")}` : ""
          }`}
        />
      </Grid>

      <Card
        className="mt-3.5"
        title="Profit by period"
        action={
          report.mixed_currency ? (
            <Pill tone="amber">Converted to {report.currency}</Pill>
          ) : (
            <Pill tone="grey">{report.currency}</Pill>
          )
        }
      >
        <p className="muted mt-0">
          Each row is one {periodNoun(report.period)}: the profit the placements earned in it, every
          tax and expense charged on that profit, and the net left to share. Open a row to see which
          placements generated it. A {periodNoun(report.period)} counts as earned only once every
          month in it has run; later ones are still projected over the placements&rsquo; terms.
        </p>

        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>{periodHeading(report.period)}</th>
                <th>Covering</th>
                <th
                  className="text-right"
                  title="Days held in the period — profit accrues by the day"
                >
                  Days
                </th>
                {COLUMNS.map((column) => (
                  <th key={column.header} className="text-right" title={column.title}>
                    {column.header}
                  </th>
                ))}
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {report.periods.map((period) => {
                const expanded = open === period.period;
                return (
                  <Fragment key={period.period}>
                    <tr>
                      <td className="whitespace-nowrap font-semibold">
                        <button
                          type="button"
                          className="flex items-center gap-1.5 text-left font-semibold"
                          aria-expanded={expanded}
                          onClick={() => setOpen(expanded ? null : period.period)}
                        >
                          <span className="muted print:hidden">{expanded ? "▾" : "▸"}</span>
                          {period.label}
                        </button>
                      </td>
                      <td className="muted whitespace-nowrap">
                        {formatDate(period.start)} → {formatDate(period.end)}
                      </td>
                      <td className="whitespace-nowrap text-right">{period.days}</td>
                      {COLUMNS.map((column) => (
                        <td
                          key={column.header}
                          className={`whitespace-nowrap text-right ${
                            column.emphasis ? "font-semibold" : ""
                          }`}
                        >
                          <Money kes={column.pick(period)} />
                        </td>
                      ))}
                      <td>
                        {period.elapsed ? (
                          <Pill tone="green">Earned</Pill>
                        ) : (
                          <Pill tone="grey">Projected</Pill>
                        )}
                      </td>
                    </tr>

                    {expanded
                      ? period.sources.map((source) => (
                          <tr key={`${period.period}-${source.order_id}`} className="bg-bg">
                            <td className="whitespace-nowrap pl-6 text-[12px]">
                              ↳ {placementName(source)}{" "}
                              <span className="muted">
                                at {formatPercent(source.profit_rate, 2)}
                              </span>
                            </td>
                            <td className="muted text-[12px]">
                              {[general ? source.client_name : null, source.portfolio_name]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </td>
                            <td className="whitespace-nowrap text-right text-[12px]">
                              {source.days}
                            </td>
                            {COLUMNS.map((column) => (
                              <td
                                key={column.header}
                                className="whitespace-nowrap text-right text-[12px]"
                              >
                                <Money kes={column.pick(source)} />
                              </td>
                            ))}
                            <td />
                          </tr>
                        ))
                      : null}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total</td>
                <td />
                <td className="whitespace-nowrap text-right">{totalDays}</td>
                {COLUMNS.map((column) => (
                  <td key={column.header} className="whitespace-nowrap text-right">
                    <Money kes={column.pick(report.total)} />
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card className="mt-3.5" title="What generated this profit">
        <p className="muted mt-0">
          Every Wakala fixed deposit behind the figures above, over the whole span, largest earner
          first. A placement&rsquo;s principal is shown in the currency it was placed in; its profit,
          tax and net are converted to {report.currency}.
        </p>

        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Placement</th>
                {general ? <th>Client</th> : null}
                <th>Portfolio</th>
                <th>Custodian</th>
                <th className="text-right">Principal</th>
                <th className="text-right">Rate</th>
                <th>Term</th>
                <th className="text-right">Profit generated</th>
                <th className="text-right">Tax / expense</th>
                <th className="text-right">Net amount</th>
              </tr>
            </thead>
            <tbody>
              {report.sources.map((source) => (
                <tr key={source.order_id}>
                  <td className="whitespace-nowrap font-semibold">{placementName(source)}</td>
                  {general ? <td>{source.client_name || "—"}</td> : null}
                  <td>{source.portfolio_name || "—"}</td>
                  <td>{source.custodian || "—"}</td>
                  <td className="whitespace-nowrap text-right">
                    {formatMoney(source.principal, source.currency || report.currency)}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {formatPercent(source.profit_rate, 2)}
                  </td>
                  <td className="muted whitespace-nowrap">
                    {formatDate(source.placement_date)} → {formatDate(source.maturity_date)}
                  </td>
                  <td className="whitespace-nowrap text-right font-semibold">
                    <Money kes={source.gross_profit} />
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <Money kes={source.total_expenses} />
                  </td>
                  <td className="whitespace-nowrap text-right font-semibold">
                    <Money kes={source.net_distributable} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total</td>
                {general ? <td /> : null}
                <td />
                <td />
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.principal_kes} />
                </td>
                <td />
                <td />
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.total.gross_profit} />
                </td>
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.total.total_expenses} />
                </td>
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.total.net_distributable} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </>
  );
}

function periodNoun(period: PortfolioProfitReport["period"]): string {
  switch (period) {
    case "quarterly":
      return "quarter";
    case "semi-annual":
      return "half year";
    case "annual":
      return "year";
    default:
      return "month";
  }
}

function periodHeading(period: PortfolioProfitReport["period"]): string {
  switch (period) {
    case "quarterly":
      return "Quarter";
    case "semi-annual":
      return "Half year";
    case "annual":
      return "Year";
    default:
      return "Month";
  }
}
