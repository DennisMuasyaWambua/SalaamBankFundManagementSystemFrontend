import type { Metadata } from "next";
import { FacilityDocuments } from "@/components/investments/facility-documents";
import { FacilityScheduleButton } from "@/components/investments/facility-schedule";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatDate, formatKsh, shortId } from "@/lib/format";
import type { OrderSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Private Credit | Salaam Fund Management" };

/** The asset class the order capture stamps on a facility. */
const ASSET_CLASS = "Private Credit";

const columns: Column<OrderSummary>[] = [
  { header: "Facility", cell: (row) => row.instrument_id || shortId(row.id) },
  { header: "Borrower", cell: (row) => row.counterparty || "—" },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Amount", cell: (row) => formatKsh(row.amount), align: "right" },
  { header: "Profit rate", cell: (row) => (row.price_rate ? `${row.price_rate}%` : "—"), align: "right" },
  { header: "Maturity", cell: (row) => formatDate(row.maturity_date) },
  { header: "Stage", cell: (row) => <StageCell order={row} /> },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  { header: "Documents", cell: (row) => <FacilityDocuments order={row} /> },
  {
    header: "",
    align: "right",
    // The schedule is where a facility is actually managed from: collecting a
    // repayment, closing it out and changing its split all happen inside it,
    // where the instalments and the balance still owing are on screen.
    cell: (row) => (
      <FacilityScheduleButton
        orderID={row.id}
        name={row.counterparty || row.instrument_id || shortId(row.id)}
      />
    ),
  },
];

function StageCell({ order }: { order: OrderSummary }) {
  const stage = order.approval?.stage;
  if (!stage) return <span className="muted">—</span>;
  if (stage === "APPROVED") return <Pill tone="green">Approved</Pill>;
  if (stage === "REJECTED") return <Pill tone="red">Rejected</Pill>;
  return <Pill tone="amber">{stage === "CHECKER" ? "Awaiting checker" : "Awaiting approver"}</Pill>;
}

export default async function FinancingPage() {
  const { data, error, forbidden } = await getFromBackend<OrderSummary[]>(
    BACKEND_ROUTES.orders.byAssetClass(ASSET_CLASS),
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Private Credit" description="Financing facilities." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  const facilities = data ?? [];
  const approved = facilities.filter((facility) => facility.approval?.stage === "APPROVED");
  const awaiting = facilities.filter(
    (facility) => facility.approval?.stage === "CHECKER" || facility.approval?.stage === "APPROVER",
  );
  const grossApproved = approved.reduce((total, facility) => total + facility.amount, 0);
  const grossPending = awaiting.reduce((total, facility) => total + facility.amount, 0);
  const withoutPaperwork = facilities.filter((facility) => facility.documents === 0).length;

  return (
    <>
      <PageHeader
        title="Private Credit"
        description="Financing facilities raised against client portfolios, under maker-checker-approver control, with their agreements and security documents filed alongside."
        actions={
          <>
            <DataSourceNote live endpoint={`GET /api/orders?asset_class=${ASSET_CLASS}`} />
            <OrderCaptureModal
              label="＋ New Financing"
              title="Private Credit Facility"
              assetClass={ASSET_CLASS}
              lockAssetClass
            />
          </>
        }
      />

      <Grid cols={4}>
        <KpiCard label="Approved Financing" value={formatKsh(grossApproved)} hint={`${approved.length} facilities`} />
        <KpiCard
          label="Awaiting Approval"
          value={formatKsh(grossPending)}
          hint={`${awaiting.length} in the chain`}
          tone={awaiting.length ? "neutral" : "positive"}
        />
        <KpiCard label="Facilities" value={facilities.length} />
        <KpiCard
          label="Without Documents"
          value={withoutPaperwork}
          hint="Facilities with nothing filed yet"
          tone={withoutPaperwork ? "negative" : "positive"}
        />
      </Grid>

      <Card className="mt-3.5">
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={facilities}
          rowKey={(row) => row.id}
          empty="No financing facilities yet. Raise one with New Financing, then file its agreement and security documents against it."
        />
      </Card>
    </>
  );
}
