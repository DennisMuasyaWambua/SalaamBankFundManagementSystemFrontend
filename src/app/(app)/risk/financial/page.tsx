import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { FinancialQueueRow } from "@/lib/types";
import { FinancialQueue } from "./financial-queue";

export const metadata: Metadata = { title: "Financial Risk | Salaam Fund Management" };

/**
 * The financial risk queue. This assessment is the Accountant's work and the
 * Finance Manager's review — separate from the compliance screening in owner,
 * method and rating. The client's overall rating is the worse of the two.
 */
export default async function FinancialRiskPage() {
  const queue = await getFromBackend<FinancialQueueRow[]>(BACKEND_ROUTES.risk.financialQueue);

  if (queue.forbidden) {
    return (
      <>
        <PageHeader
          title="Financial Risk"
          description="Whether the client can fund the placement, and whether the books support it."
        />
        <ApiErrorPanel error={queue.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Financial Risk"
        description="Prepared by the Accountant from the client's financial evidence and reviewed by the Finance Manager. The capacity ratios are judged against the limits in the risk appetite register, so moving a limit there moves this."
        actions={<DataSourceNote live endpoint="GET /api/risk/financial-queue" />}
      />
      <ApiErrorPanel error={queue.error} />
      <FinancialQueue rows={queue.data ?? []} />
    </>
  );
}
