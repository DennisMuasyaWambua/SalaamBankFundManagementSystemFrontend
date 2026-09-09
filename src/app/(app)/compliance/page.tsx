import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { ReportLink } from "@/components/ui/gated";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { COMPLIANCE_CONTROLS, type DemoControl } from "@/lib/demo/control";

export const metadata: Metadata = { title: "CMA / RBA Compliance | Salaam Fund Management" };

const columns: Column<DemoControl>[] = [
  { header: "Control", cell: (row) => row.control },
  { header: "Regulator", cell: (row) => row.regulator },
  { header: "Frequency", cell: (row) => row.frequency },
  { header: "Last Run", cell: (row) => row.lastRun },
  { header: "Result", cell: (row) => <StatusPill status={row.result} /> },
  { header: "Action", cell: (row) => row.action },
];

export default function CompliancePage() {
  return (
    <>
      <PageHeader
        title="CMA / RBA Compliance"
        description="Regulatory controls, investment restrictions, client asset segregation and reporting."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/compliance/controls" />
            <ReportLink kind="kyc-compliance" label="Generate Compliance Report" />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="CMA Controls" value="98.8%" tone="positive" />
        <KpiCard label="RBA Controls" value="100%" tone="positive" />
        <KpiCard label="Open Exceptions" value="3" tone="negative" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={COMPLIANCE_CONTROLS} rowKey={(row) => row.control} />
      </Card>
    </>
  );
}
