import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { SPECIAL_FUND, type DemoSpecialFund } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Special Fund | Salaam Fund Management" };

const columns: Column<DemoSpecialFund>[] = [
  { header: "Investment ID", cell: (row) => row.id },
  { header: "Portfolio", cell: (row) => row.portfolio },
  { header: "Underlying", cell: (row) => row.underlying },
  { header: "Cost", cell: (row) => row.cost, align: "right" },
  { header: "Current Value", cell: (row) => row.currentValue, align: "right" },
  { header: "Profit", cell: (row) => row.profit, align: "right" },
  { header: "Exit", cell: (row) => row.exit },
  { header: "Shariah Review", cell: (row) => <StatusPill status={row.shariahReview} /> },
];

export default function SpecialFundPage() {
  return (
    <>
      <PageHeader
        title="Special Fund"
        description="Dedicated register for investments, underlying assets, expected profit, distributions and exit."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/special-fund" />
            <OrderCaptureModal
              label="＋ New Special Fund Investment"
              title="Special Fund Subscription"
              assetClass="Special Fund"
              side="BUY"
              lockAssetClass
              counterpartyLabel="Underlying asset / strategy"
            />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Invested" value="KSh 256.8M" />
        <KpiCard label="Current Value" value="KSh 281.3M" />
        <KpiCard label="Return" value="13.4%" tone="positive" />
      </Grid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={SPECIAL_FUND} rowKey={(row) => row.id} />
      </Card>
    </>
  );
}
