import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { PortfolioAllocationVersion, PortfolioSummary } from "@/lib/types";
import { ASSET_MIX_PALETTE } from "@/components/reports/asset-mix-charts";

export interface AssetMixSlice {
  label: string;
  value: number; // KES
  color: string;
}

export interface ClientPortfolioGroup {
  clientId: string;
  clientName: string;
  portfolios: PortfolioSummary[];
  slices: AssetMixSlice[];
  total: number;
}

/**
 * Builds the Portfolio Statement's data: every portfolio, plus each client's
 * portfolios grouped with their combined asset-class mix, read from each
 * portfolio's active allocation version.
 *
 * When `clientId` is given, both the flat `portfolios` list and `clientGroups`
 * are filtered down to just that client — this is the "By client" scope from
 * ReportScopePicker. Omit it (or pass undefined) for the "General" report,
 * which is unfiltered, exactly as before.
 *
 * ASSUMPTION — flagged for review: BACKEND_ROUTES doesn't (yet) have an
 * entry for GET /api/portfolios/{id}/allocations, so this calls
 * getFromBackend with the path built directly. If getFromBackend only
 * accepts entries from BACKEND_ROUTES, add
 *   allocations: (id: string) => `/api/portfolios/${id}/allocations`
 * to the portfolios group in endpoints.ts and swap the line below to use it.
 */
export async function getPortfolioReportData(clientId?: string) {
  const { data } = await getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list);
  const all = data ?? [];
  const portfolios = clientId ? all.filter((p) => p.client_id === clientId) : all;

  // One request per portfolio. Fine for the sizes this system runs today;
  // if the register grows large, this should become a single backend
  // endpoint that returns every portfolio's current allocation in one call.
  const allocations = await Promise.all(
    portfolios.map(async (portfolio) => {
      try {
        const { data: versions } = await getFromBackend<PortfolioAllocationVersion[]>(
          `/api/portfolios/${portfolio.id}/allocations`,
        );
        const active = (versions ?? []).find((version) => version.status === "ACTIVE") ?? null;
        return { portfolioId: portfolio.id, version: active };
      } catch {
        // No allocation yet, or the caller can't read it — the client's
        // section just shows "No allocation recorded" for this portfolio.
        return { portfolioId: portfolio.id, version: null as PortfolioAllocationVersion | null };
      }
    }),
  );
  const byPortfolio = new Map(allocations.map((a) => [a.portfolioId, a.version]));

  const groups = new Map<string, ClientPortfolioGroup>();
  for (const portfolio of portfolios) {
    const key = portfolio.client_id;
    if (!groups.has(key)) {
      groups.set(key, {
        clientId: key,
        clientName: portfolio.client_name || "Unnamed client",
        portfolios: [],
        slices: [],
        total: 0,
      });
    }
    const group = groups.get(key)!;
    group.portfolios.push(portfolio);

    const version = byPortfolio.get(portfolio.id);
    if (!version) continue;

    const amountByClass = new Map<string, number>();
    for (const line of version.lines ?? []) {
      const label = line.asset_class?.name ?? "Unclassified";
      amountByClass.set(label, (amountByClass.get(label) ?? 0) + line.amount);
    }
    // A partial allocation's remainder sits in cash, uninvested — show it
    // as its own slice so the pie still reads as 100% of the placement.
    if (version.is_partial && version.total_pct < 100) {
      const remainder = (portfolio.placement_amount ?? 0) * ((100 - version.total_pct) / 100);
      amountByClass.set("Uninvested cash", (amountByClass.get("Uninvested cash") ?? 0) + remainder);
    }

    for (const [label, amount] of amountByClass) {
      const existing = group.slices.find((slice) => slice.label === label);
      if (existing) {
        existing.value += amount;
      } else {
        group.slices.push({
          label,
          value: amount,
          color: ASSET_MIX_PALETTE[group.slices.length % ASSET_MIX_PALETTE.length],
        });
      }
    }
  }

  for (const group of groups.values()) {
    group.total = group.slices.reduce((sum, slice) => sum + slice.value, 0);
  }

  return { portfolios, clientGroups: Array.from(groups.values()) };
}