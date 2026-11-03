import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ClientCashFlow, Portfolio } from "@/lib/types";
import { CashFlowsWorkspace } from "./cash-flows-workspace";

export const metadata: Metadata = { title: "Client Cash Flows | Salaam Fund Management" };

/**
 * Money in and out of client portfolios.
 *
 * Two regulations meet on this screen. Reg 26 wants the source of funds
 * captured with each investment, which is why a category alone will not do
 * and the description is required. Regs 28 to 30 want client money in a
 * segregated trust account, which is why every movement names the account it
 * went through — and why a portfolio with no trust account on its register
 * cannot record money at all.
 *
 * The money itself is a ledger entry and still needs a checker: recording a
 * cash flow raises the entry, it does not post it.
 */
export default async function ClientCashFlowsPage() {
  const [flows, portfolios] = await Promise.all([
    getFromBackend<ClientCashFlow[]>(BACKEND_ROUTES.cashFlows.list),
    getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list),
  ]);

  if (flows.forbidden) {
    return (
      <>
        <PageHeader
          title="Client Cash Flows"
          description="Deposits and withdrawals per portfolio, with the source of funds."
        />
        <ApiErrorPanel error={flows.error} forbidden />
      </>
    );
  }

  const rows = flows.data ?? [];
  const escalated = rows.filter((row) => row.aml_outcome === "ESCALATED").length;
  const awaitingPosting = rows.filter((row) => !row.posted).length;
  const deposits = rows.filter((row) => row.direction === "DEPOSIT").length;

  return (
    <>
      <PageHeader
        title="Client Cash Flows"
        description="Every movement of client money, with where it came from (Conduct of Business reg 26) and the segregated trust account it went through (regs 28 to 30). Recording a movement raises the ledger entry; posting it still takes a second person."
        actions={<DataSourceNote live endpoint="GET /api/client-cash-flows" />}
      />

      <ApiErrorPanel error={flows.error} />

      <Grid cols={4}>
        <KpiCard label="Movements" value={rows.length} hint={`${deposits} in, ${rows.length - deposits} out`} />
        <KpiCard
          label="Awaiting posting"
          value={awaitingPosting}
          tone={awaitingPosting > 0 ? "negative" : "positive"}
          hint="Recorded, not yet in the ledger"
        />
        <KpiCard
          label="AML escalated"
          value={escalated}
          tone={escalated > 0 ? "negative" : "positive"}
          hint="Recorded and referred, never silently refused"
        />
        <KpiCard
          label="Portfolios"
          value={(portfolios.data ?? []).length}
          hint="Each needs a trust account before money can move"
        />
      </Grid>

      <CashFlowsWorkspace flows={rows} portfolios={portfolios.data ?? []} />
    </>
  );
}
