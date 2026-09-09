import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PORTFOLIOS, type DemoPortfolio } from "@/lib/demo/setup";

export const metadata: Metadata = { title: "Portfolios | Salaam Fund Management" };

const columns: Column<DemoPortfolio>[] = [
  { header: "Portfolio", cell: (row) => row.name },
  { header: "Client", cell: (row) => row.client },
  { header: "Mandate", cell: (row) => row.mandate },
  { header: "AUM", cell: (row) => row.aum, align: "right" },
  { header: "Custodian", cell: (row) => row.custodian },
  { header: "Valuation", cell: (row) => row.valuation },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function PortfoliosPage() {
  return (
    <>
      <PageHeader
        title="Funds / Portfolios"
        description="Each client mandate is linked to a portfolio, IPS, custodian and investment limits."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/portfolios" />
            <button type="button" className="btn-primary" disabled>
              ＋ Create Portfolio
            </button>
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Active Portfolios" value="14" />
        <KpiCard label="Total AUM" value="KSh 2.14B" />
        <KpiCard label="IPS Compliance" value="100%" tone="positive" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={PORTFOLIOS} rowKey={(row) => row.name} />
      </Card>
    </>
  );
}
