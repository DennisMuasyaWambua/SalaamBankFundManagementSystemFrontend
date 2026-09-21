import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ClientSummary } from "@/lib/types";
import { AddClientModal } from "./add-client-modal";
import { ClientsTable } from "./clients-table";

export const metadata: Metadata = { title: "Clients | Salaam Fund Management" };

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
        description="Single source of truth for institutional, pension, corporate and private clients. Click a client to open their file."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/clients" />
            <AddClientModal />
          </>
        }
      />

      <Card>
        <ApiErrorPanel error={error} />
        <ClientsTable clients={clients} />
      </Card>
    </>
  );
}
