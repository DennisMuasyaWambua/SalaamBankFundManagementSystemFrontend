"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { formatKsh, shortId } from "@/lib/format";
import type { ClientSummary } from "@/lib/types";

/**
 * The client register split by how each client came onto the system: the
 * ones onboarded through the form and the pre-existing ones captured from
 * hard-copy files. Clicking a row opens the client's page.
 */

type Tab = "all" | "NEW" | "HARD_COPY";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "all", label: "All clients" },
  { value: "NEW", label: "Onboarded here" },
  { value: "HARD_COPY", label: "Pre-existing (hard-copy files)" },
];

const columns: Column<ClientSummary>[] = [
  {
    header: "Client ID",
    cell: (row) => <span title={row.client_id}>{shortId(row.client_id)}</span>,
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
  { header: "Type", cell: (row) => <StatusPill status={row.client_type} /> },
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
  { header: "AUM", cell: (row) => formatKsh(row.aum), align: "right" },
  { header: "KYC", cell: (row) => <KycCell client={row} /> },
  { header: "Risk", cell: (row) => row.risk_tolerance || "—" },
  { header: "Status", cell: (row) => <StatusPill status={row.onboarding_status} /> },
];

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
  const [tab, setTab] = useState<Tab>("all");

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
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.client_id}
        onRowClick={(row) => router.push(`/clients/${row.client_id}`)}
        empty={
          tab === "HARD_COPY"
            ? "No pre-existing clients captured yet. Use Add Client and choose “Pre-existing client — from hard-copy file”."
            : "No client profiles yet. Use Add Client to onboard the first one."
        }
      />
    </>
  );
}
