import type { Metadata } from "next";
import { ExpectedIncomeCalendar } from "@/components/accounting/expected-income-calendar";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { ReportLink } from "@/components/ui/gated";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ExpectedIncomeCalendar as Calendar } from "@/lib/types";

export const metadata: Metadata = { title: "Income & Corporate Actions | Salaam Fund Management" };

/**
 * When the book's profit is next due, across every asset class that earns on
 * a schedule.
 *
 * The guide's rule is that income is forecast and then matched as the cash
 * arrives, rather than waiting for somebody to notice a receipt: a
 * distribution that never turns up is only visible if it was expected. This
 * is that forecast — the profit half of it. The capital coming back at the
 * end of a placement is the same register read the other way round, and sits
 * on Maturity & Liquidity.
 */
export default async function CashPage() {
  const { data, error, forbidden } = await getFromBackend<Calendar>(
    BACKEND_ROUTES.ledger.expectedIncome("event_type=PROFIT_DISTRIBUTION"),
  );

  return (
    <>
      <PageHeader
        title="Income & Corporate Actions"
        description="Profit expected across every asset class, when it falls due, and what is already late."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/ledger/expected-income" />
            <ReportLink kind="cash" label="Export Cash Report" />
          </>
        }
      />

      {data ? (
        <ExpectedIncomeCalendar
          calendar={data}
          noun="distribution"
          empty="No profit is scheduled. Rebuild the forecast if placements have been raised since it last ran."
        />
      ) : (
        <ApiErrorPanel error={error ?? "No expected income"} forbidden={forbidden} />
      )}

      <p className="muted mt-3.5 mb-0">
        Worked out from each placement&rsquo;s own schedule — a Wakala deposit month by month, a
        sukuk coupon by coupon, a financing facility repayment by repayment — so a figure here and
        the same placement&rsquo;s own schedule cannot disagree. A special fund is absent on
        purpose: it pays what its manager declares, on terms the firm does not set, so there is
        nothing to forecast from. Investment property is billed through the rent invoice register
        instead, which is already a record of money expected.
      </p>
    </>
  );
}
