import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ScreeningQueueRow } from "@/lib/types";
import { ComplianceQueue } from "./compliance-queue";

export const metadata: Metadata = { title: "Compliance Risk | Salaam Fund Management" };

/**
 * The Risk & Compliance Officer's queue: every client and where their
 * sanctions, PEP and adverse-media screening stands. The case itself is run
 * in the provider portal; this is the firm's record of it.
 */
export default async function ComplianceRiskPage() {
  const queue = await getFromBackend<ScreeningQueueRow[]>(BACKEND_ROUTES.risk.complianceQueue);

  if (queue.forbidden) {
    return (
      <>
        <PageHeader
          title="Compliance Risk"
          description="Sanctions, PEP and adverse-media screening for every client."
        />
        <ApiErrorPanel error={queue.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Compliance Risk"
        description="Screening is run in the provider portal and recorded here. A client cannot hold a portfolio without a current, cleared screening — and a confirmed match can never be cleared."
        actions={<DataSourceNote live endpoint="GET /api/risk/compliance-queue" />}
      />
      <ApiErrorPanel error={queue.error} />
      <ComplianceQueue rows={queue.data ?? []} />
    </>
  );
}
