import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, shortId } from "@/lib/format";
import type { ClientSummary } from "@/lib/types";
import { AddClientModal } from "./add-client-modal";

export const metadata: Metadata = { title: "Clients | Salaam Fund Management" };

const columns: Column<ClientSummary>[] = [
  {
    header: "Client ID",
    cell: (row) => <span title={row.client_id}>{shortId(row.client_id)}</span>,
  },
  { header: "Client", cell: (row) => row.client_name },
  { header: "Type", cell: (row) => <StatusPill status={row.client_type} /> },
  { header: "Portfolios", cell: (row) => row.portfolio_count, align: "right" },
  { header: "AUM", cell: (row) => formatKsh(row.aum), align: "right" },
  { header: "KYC", cell: (row) => <KycCell client={row} /> },
  { header: "Risk", cell: (row) => row.risk_tolerance || "—" },
  { header: "Status", cell: (row) => <StatusPill status={row.onboarding_status} /> },
];

function KycCell({ client }: { client: ClientSummary }) {
  if (client.documents_total === 0) return <Pill tone="amber">Not started</Pill>;
  if (client.documents_verified === client.documents_total) {
    return <Pill tone="green">Complete</Pill>;
  }
  return (
    <Pill tone="amber">{`${client.documents_verified}/${client.documents_total} verified`}</Pill>
  );
}

export default async function ClientsPage() {
  const { data, error, forbidden } = await getFromBackend<ClientSummary[]>(
    BACKEND_ROUTES.clients.list,
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Clients" description="Client register." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  const clients = data ?? [];

  return (
    <>
      <PageHeader
        title="Clients"
        description="Single source of truth for institutional, pension, corporate and private clients."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/clients" />
            <AddClientModal />
          </>
        }
      />

      <Card>
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={clients}
          rowKey={(row) => row.client_id}
          empty="No client profiles yet. Use Add Client to onboard the first one."
        />
      </Card>
    </>
  );
}
