import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { DashboardDrilldown, ProfitTrend } from "@/lib/types";

/** Browser-side dashboard calls, so a KPI's drilldown opens without a full navigation. */

function withQuery(path: string, params: Readonly<Record<string, string | undefined>>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return APP_ROUTES.proxy(query ? `${path}?${query}` : path);
}

/**
 * The rows behind one figure on the executive dashboard. `metric` names the
 * figure (total_aum, invested, cash, allocation, custodian); `value` narrows
 * it where the figure is itself a breakdown — an asset class name, or a
 * custodian key built the same way the summary's own rows are.
 */
export function getDashboardDrilldown(params: { metric: string; value?: string }) {
  return api.get<DashboardDrilldown>(withQuery(BACKEND_ROUTES.dashboard.drilldown, params));
}

/** Profit Trend over the dashboard's own date filter — every other
 *  dashboard figure stays as of now; this is the one that reads a window. */
export function getProfitTrendRange(params: { from?: string; to?: string }) {
  return api.get<ProfitTrend>(withQuery(BACKEND_ROUTES.dashboard.profitTrend, params));
}
