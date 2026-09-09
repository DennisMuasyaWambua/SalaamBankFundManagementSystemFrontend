import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { AUDIT_TRAIL, type DemoAuditEntry } from "@/lib/demo/control";

export const metadata: Metadata = { title: "Audit Trail | Salaam Fund Management" };

const columns: Column<DemoAuditEntry>[] = [
  { header: "Time", cell: (row) => row.time },
  { header: "User", cell: (row) => row.user },
  { header: "Module", cell: (row) => row.module },
  { header: "Action", cell: (row) => row.action },
  { header: "Reference", cell: (row) => row.reference },
  { header: "IP / Session", cell: (row) => row.session },
];

export default function AuditPage() {
  return (
    <>
      <PageHeader
        title="Audit Trail"
        description="Immutable history of every user action, approval, amendment and reversal."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/audit" />
            <button type="button" className="btn-secondary" disabled>
              Export Audit Log
            </button>
          </>
        }
      />

      <Card>
        <DataTable
          columns={columns}
          rows={AUDIT_TRAIL}
          rowKey={(row, index) => `${row.reference}-${index}`}
        />
      </Card>
    </>
  );
}
