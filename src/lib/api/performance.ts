import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { PortfolioPerformance } from "@/lib/types";

/**
 * What a mandate actually returned over a window.
 *
 * Every figure is worked out on the server from valuations, client cash
 * flows and benchmark levels that were each approved elsewhere — nothing
 * here computes a return, and nothing here should: the guide asks that both
 * formulas be confirmed with the business, and a second implementation in
 * the browser would be a second thing to confirm.
 */

/** GET /api/performance/portfolios/{portfolioID} */
export function fetchPortfolioPerformance(
  portfolioID: string,
  params: { from: string; to: string; benchmarkID?: string },
) {
  const query = new URLSearchParams({ from: params.from, to: params.to });
  if (params.benchmarkID) query.set("benchmark_id", params.benchmarkID);
  return api.get<PortfolioPerformance>(
    APP_ROUTES.proxy(BACKEND_ROUTES.performance.portfolio(portfolioID, query.toString())),
  );
}
