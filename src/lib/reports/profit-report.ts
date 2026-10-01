import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { PortfolioProfitReport, ProfitPeriodName } from "@/lib/types";

/** The periods the report offers, in the order the filter shows them. */
export const PROFIT_PERIODS: Array<{ value: ProfitPeriodName; label: string }> = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "semi-annual", label: "Semi-annual" },
  { value: "annual", label: "Annual" },
];

/** Reads the period out of the URL, falling back to monthly. */
export function resolveProfitPeriod(value: string | undefined): ProfitPeriodName {
  const match = PROFIT_PERIODS.find((period) => period.value === value);
  return match ? match.value : "monthly";
}

/**
 * The profit a client's holdings generated, or the whole book's when no
 * client is given, rolled up to the given period.
 */
export function getProfitReport(clientId: string | undefined, period: ProfitPeriodName) {
  return getFromBackend<PortfolioProfitReport>(
    BACKEND_ROUTES.reports.portfoliosProfit(clientId, period),
  );
}
