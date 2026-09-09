import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { TabBar } from "@/components/ui/tabs";
import { fetchClients } from "@/lib/api/clients.server";
import { clientDisplayName, shortId } from "@/lib/format";
import type { ClientProfile } from "@/lib/types";
import { AddClientModal } from "./add-client-modal";

export const metadata: Metadata = { title: "Clients | Salaam Fund Management" };

const columns: Column<ClientProfile>[] = [
  { header: "Client ID", cell: (row) => <span title={row.client_id}>{shortId(row.client_id)}</span> },
  { header: "Client", cell: (row) => clientDisplayName(row) },
  { header: "Type", cell: (row) => <StatusPill status={row.client_type} /> },
  { header: "Portfolios", cell: () => "—" },
  { header: "AUM", cell: () => "—" },
  { header: "KYC", cell: (row) => <KycCell client={row} /> },
  { header: "Risk", cell: (row) => row.risk_tolerance || "—" },
  { header: "Status", cell: (row) => <StatusPill status={row.onboarding_status} /> },
];

function KycCell({ client }: { client: ClientProfile }) {
  const documents = client.documents ?? [];
  if (documents.length === 0) return <Pill tone="amber">Not started</Pill>;
  const verified = documents.filter((document) => document.is_verified).length;
  return verified === documents.length ? (
    <Pill tone="green">Complete</Pill>
  ) : (
    <Pill tone="amber">{`${verified}/${documents.length} verified`}</Pill>
  );
}

export default async function ClientsPage() {
  const { clients, error } = await fetchClients();

  return (
    <>
      <PageHeader
        title="Clients"
        description="Single source of truth for institutional, pension, corporate and private clients."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/clients/list-clients" />
            <AddClientModal />
          </>
        }
      />

      <TabBar tabs={["All Clients", "Individual", "Corporate"]} />

      <Card>
        {error ? (
          <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
            {error}
          </p>
        ) : null}

        <DataTable
          columns={columns}
          rows={clients}
          rowKey={(row) => row.client_id}
          empty={
            <>
              No client profiles returned.
              <br />
              <span className="muted">
                ListClientsHandler currently returns an empty response — profiles created here will
                appear once it queries ClientProfile.
              </span>
            </>
          }
        />
      </Card>
    </>
  );
}
