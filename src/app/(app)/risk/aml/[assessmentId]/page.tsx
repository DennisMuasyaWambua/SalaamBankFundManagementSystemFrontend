import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AmlAssessmentView } from "@/lib/types";
import { AmlAssessment } from "./aml-assessment";

export const metadata: Metadata = { title: "AML Risk Assessment | Salaam Fund Management" };

export default async function AmlAssessmentPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;
  const assessment = await getFromBackend<AmlAssessmentView>(
    BACKEND_ROUTES.amlRisk.detail(assessmentId),
  );

  if (!assessment.data) {
    return (
      <>
        <PageHeader
          title="AML/CFT/CPF risk assessment"
          description="The customer risk assessment run at onboarding."
        />
        <ApiErrorPanel error={assessment.error} forbidden={assessment.forbidden} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={assessment.data.client_name || assessment.data.entity_name}
        description="Customer AML/CFT/CPF risk assessment. Every factor is rated low, medium or high; each dimension is the weighted mean of its factors, and the four together decide the due diligence this customer is taken on under."
        actions={<DataSourceNote live endpoint={`GET /api/aml-risk/assessments/${assessmentId}`} />}
      />
      <AmlAssessment assessment={assessment.data} />
    </>
  );
}
