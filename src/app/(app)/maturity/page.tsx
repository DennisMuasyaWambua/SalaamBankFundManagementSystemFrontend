import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { MATURITIES, type DemoMaturity } from "@/lib/demo/operations";

export const metadata: Metadata = { title: "Maturity & Liquidity | Salaam Fund Management" };

const columns: Column<DemoMaturity>[] = [
  { header: "Investment", cell: (row) => row.investment },
  { header: "Type", cell: (row) => row.type },
  { header: "Portfolio", cell: (row) => row.portfolio },
  { header: "Amount", cell: (row) => row.amount, align: "right" },
  { header: "Maturity", cell: (row) => row.maturity },
  { header: "Expected Proceeds", cell: (row) => row.expectedProceeds, align: "right" },
  {
    header: "Decision",
    cell: () => (
      <button type="button" className="btn-secondary" disabled>
        Rollover / Redeem
      </button>
    ),
  },
];

export default function MaturityPage() {
  return (
    <>
      <PageHeader
        title="Maturity & Liquidity"
        description="Forward-looking view of redemptions, rollovers and cash requirements."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/maturities" />
            <button type="button" className="btn-secondary" disabled>
              Export Maturity Ladder
            </button>
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="0–30 Days" value="KSh 420M" />
        <KpiCard label="31–90 Days" value="KSh 680M" />
        <KpiCard label="90+ Days" value="KSh 1.82B" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={MATURITIES} rowKey={(row) => row.investment} />
      </Card>
    </>
  );
}
