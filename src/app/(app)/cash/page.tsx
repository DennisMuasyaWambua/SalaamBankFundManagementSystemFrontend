import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { INCOME, type DemoIncome } from "@/lib/demo/operations";

export const metadata: Metadata = { title: "Income & Cash | Salaam Fund Management" };

const columns: Column<DemoIncome>[] = [
  { header: "Income Source", cell: (row) => row.source },
  { header: "Expected", cell: (row) => row.expected, align: "right" },
  { header: "Accrued", cell: (row) => row.accrued, align: "right" },
  { header: "Received", cell: (row) => row.received, align: "right" },
  { header: "Outstanding", cell: (row) => row.outstanding, align: "right" },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function CashPage() {
  return (
    <>
      <PageHeader
        title="Income & Cash Flow"
        description="Track expected, accrued and received income across all asset classes."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/income" />
            <button type="button" className="btn-secondary" disabled>
              Export Cash Report
            </button>
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Cash Available" value="KSh 278.2M" />
        <KpiCard label="Income YTD" value="KSh 276.4M" />
        <KpiCard label="Expected 30 Days" value="KSh 42.8M" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={INCOME} rowKey={(row) => row.source} />
      </Card>
    </>
  );
}
