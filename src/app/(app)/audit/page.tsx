import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AuditLogEntry } from "@/lib/types";

export const metadata: Metadata = { title: "Audit Trail | Salaam Fund Management" };

const columns: Column<AuditLogEntry>[] = [
  { header: "Time", cell: (row) => new Date(row.created_at).toLocaleString("en-KE") },
  { header: "User", cell: (row) => row.user_name || "System" },
  { header: "Module", cell: (row) => row.module },
  { header: "Action", cell: (row) => row.action },
  { header: "Reference", cell: (row) => row.reference || "—" },
  { header: "Detail", cell: (row) => row.detail || "—" },
  { header: "Source", cell: (row) => row.source },
];

export default async function AuditPage() {
  const { data, error, forbidden } = await getFromBackend<AuditLogEntry[]>(
    BACKEND_ROUTES.audit.list,
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Audit Trail" description="History of every recorded action." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Audit Trail"
        description="Append-only history of every action recorded against the ledger and the client register."
        actions={<DataSourceNote live endpoint="GET /api/audit" />}
      />

      <Card>
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={data ?? []}
          rowKey={(row) => row.id}
          empty="Nothing recorded yet. Entries are written as actions are taken."
        />
      </Card>
    </>
  );
}
