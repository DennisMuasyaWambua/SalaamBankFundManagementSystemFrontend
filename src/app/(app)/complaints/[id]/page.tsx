import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Complaint } from "@/lib/types";
import { ComplaintFile } from "./complaint-file";

export const metadata: Metadata = { title: "Complaint | Salaam Fund Management" };

export default async function ComplaintDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const complaint = await getFromBackend<Complaint>(BACKEND_ROUTES.complaints.detail(id));

  if (complaint.forbidden) {
    return (
      <>
        <PageHeader title="Complaint" description="Complaints register, reg 16." />
        <ApiErrorPanel error={complaint.error} forbidden />
      </>
    );
  }
  if (!complaint.data) {
    return (
      <>
        <PageHeader title="Complaint" description="Complaints register, reg 16." />
        <ApiErrorPanel error={complaint.error ?? "Complaint not found"} />
      </>
    );
  }

  const file = complaint.data;
  return (
    <>
      <PageHeader
        title={`${file.reference} — ${file.complainant_name}`}
        description={file.summary}
        actions={<DataSourceNote live endpoint={`GET /api/complaints/${id}`} />}
      />
      <ComplaintFile complaint={file} />
    </>
  );
}
