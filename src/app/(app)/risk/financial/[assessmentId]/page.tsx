import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { FinancialRiskView } from "@/lib/types";
import { FinancialAssessment } from "./financial-assessment";

export const metadata: Metadata = { title: "Financial Assessment | Salaam Fund Management" };

export default async function FinancialRiskDetailPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;
  const assessment = await getFromBackend<FinancialRiskView>(
    BACKEND_ROUTES.financialRisk.detail(assessmentId),
  );

  if (!assessment.data) {
    return (
      <>
        <PageHeader title="Financial assessment" description="The books-of-accounts assessment." />
        <ApiErrorPanel error={assessment.error} forbidden={assessment.forbidden} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={assessment.data.client_name}
        description="The figures come from the client's audited accounts; the ratios and two of the checks are worked out from them. The rest of the checklist is answered by hand, and the Finance Manager reviews the whole file."
        actions={<DataSourceNote live endpoint={`GET /api/financial-risk/${assessmentId}`} />}
      />
      <FinancialAssessment assessment={assessment.data} />
    </>
  );
}
