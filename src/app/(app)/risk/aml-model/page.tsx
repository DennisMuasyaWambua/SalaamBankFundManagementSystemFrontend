import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AmlRiskGrid } from "@/lib/types";
import { AmlRiskModel } from "./aml-risk-model";

export const metadata: Metadata = { title: "AML Risk Model | Salaam Fund Management" };

/**
 * The weighted grid every customer AML/CFT/CPF assessment scores against.
 *
 * It is the firm's calibration of its own model, so it is data rather than
 * constants — the risk desk retunes a weight without a release. Reading it
 * rides on aml_risk:read, since an assessor has to see what a factor counts
 * for; changing it is held apart under aml_risk:configure, which only
 * administrators and the risk/compliance desk hold.
 */
export default async function AmlRiskModelPage() {
  const grid = await getFromBackend<AmlRiskGrid>(`${BACKEND_ROUTES.amlRisk.factors}?include_inactive=true`);

  if (!grid.data) {
    return (
      <>
        <PageHeader
          title="AML Risk Model"
          description="The weighted grid customer risk assessments score against."
        />
        <ApiErrorPanel error={grid.error} forbidden={grid.forbidden} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="AML Risk Model"
        description="What every customer assessment is scored against. A dimension is the weighted mean of its factors, so a weight decides how far that factor moves the dimension — and the four dimensions added decide the due diligence a customer is taken on under. Retuning a weight changes what future assessments score; it never restates one already made."
        actions={<DataSourceNote live endpoint="GET /api/aml-risk/factors" />}
      />
      <AmlRiskModel grid={grid.data} />
    </>
  );
}
