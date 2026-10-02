"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { shortId } from "@/lib/format";
import { stageLabel, stageOwner } from "@/lib/onboarding";
import type { ClientProfile, ClientSummary } from "@/lib/types";
import { ClientFormModal } from "./add-client-modal";

/**
 * The client register split by how each client came onto the system: the
 * ones onboarded through the form and the pre-existing ones captured from
 * hard-copy files. Clicking a row opens the client's page.
 *
 * A row also edits in place. The register carries a summary of each client
 * rather than the whole file, so Edit fetches the file first and then opens
 * the same onboarding form the client's own page opens.
 */

type Tab = "all" | "NEW" | "HARD_COPY";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "all", label: "All clients" },
  { value: "NEW", label: "Onboarded here" },
  { value: "HARD_COPY", label: "Pre-existing (hard-copy files)" },
];

const columns: Column<ClientSummary>[] = [
  {
    header: "Client No.",
    cell: (row) => <span title={row.client_id}>{row.client_number || shortId(row.client_id)}</span>,
  },
  {
    header: "Client",
    cell: (row) => (
      <>
        <span className="font-semibold">{row.client_name}</span>
        {row.legacy_file_reference ? (
          <span className="muted"> · file {row.legacy_file_reference}</span>
        ) : null}
      </>
    ),
  },
  {
    // Type and origin together: a foreign corporate and a local one are held
    // to different documents, so the register says which this is.
    header: "Type",
    cell: (row) => (
      <>
        <StatusPill status={row.client_type} />
        {row.client_origin === "FOREIGN" ? (
          <div className="mt-0.5">
            <Pill tone="blue">Foreign</Pill>
          </div>
        ) : null}
      </>
    ),
  },
  {
    header: "Source",
    cell: (row) =>
      row.onboarding_source === "HARD_COPY" ? (
        <Pill tone="blue">Hard copy</Pill>
      ) : (
        <Pill tone="grey">Onboarded</Pill>
      ),
  },
  { header: "Portfolios", cell: (row) => row.portfolio_count, align: "right" },
  { header: "AUM", cell: (row) => <Money kes={row.aum} />, align: "right" },
  { header: "KYC", cell: (row) => <KycCell client={row} /> },
  { header: "Risk", cell: (row) => row.risk_tolerance || "—" },
  {
    // Where the file has got to and who is holding it. A pre-existing client
    // never entered the process, so there is no stage to show for them.
    header: "Onboarding",
    cell: (row) =>
      row.onboarding_source === "HARD_COPY" ? (
        <span className="muted">—</span>
      ) : (
        <OnboardingStageCell client={row} />
      ),
  },
  { header: "Status", cell: (row) => <StatusPill status={row.onboarding_status} /> },
];

/** The stage, and underneath it the desk the file is waiting on. */
function OnboardingStageCell({ client }: { client: ClientSummary }) {
  const stage = client.onboarding_stage ?? "CAPTURE";
  const owner = stageOwner(stage);
  const tone = stage === "ON_HOLD" ? "amber" : stage === "REJECTED" ? "red" : stage === "ACTIVE" ? "green" : "blue";
  return (
    <>
      <Pill tone={tone}>{stageLabel(stage)}</Pill>
      {owner !== "—" ? <div className="muted mt-0.5 text-[11px]">with {owner}</div> : null}
    </>
  );
}

/** Completeness as the approval gate scores it, with what is holding it back. */
export function KycCell({ client }: { client: ClientSummary }) {
  const score = `${Math.round(client.kyc_score)}%`;
  const title = client.kyc_outstanding.length
    ? `Outstanding: ${client.kyc_outstanding.join(", ")}`
    : "Every KYC requirement is met";
  if (client.kyc_status === "EXPIRED") {
    return (
      <span title={title}>
        <Pill tone="red">{`${score} · ${client.kyc_expired} expired`}</Pill>
      </span>
    );
  }
  if (client.kyc_status === "INCOMPLETE") {
    return (
      <span title={title}>
        <Pill tone="amber">{`${score} · ${client.kyc_missing} outstanding`}</Pill>
      </span>
    );
  }
  return (
    <span title={title}>
      <Pill tone="green">
        {client.kyc_expiring > 0
          ? `${score} · ${client.kyc_expiring} expiring`
          : `${score} complete`}
      </Pill>
    </span>
  );
}

export function ClientsTable({ clients }: { clients: ClientSummary[] }) {
  const router = useRouter();
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>("all");
  const [editing, setEditing] = useState<ClientProfile | null>(null);
  const [loadingID, setLoadingID] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canEdit = can(PERMISSIONS.clientsWrite);

  async function openEditor(clientID: string) {
    setError(null);
    setLoadingID(clientID);
    try {
      const profile = await api.get<ClientProfile>(
        APP_ROUTES.proxy(BACKEND_ROUTES.clients.detail(clientID)),
      );
      setEditing(profile);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not open that client's file");
    } finally {
      setLoadingID(null);
    }
  }

  // Appended rather than built into `columns`, which is shared and static:
  // whether the action belongs there at all depends on the reader's grants.
  const shown: Column<ClientSummary>[] = canEdit
    ? [
        ...columns,
        {
          header: "",
          align: "right",
          cell: (row) => (
            <button
              type="button"
              className="btn-secondary !py-1 !px-2"
              disabled={loadingID === row.client_id}
              onClick={() => openEditor(row.client_id)}
            >
              {loadingID === row.client_id ? "Opening…" : "Edit"}
            </button>
          ),
        },
      ]
    : columns;

  const rows = useMemo(
    () => (tab === "all" ? clients : clients.filter((client) => client.onboarding_source === tab)),
    [clients, tab],
  );
  const counts = useMemo(
    () => ({
      all: clients.length,
      NEW: clients.filter((client) => client.onboarding_source !== "HARD_COPY").length,
      HARD_COPY: clients.filter((client) => client.onboarding_source === "HARD_COPY").length,
    }),
    [clients],
  );

  return (
    <>
      <div className="flex gap-1 border-b border-line mb-4 overflow-x-auto">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="tab-btn whitespace-nowrap"
            data-active={option.value === tab}
            onClick={() => setTab(option.value)}
          >
            {option.label} ({counts[option.value]})
          </button>
        ))}
      </div>
      {error ? (
        <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
          {error}
        </p>
      ) : null}

      <DataTable
        columns={shown}
        rows={rows}
        rowKey={(row) => row.client_id}
        onRowClick={(row) => router.push(`/clients/${row.client_id}`)}
        empty={
          tab === "HARD_COPY"
            ? "No pre-existing clients captured yet. Use Add Client and choose “Pre-existing client — from hard-copy file”."
            : "No client profiles yet. Use Add Client to onboard the first one."
        }
      />

      {editing ? (
        <ClientFormModal
          mode="edit"
          client={editing}
          onClose={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
