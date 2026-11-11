import type { Metadata } from "next";
import { ModelsWorkspace } from "@/components/portfolios/models-workspace";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ModelPortfolio, PortfolioDrift } from "@/lib/types";

export const metadata: Metadata = { title: "Models & Rebalancing | Salaam Fund Management" };

/**
 * The guide's §3: "Model portfolios, drift per client, rebalancing across
 * many portfolios" — three things on one screen because they are one chain.
 * A model states the split, drift measures how far each mandate has moved
 * from it, and a proposal says what it would take to close the gap.
 *
 * A mandate that follows no model is still measured, against its own
 * approved allocation version — which is the authority for a portfolio
 * allocated on its own terms. Both are expressed against the same
 * asset-class register, so the two are comparable in one list.
 *
 * Holdings are read from the same book the dashboard and the portfolio
 * pages read, rather than from the Phase 3 ledger: the two are not yet in
 * step, and a drift figure that disagreed with the allocation shown on a
 * portfolio's own page would be worse than no figure at all.
 */
export default async function ModelsPage() {
  const [models, drift] = await Promise.all([
    getFromBackend<ModelPortfolio[]>(BACKEND_ROUTES.models.list()),
    getFromBackend<PortfolioDrift[]>(BACKEND_ROUTES.models.drift()),
  ]);

  if (models.forbidden) {
    return (
      <>
        <PageHeader
          title="Models & Rebalancing"
          description="Model portfolios, how far each mandate has drifted, and what would bring it back."
        />
        <ApiErrorPanel error={models.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Models & Rebalancing"
        description="Target allocations many mandates follow, how far each has drifted from the one that governs it, and what it would take to trade them back."
        actions={<DataSourceNote live endpoint="GET /api/models/drift" />}
      />

      <ApiErrorPanel error={models.error} />
      <ApiErrorPanel error={drift.error} />

      <ModelsWorkspace models={models.data ?? []} initialDrift={drift.data ?? []} />
    </>
  );
}
