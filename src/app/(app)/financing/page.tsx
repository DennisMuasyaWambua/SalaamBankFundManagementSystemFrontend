import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { TabBar } from "@/components/ui/tabs";
import { FINANCING, type DemoFacility } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Private Financing | Salaam Fund Management" };

const columns: Column<DemoFacility>[] = [
  { header: "Facility", cell: (row) => row.facility },
  { header: "Client", cell: (row) => row.client },
  { header: "Structure", cell: (row) => row.structure },
  { header: "Original", cell: (row) => row.original, align: "right" },
  { header: "Outstanding", cell: (row) => row.outstanding, align: "right" },
  { header: "Profit", cell: (row) => row.profit, align: "right" },
  { header: "Next Due", cell: (row) => row.nextDue },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function FinancingPage() {
  return (
    <>
      <PageHeader
        title="Private Financing"
        description="End-to-end financing workflow: application, due diligence, Shariah structure, approval, disbursement and repayment."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/financing" />
            <OrderCaptureModal
              label="＋ New Financing"
              title="Private Financing Facility"
              assetClass="Private Financing"
              side="BUY"
              lockAssetClass
              counterpartyLabel="Facility reference / borrower"
            />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Gross Financing" value="KSh 238.1M" />
        <KpiCard label="Outstanding" value="KSh 213.9M" />
        <KpiCard label="Overdue" value="KSh 4.2M" tone="negative" />
      </Grid>

      <Card className="mt-3.5">
        <TabBar
          tabs={["Facilities", "Repayment Schedule", "Security", "Documents", "Collections"]}
        />
        <DataTable columns={columns} rows={FINANCING} rowKey={(row) => row.facility} />
      </Card>
    </>
  );
}
