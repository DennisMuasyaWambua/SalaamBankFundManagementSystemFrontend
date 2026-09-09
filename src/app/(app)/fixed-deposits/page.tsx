import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { FIXED_DEPOSITS, type DemoFixedDeposit } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Fixed Deposits | Salaam Fund Management" };

const columns: Column<DemoFixedDeposit>[] = [
  { header: "Placement", cell: (row) => row.placement },
  { header: "Bank", cell: (row) => row.bank },
  { header: "Custodian", cell: (row) => row.custodian },
  { header: "Principal", cell: (row) => row.principal, align: "right" },
  { header: "Rate", cell: (row) => row.rate, align: "right" },
  { header: "Start", cell: (row) => row.start },
  { header: "Maturity", cell: (row) => row.maturity },
  { header: "Accrued", cell: (row) => row.accrued, align: "right" },
  {
    header: "Action",
    cell: () => (
      <button type="button" className="btn-secondary" disabled>
        Rollover
      </button>
    ),
  },
];

export default function FixedDepositsPage() {
  return (
    <>
      <PageHeader
        title="Fixed Deposits & Placements"
        description="Compare counterparties, place funds, track confirmations, profit accruals, maturity and rollover."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/placements" />
            <OrderCaptureModal
              label="＋ New Placement"
              title="Fixed Deposit Placement"
              assetClass="Fixed Deposit"
              side="PLACE"
              lockAssetClass
              counterpartyLabel="Placement reference"
            />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Total Placements" value="KSh 342.6M" />
        <KpiCard label="Weighted Yield" value="9.8%" />
        <KpiCard label="Maturing 30 Days" value="KSh 75M" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={FIXED_DEPOSITS} rowKey={(row) => row.placement} />
      </Card>
    </>
  );
}
