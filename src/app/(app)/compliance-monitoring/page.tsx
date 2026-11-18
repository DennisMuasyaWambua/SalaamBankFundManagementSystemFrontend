import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { MandateBreach, MandateRule, Portfolio } from "@/lib/types";
import { ComplianceMonitoringWorkspace } from "./compliance-monitoring-workspace";

export const metadata: Metadata = {
  title: "Compliance Monitoring | Salaam Fund Management",
};

/**
 * What each mandate may hold, measured against what it does hold.
 *
 * Distinct from the Board's own register under GOVERNANCE, which is the
 * firm-wide half: those are tolerances measured monthly against the firm, and
 * these are restrictions evaluated against one portfolio's positions on one
 * date. Where a rule here restates one of the Board's limits it reads the
 * figure from that register rather than carrying a copy, so the Board moves
 * it in one place.
 *
 * The distinction the screen is built around: an active breach is somebody
 * having placed a trade that broke a rule, and a passive one is the market
 * having moved the percentage — the holding did not change, its share of the
 * portfolio did. Both are breaches and only one is anybody's fault, which is
 * why a passive breach is reviewed rather than reversed.
 */
export default async function ComplianceMonitoringPage() {
  const [rules, breaches, portfolios] = await Promise.all([
    getFromBackend<MandateRule[]>(BACKEND_ROUTES.mandateRules.list),
    getFromBackend<MandateBreach[]>(BACKEND_ROUTES.mandateRules.breaches),
    getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list),
  ]);

  if (rules.forbidden) {
    return (
      <>
        <PageHeader
          title="Compliance Monitoring"
          description="What each mandate may hold."
        />
        <ApiErrorPanel error={rules.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Compliance Monitoring"
        description="Every restriction in force on a portfolio — its own, its fund's and the firm's, all at once, because a restriction is a restriction. The sweep runs after the day's trading and after the valuation, since a percentage of NAV needs the NAV, and the day cannot be closed while a breach it raised is still unreviewed."
        actions={<DataSourceNote live endpoint="POST /api/mandate-rules/sweep" />}
      />

      <ApiErrorPanel error={rules.error} />

      <ComplianceMonitoringWorkspace
        rules={rules.data ?? []}
        breaches={breaches.data ?? []}
        portfolios={portfolios.data ?? []}
      />
    </>
  );
}
