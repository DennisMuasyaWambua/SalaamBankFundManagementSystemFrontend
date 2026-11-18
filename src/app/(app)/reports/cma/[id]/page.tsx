import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatPeriodDate } from "@/lib/format";
import type { CMAReportView } from "@/lib/types";
import { CMAReportEditor } from "./cma-report-editor";

export const metadata: Metadata = { title: "CMA Report | Salaam Fund Management" };

export default async function CMAReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await getFromBackend<CMAReportView>(BACKEND_ROUTES.cma.detail(id));

  if (report.forbidden) {
    return (
      <>
        <PageHeader title="CMA Report" description="Risk-Based Capital Adequacy return." />
        <ApiErrorPanel error={report.error} forbidden />
      </>
    );
  }
  if (!report.data) {
    return (
      <>
        <PageHeader title="CMA Report" description="Risk-Based Capital Adequacy return." />
        <ApiErrorPanel error={report.error ?? "Report not found"} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`CMA Report — ${formatPeriodDate(report.data.period_end)}`}
        description="SIBK's own corporate Statement of Comprehensive Income, Statement of Financial Position, and the capital-adequacy disclosures filed with the Capital Markets Authority."
        actions={<DataSourceNote live endpoint={`GET /api/reports/cma/${id}`} />}
      />
      <CMAReportEditor report={report.data} />
    </>
  );
}
