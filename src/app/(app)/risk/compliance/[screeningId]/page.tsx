import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ScreeningView } from "@/lib/types";
import { ScreeningDetail } from "./screening-detail";

export const metadata: Metadata = { title: "Screening | Salaam Fund Management" };

export default async function ScreeningPage({
  params,
}: {
  params: Promise<{ screeningId: string }>;
}) {
  const { screeningId } = await params;
  const screening = await getFromBackend<ScreeningView>(BACKEND_ROUTES.screenings.detail(screeningId));

  if (!screening.data) {
    return (
      <>
        <PageHeader title="Screening" description="The compliance screening record." />
        <ApiErrorPanel error={screening.error} forbidden={screening.forbidden} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={screening.data.client_name}
        description="Run the case in the screening portal, then record what it returned here. The portal report is the evidence of record, so the screening cannot be completed without it."
        actions={<DataSourceNote live endpoint={`GET /api/screenings/${screeningId}`} />}
      />
      <ScreeningDetail screening={screening.data} />
    </>
  );
}
