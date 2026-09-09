import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { TabBar } from "@/components/ui/tabs";
import { PROPERTIES, type DemoProperty } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Property | Salaam Fund Management" };

const columns: Column<DemoProperty>[] = [
  { header: "Property", cell: (row) => row.property },
  { header: "Location", cell: (row) => row.location },
  { header: "Acquisition", cell: (row) => row.acquisition, align: "right" },
  { header: "Current Value", cell: (row) => row.currentValue, align: "right" },
  { header: "Occupancy", cell: (row) => row.occupancy, align: "right" },
  { header: "Rent YTD", cell: (row) => row.rentYtd, align: "right" },
  { header: "Next Valuation", cell: (row) => row.nextValuation },
];

export default function PropertyPage() {
  return (
    <>
      <PageHeader
        title="Investment Property"
        description="Manage acquisition, tenants, leases, rent, expenses, valuation and property returns."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/property" />
            <OrderCaptureModal
              label="＋ Add Property"
              title="Property Acquisition"
              assetClass="Property"
              side="BUY"
              lockAssetClass
              counterpartyLabel="Property name / location"
            />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Property NAV" value="KSh 398.4M" />
        <KpiCard label="Occupancy" value="94.2%" />
        <KpiCard label="Net Rental Income YTD" value="KSh 28.6M" />
      </Grid>

      <Card className="mt-3.5">
        <TabBar tabs={["Properties", "Tenants & Leases", "Rent Collection", "Expenses", "Valuations"]} />
        <DataTable columns={columns} rows={PROPERTIES} rowKey={(row) => row.property} />
      </Card>
    </>
  );
}
