import type { Metadata } from "next";
import { ExpectedIncomeCalendar } from "@/components/accounting/expected-income-calendar";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { ReportLink } from "@/components/ui/gated";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ExpectedIncomeCalendar as Calendar } from "@/lib/types";

export const metadata: Metadata = { title: "Maturity & Liquidity | Salaam Fund Management" };

/**
 * When the capital itself comes back, as against the profit it earns on the
 * way — which is the same register read the other way round, on Income &
 * Corporate Actions.
 *
 * A financing facility is deliberately absent: it amortises, so its capital
 * comes back inside the repayments on that other screen rather than at a
 * maturity of its own, and listing it in both places would count it twice.
 */
export default async function MaturityPage() {
  const { data, error, forbidden } = await getFromBackend<Calendar>(
    BACKEND_ROUTES.ledger.expectedIncome("event_type=MATURITY"),
  );

  return (
    <>
      <PageHeader
        title="Maturity & Liquidity"
        description="Forward-looking view of redemptions, rollovers and cash requirements."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/ledger/expected-income" />
            <ReportLink kind="maturity" label="Export Maturity Ladder" />
          </>
        }
      />

      {data ? (
        <ExpectedIncomeCalendar
          calendar={data}
          noun="maturity"
          empty="Nothing matures on the current forecast. Rebuild it if placements have been raised since it last ran."
        />
      ) : (
        <ApiErrorPanel error={error ?? "No maturities"} forbidden={forbidden} />
      )}

      <p className="muted mt-3.5 mb-0">
        Each maturity is the placement&rsquo;s own capital falling due on its own maturity date —
        a deposit&rsquo;s principal, a sukuk&rsquo;s face value — carried at what comes back rather
        than at a market price. A row still showing after its date is capital that has not been
        redeemed or rolled: the forecast keeps it in view rather than letting it drop off the
        calendar.
      </p>
    </>
  );
}
