import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, shortId } from "@/lib/format";
import type { OrderSummary } from "@/lib/types";
import { OrderActions } from "../orders/order-actions";

export const metadata: Metadata = { title: "Approvals | Salaam Fund Management" };

const OPEN_STAGES = ["CHECKER", "APPROVER"];

const columns: Column<OrderSummary>[] = [
  { header: "Request", cell: (row) => row.instrument_id },
  { header: "Module", cell: (row) => row.approval?.module ?? "ORDER" },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Amount", cell: (row) => formatKsh(row.amount), align: "right" },
  { header: "Maker", cell: (row) => row.maker_name || "—" },
  {
    header: "Checker",
    cell: (row) => (row.approval?.checker_id ? "Signed" : "Pending"),
  },
  { header: "Stage", cell: (row) => <StagePill stage={row.approval?.stage} /> },
  { header: "Decision", cell: (row) => <OrderActions order={row} /> },
];

function StagePill({ stage }: { stage?: string }) {
  if (!stage) return <span className="muted">—</span>;
  if (stage === "APPROVED") return <Pill tone="green">Approved</Pill>;
  if (stage === "REJECTED") return <Pill tone="red">Rejected</Pill>;
  return <Pill tone="amber">{stage === "CHECKER" ? "Awaiting checker" : "Awaiting approver"}</Pill>;
}

/**
 * The queue is built from orders rather than the bare approvals table: a
 * decision needs the amount, portfolio and maker to be visible, and the maker
 * is what the segregation-of-duties check turns on.
 */
export default async function ApprovalsPage() {
  const { data, error, forbidden } = await getFromBackend<OrderSummary[]>(
    BACKEND_ROUTES.orders.list,
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Approval Centre" description="Approval queue." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  const orders = data ?? [];
  const open = orders.filter((order) => OPEN_STAGES.includes(order.approval?.stage ?? ""));
  const decided = orders.length - open.length;

  return (
    <>
      <PageHeader
        title="Approval Centre"
        description="One queue for investment, financing, placement, rollover and exception approvals."
        actions={<DataSourceNote live endpoint="GET /api/orders" />}
      />

      <Grid cols={3}>
        <KpiCard
          label="Awaiting a decision"
          value={open.length}
          tone={open.length > 0 ? "negative" : "positive"}
        />
        <KpiCard label="Decided" value={decided} />
        <KpiCard
          label="Value in queue"
          value={formatKsh(open.reduce((total, order) => total + order.amount, 0))}
        />
      </Grid>

      <Card className="mt-3.5">
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={open}
          rowKey={(row) => row.id}
          empty="Nothing is waiting on a decision."
        />
        <p className="muted mt-3 mb-0">
          A maker cannot check or approve their own request, and a checker cannot also approve it —
          the service enforces both regardless of what this screen offers.
        </p>
      </Card>
    </>
  );
}
