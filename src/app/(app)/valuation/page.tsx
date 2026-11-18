import type { Metadata } from "next";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Portfolio } from "@/lib/types";
import { PortfolioNavWorkspace } from "./portfolio-nav-workspace";
import { ValuationPanel } from "./valuation-panel";

export const metadata: Metadata = { title: "Valuation & NAV | Salaam Fund Management" };

/**
 * Two things called a valuation, on one screen because they are easy to
 * mistake for each other.
 *
 * The panel above totals the firm's own book and checks the controls that
 * gate signing anything off. Below it is the client's own mandate: one NAV
 * per portfolio per date, struck on stored inputs so the figure can be
 * reproduced to the cent next year — which is what a client statement and the
 * CMA return are both read off.
 */
export default async function ValuationPage() {
  const portfolios = await getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list);

  return (
    <>
      <ValuationPanel />

      <ApiErrorPanel error={portfolios.error} />

      <PortfolioNavWorkspace portfolios={portfolios.data ?? []} />
    </>
  );
}
