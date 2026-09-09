import type { Metadata } from "next";
import { NewInvestmentModal } from "@/components/investments/new-investment-modal";
import { Card } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { TabBar } from "@/components/ui/tabs";
import { ORDERS, type DemoOrder } from "@/lib/demo/operations";

export const metadata: Metadata = { title: "Orders & Execution | Salaam Fund Management" };

const columns: Column<DemoOrder>[] = [
  { header: "Order ID", cell: (row) => row.id },
  { header: "Portfolio", cell: (row) => row.portfolio },
  { header: "Instrument", cell: (row) => row.instrument },
  { header: "Side", cell: (row) => row.side },
  { header: "Amount", cell: (row) => row.amount, align: "right" },
  { header: "Price/Rate", cell: (row) => row.priceRate, align: "right" },
  { header: "Stage", cell: (row) => row.stage },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function OrdersPage() {
  return (
    <>
      <PageHeader
        title="Orders & Execution"
        description="Controlled trade and placement execution with maker-checker approval."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/orders (models.Order)" />
            <NewInvestmentModal label="＋ Create Order" />
          </>
        }
      />

      <Card>
        <TabBar tabs={["Open Orders", "Executed", "Cancelled"]} />
        <DataTable columns={columns} rows={ORDERS} rowKey={(row) => row.id} />
      </Card>
    </>
  );
}
