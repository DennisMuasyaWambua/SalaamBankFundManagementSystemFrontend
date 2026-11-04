import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Portfolio } from "@/lib/types";
import { PositionsWorkspace } from "./positions-workspace";

export const metadata: Metadata = { title: "Positions & Cash | Salaam Fund Management" };

/**
 * The book of record: what each portfolio holds and what it has in cash,
 * derived from posted ledger entries rather than stored beside them.
 *
 * The two bases are the point of this screen. A holding exists on its trade
 * date — the deal is done — while the money moves on the settlement date, so
 * the same portfolio has two correct answers on any day it has an unsettled
 * trade. Reporting one where the other is meant is the classic reason a
 * custodian reconciliation appears to break for a week around each month end,
 * so both are shown and labelled.
 *
 * Every figure here is a sum over ledger lines. Nothing on this screen can
 * disagree with the entries behind it, which is what the ledger was built for.
 */
export default async function PositionsPage() {
  const portfolios = await getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list);

  if (portfolios.forbidden) {
    return (
      <>
        <PageHeader
          title="Positions & Cash"
          description="Holdings and cash per portfolio, derived from the ledger."
        />
        <ApiErrorPanel error={portfolios.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Positions & Cash"
        description="What each portfolio holds and what it can spend, replayed from posted ledger entries on every read. A holding counts from its trade date; cash moves on its settlement date — so both bases are shown, because on any day with an unsettled trade they are different and both are right."
        actions={<DataSourceNote live endpoint="GET /api/ledger/portfolios/{id}/positions" />}
      />

      <ApiErrorPanel error={portfolios.error} />

      <PositionsWorkspace portfolios={portfolios.data ?? []} />
    </>
  );
}
