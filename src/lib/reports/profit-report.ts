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
 * Who a report is being read for. The internal one is the detailed
 * statement the desk works from — every tax and expense on its own line.
 * The client one is the short version that goes out: what the client made,
 * and nothing about the firm's own costs.
 */
export type ReportAudience = "internal" | "client";

export const REPORT_AUDIENCES: Array<{ value: ReportAudience; label: string; hint: string }> = [
  { value: "internal", label: "Internal", hint: "Detailed — every tax, fee and share" },
  { value: "client", label: "Client", hint: "Brief — what the client earned" },
];

/** Reads the audience out of the URL, falling back to the internal view. */
export function resolveReportAudience(value: string | undefined): ReportAudience {
  return value === "client" ? "client" : "internal";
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
