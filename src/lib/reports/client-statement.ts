import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { PortfolioAllocationVersion, PortfolioSummary } from "@/lib/types";

export interface ClassLine {
  label: string;
  amount: number;
  pct: number; // share of this portfolio, 0-100
}

export interface PortfolioBreakdown {
  portfolio: PortfolioSummary;
  lines: ClassLine[];
  total: number;
  isPartial: boolean;
}

export interface ClientStatementData {
  clientId: string;
  clientName: string;
  details: Array<{ label: string; value: string }>;
  portfolios: PortfolioBreakdown[];
  slices: Array<{ label: string; value: number }>;
  total: number;
  placed: number;
  /** Identical duplicate portfolio records collapsed into one. */
  duplicatesHidden: number;
}

function pick(source: Record<string, unknown> | null, keys: string[]): string {
  if (!source) return "";
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

const pretty = (s: string) =>
  s
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Everything the client-scoped Portfolio Statement prints: the client's own
 * details, each of their portfolios broken down by asset class, and the
 * combined mix across all of them.
 *
 * Portfolios that are exact copies of one another (same name, mandate, status
 * and amount placed) are collapsed into a single entry, so accidental
 * duplicate records don't inflate the client's totals.
 */
export async function getClientStatementData(clientId: string): Promise<ClientStatementData> {
  const { data } = await getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list);
  const all = (data ?? []).filter((p) => p.client_id === clientId);

  const seen = new Set<string>();
  const portfolios = all.filter((p) => {
    const key = [p.name, p.mandate_type, String(p.status ?? ""), p.placement_amount ?? 0].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const duplicatesHidden = all.length - portfolios.length;

  // Client profile. Every field is optional, so a missing one is simply left off.
  let record: Record<string, unknown> | null = null;
  try {
    const { data: raw } = await getFromBackend<Record<string, unknown>>(`/api/clients/${clientId}`);
    const inner = raw && typeof raw.client === "object" ? (raw.client as Record<string, unknown>) : raw;
    record = inner ?? null;
  } catch {
    record = null;
  }

  const breakdowns: PortfolioBreakdown[] = await Promise.all(
    portfolios.map(async (portfolio) => {
      let version: PortfolioAllocationVersion | null = null;
      try {
        const { data: versions } = await getFromBackend<PortfolioAllocationVersion[]>(
          `/api/portfolios/${portfolio.id}/allocations`,
        );
        version = (versions ?? []).find((v) => v.status === "ACTIVE") ?? null;
      } catch {
        version = null;
      }

      const byClass = new Map<string, number>();
      for (const line of version?.lines ?? []) {
        const label = line.asset_class?.name ?? "Unclassified";
        byClass.set(label, (byClass.get(label) ?? 0) + line.amount);
      }
      if (version && version.is_partial && version.total_pct < 100) {
        const remainder = (portfolio.placement_amount ?? 0) * ((100 - version.total_pct) / 100);
        byClass.set("Uninvested cash", (byClass.get("Uninvested cash") ?? 0) + remainder);
      }

      const total = Array.from(byClass.values()).reduce((sum, v) => sum + v, 0);
      const lines: ClassLine[] = Array.from(byClass, ([label, amount]) => ({
        label,
        amount,
        pct: total > 0 ? (amount / total) * 100 : 0,
      }));

      return { portfolio, lines, total, isPartial: Boolean(version?.is_partial) };
    }),
  );

  const combined = new Map<string, number>();
  for (const b of breakdowns) {
    for (const line of b.lines) {
      combined.set(line.label, (combined.get(line.label) ?? 0) + line.amount);
    }
  }
  const slices = Array.from(combined, ([label, value]) => ({ label, value }));

  const candidates: Array<[string, string]> = [
    ["Client type", pretty(pick(record, ["client_type", "type"]))],
    ["Onboarding status", pretty(pick(record, ["onboarding_status", "status"]))],
    ["Risk tolerance", pretty(pick(record, ["risk_tolerance"]))],
    ["KYC status", pretty(pick(record, ["kyc_status"]))],
    ["Email", pick(record, ["email"])],
    ["Phone", pick(record, ["phone", "phone_number"])],
    ["Country", pick(record, ["country"])],
  ];
  const details = [
    { label: "Client ID", value: clientId },
    ...candidates.filter(([, value]) => value).map(([label, value]) => ({ label, value })),
  ];

  const clientName =
    all[0]?.client_name ||
    pick(record, ["name", "full_name", "legal_name", "company_name", "client_name"]) ||
    "Client";

  return {
    clientId,
    clientName,
    details,
    portfolios: breakdowns,
    slices,
    total: breakdowns.reduce((sum, b) => sum + b.total, 0),
    placed: portfolios.reduce((sum, p) => sum + (p.placement_amount ?? 0), 0),
    duplicatesHidden,
  };
}