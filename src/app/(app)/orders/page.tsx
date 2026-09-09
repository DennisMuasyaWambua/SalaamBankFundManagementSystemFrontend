import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, shortId } from "@/lib/format";
import type { OrderSummary } from "@/lib/types";
import { OrderActions } from "./order-actions";

export const metadata: Metadata = { title: "Orders & Execution | Salaam Fund Management" };

const columns: Column<OrderSummary>[] = [
  { header: "Order", cell: (row) => shortId(row.id) },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Instrument", cell: (row) => row.instrument_id },
  { header: "Side", cell: (row) => row.side },
  { header: "Amount", cell: (row) => formatKsh(row.amount), align: "right" },
  { header: "Price/Rate", cell: (row) => row.price_rate || "—", align: "right" },
  { header: "Maker", cell: (row) => row.maker_name || "—" },
  { header: "Stage", cell: (row) => <StageCell order={row} /> },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  { header: "Action", cell: (row) => <OrderActions order={row} /> },
];

function StageCell({ order }: { order: OrderSummary }) {
  const stage = order.approval?.stage;
  if (!stage) return <span className="muted">—</span>;
  if (stage === "APPROVED") return <Pill tone="green">Approved</Pill>;
  if (stage === "REJECTED") return <Pill tone="red">Rejected</Pill>;
  return <Pill tone="amber">{stage === "CHECKER" ? "Awaiting checker" : "Awaiting approver"}</Pill>;
}

export default async function OrdersPage() {
  const { data, error, forbidden } = await getFromBackend<OrderSummary[]>(
    BACKEND_ROUTES.orders.list,
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Orders & Execution" description="Execution blotter." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Orders & Execution"
        description="Controlled trade and placement execution with maker-checker approval."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/orders" />
            <OrderCaptureModal label="＋ Create Order" />
          </>
        }
      />

      <Card>
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={data ?? []}
          rowKey={(row) => row.id}
          empty="No orders raised yet."
        />
      </Card>
    </>
  );
}
