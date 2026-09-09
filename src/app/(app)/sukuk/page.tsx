import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/toolbar";
import { SUKUK, type DemoSukuk } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Sukuk | Salaam Fund Management" };

const columns: Column<DemoSukuk>[] = [
  { header: "ISIN", cell: (row) => row.isin },
  { header: "Issuer", cell: (row) => row.issuer },
  { header: "Currency", cell: (row) => row.currency },
  { header: "Face", cell: (row) => row.face, align: "right" },
  { header: "Clean Px", cell: (row) => row.cleanPrice, align: "right" },
  { header: "Accrued", cell: (row) => row.accrued, align: "right" },
  { header: "Dirty Value", cell: (row) => row.dirtyValue, align: "right" },
  { header: "Yield", cell: (row) => row.yield, align: "right" },
  { header: "Maturity", cell: (row) => row.maturity },
  { header: "Shariah", cell: (row) => <StatusPill status={row.shariah} /> },
];

export default function SukukPage() {
  return (
    <>
      <PageHeader
        title="Sukuk Management"
        description="Security master, trade capture, clean/dirty pricing, accrued profit, yield, custody and corporate actions."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/sukuk" />
            <OrderCaptureModal label="＋ Buy / Sell Sukuk" title="Sukuk Trade Capture" assetClass="Sukuk" lockAssetClass counterpartyLabel="ISIN / issuer" />
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Sukuk NAV" value="KSh 642M" />
        <KpiCard label="Average Yield" value="11.8%" />
        <KpiCard label="Accrued Profit" value="KSh 18.2M" />
      </Grid>

      <Card className="mt-3.5">
        <Toolbar>
          <SearchInput placeholder="Search ISIN / issuer" />
          <FilterSelect label="Currency" options={["All Currencies", "USD", "KES"]} />
          <FilterSelect label="Custodian" options={["All Custodians", "Custodian 1", "Custodian 2"]} />
        </Toolbar>
        <DataTable columns={columns} rows={SUKUK} rowKey={(row) => row.isin} />
      </Card>
    </>
  );
}
