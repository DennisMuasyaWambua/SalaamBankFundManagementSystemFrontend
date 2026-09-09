import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { APPROVALS, type DemoApproval } from "@/lib/demo/control";

export const metadata: Metadata = { title: "Approvals | Salaam Fund Management" };

const columns: Column<DemoApproval>[] = [
  { header: "Request", cell: (row) => row.request },
  { header: "Amount", cell: (row) => row.amount, align: "right" },
  { header: "Maker", cell: (row) => row.maker },
  { header: "Checker", cell: (row) => row.checker },
  { header: "Approver", cell: (row) => row.approver },
  { header: "Current Stage", cell: (row) => row.stage },
  { header: "SLA", cell: (row) => row.sla },
  {
    header: "Action",
    cell: (row) => (
      <button type="button" className={row.urgent ? "btn-primary" : "btn-secondary"} disabled>
        Review
      </button>
    ),
  },
];

export default function ApprovalsPage() {
  return (
    <>
      <PageHeader
        title="Approval Centre"
        description="One queue for investment, financing, placement, rollover and exception approvals."
        actions={<DataSourceNote endpoint="GET /api/approvals (models.ApprovalRequest)" />}
      />

      <Card>
        <DataTable columns={columns} rows={APPROVALS} rowKey={(row) => row.request} />
      </Card>
    </>
  );
}
