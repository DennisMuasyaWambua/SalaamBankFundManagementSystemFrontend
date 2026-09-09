import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { SHARIAH_REGISTER, type DemoShariahReview } from "@/lib/demo/control";

export const metadata: Metadata = { title: "Shariah | Salaam Fund Management" };

const columns: Column<DemoShariahReview>[] = [
  { header: "Investment", cell: (row) => row.investment },
  { header: "Structure", cell: (row) => row.structure },
  { header: "Screening", cell: (row) => row.screening },
  { header: "Certificate", cell: (row) => row.certificate },
  { header: "Purification", cell: (row) => row.purification, align: "right" },
  { header: "Review Date", cell: (row) => row.reviewDate },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function ShariahPage() {
  return (
    <>
      <PageHeader
        title="Shariah Control Centre"
        description="Central register for screening, approvals, certificates, exceptions and purification."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/shariah (ApprovalRequest module SHARIAH_REVIEW)" />
            <button type="button" className="btn-primary" disabled>
              ＋ Submit Shariah Review
            </button>
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Compliant Investments" value="99.4%" tone="positive" />
        <KpiCard label="Reviews Pending" value="1" />
        <KpiCard label="Purification Due" value="KSh 1.42M" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={SHARIAH_REGISTER} rowKey={(row) => row.certificate} />
      </Card>
    </>
  );
}
