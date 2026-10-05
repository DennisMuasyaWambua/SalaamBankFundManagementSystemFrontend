import { Money } from "@/components/currency/currency-switcher";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { formatDate } from "@/lib/format";
import type { PortfolioProfitReport } from "@/lib/types";

/**
 * The client's own statement of what they earned: one line per period, the
 * days their money was at work in it, and what that came to.
 *
 * Deliberately short. The firm's custody fee, the excise duty on it and the
 * VAT on the two together are the firm's costs of running the mandate, not
 * figures a client statement sets out — they stay on the internal report,
 * which is where they are reconciled. What is shown here is what the client
 * made.
 */
export function ClientProfitStatement({ report }: { report: PortfolioProfitReport }) {
  if (report.periods.length === 0) {
    return (
      <p className="muted mt-0">
        No Wakala fixed deposit on this file carries both a start and a maturity date, so there is
        no profit to report yet.
      </p>
    );
  }

  // Days under profit over the whole statement: the last period's running
  // count, not a sum of the rows, which would count a calendar month once
  // for every placement running in it.
  const totalDays = report.periods[report.periods.length - 1]?.cumulative_days ?? 0;

  return (
    <>
      <Grid cols={3}>
        <KpiCard
          label="Profit earned"
          value={<Money kes={report.total.client_share} />}
          tone="positive"
          hint={`Over ${totalDays} day(s) at work`}
        />
        <KpiCard
          label="Earned so far"
          value={<Money kes={report.earned_to_date.client_share} />}
          hint={`To ${formatDate(report.as_of)}; the rest is still running`}
        />
        <KpiCard
          label="Amount placed"
          value={<Money kes={report.principal_kes} />}
          hint={`${report.placement_count} placement(s)${
            report.mixed_currency ? ` in ${report.currencies.join(", ")}` : ""
          }`}
        />
      </Grid>

      <Card
        className="mt-3.5"
        title="What you earned"
        action={
          report.mixed_currency ? (
            <Pill tone="amber">Converted to {report.currency}</Pill>
          ) : (
            <Pill tone="grey">{report.currency}</Pill>
          )
        }
      >
        <p className="muted mt-0">
          Each row is one {periodNoun(report.period)}: how many days your money was at work in it
          and what it earned you. Profit accrues by the day, so a part-{periodNoun(report.period)}{" "}
          earns in proportion to the days it ran. A {periodNoun(report.period)} marked projected has
          not finished yet.
        </p>

        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>{periodHeading(report.period)}</th>
                <th>Covering</th>
                <th className="text-right" title="Days your money was at work in this period">
                  Days
                </th>
                <th className="text-right">Profit earned</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {report.periods.map((period) => (
                <tr key={period.period}>
                  <td className="whitespace-nowrap font-semibold">{period.label}</td>
                  <td className="muted whitespace-nowrap">
                    {formatDate(period.start)} → {formatDate(period.end)}
                  </td>
                  <td className="whitespace-nowrap text-right">{period.days}</td>
                  <td className="whitespace-nowrap text-right font-semibold">
                    <Money kes={period.client_share} />
                  </td>
                  <td>
                    {period.elapsed ? (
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
                <td className="whitespace-nowrap text-right">{totalDays}</td>
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.total.client_share} />
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card className="mt-3.5" title="Your placements">
        <p className="muted mt-0">
          Where the profit above came from. Each placement&rsquo;s principal is shown in the
          currency it was placed in; what it earned you is in {report.currency}.
        </p>

        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Placement</th>
                <th>Term</th>
                <th className="text-right">Days</th>
                <th className="text-right">Profit earned</th>
              </tr>
            </thead>
            <tbody>
              {report.sources.map((source) => (
                <tr key={source.order_id}>
                  <td className="whitespace-nowrap font-semibold">
                    {source.counterparty || source.bank || source.instrument_id}
                  </td>
                  <td className="muted whitespace-nowrap">
                    {formatDate(source.placement_date)} → {formatDate(source.maturity_date)}
                  </td>
                  <td className="whitespace-nowrap text-right">{source.days}</td>
                  <td className="whitespace-nowrap text-right font-semibold">
                    <Money kes={source.client_share} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total</td>
                <td />
                <td />
                <td className="whitespace-nowrap text-right">
                  <Money kes={report.total.client_share} />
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
