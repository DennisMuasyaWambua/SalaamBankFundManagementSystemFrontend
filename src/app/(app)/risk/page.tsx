import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { RiskAppetiteVersion, RiskAppetiteView, RiskLimitStatus } from "@/lib/types";
import { RiskAppetiteRegister } from "./risk-appetite-register";

export const metadata: Metadata = { title: "Risk Appetite | Salaam Fund Management" };

/**
 * The Board risk appetite register. Every threshold the platform enforces —
 * the KYC gate, the screening validity window, the financial capacity ratios,
 * the concentration and liquidity limits — is a row here rather than a
 * constant in code, so the Board can move one without a release.
 */
export default async function RiskPage() {
  const [current, dashboard, versions, draft] = await Promise.all([
    getFromBackend<RiskAppetiteView>(BACKEND_ROUTES.riskAppetite.current),
    getFromBackend<RiskLimitStatus[]>(BACKEND_ROUTES.riskAppetite.dashboard),
    getFromBackend<RiskAppetiteVersion[]>(BACKEND_ROUTES.riskAppetite.versions),
    getFromBackend<RiskAppetiteView>(`${BACKEND_ROUTES.riskAppetite.current}?version=draft`),
  ]);

  if (current.forbidden) {
    return (
      <>
        <PageHeader
          title="Risk Appetite"
          description="The limits the Board sets and the platform enforces."
        />
        <ApiErrorPanel error={current.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Risk Appetite"
        description="The Risk Appetite Statement as data: every limit the platform reads, what it currently measures, and the versions behind it. Editing works on a draft — the published figures the gates read are never changed in place."
        actions={<DataSourceNote live endpoint="GET /api/risk-appetite" />}
      />
      <ApiErrorPanel error={current.error ?? dashboard.error} />
      <RiskAppetiteRegister
        published={current.data}
        measured={dashboard.data ?? []}
        versions={versions.data ?? []}
        openDraft={draft.data}
      />
    </>
  );
}
