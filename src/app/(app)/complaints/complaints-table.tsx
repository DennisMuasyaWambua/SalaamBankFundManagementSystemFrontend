"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/table";
import { Pill, StatusPill } from "@/components/ui/pill";
import { formatPeriodDate } from "@/lib/format";
import type { Complaint } from "@/lib/types";

/**
 * The register, worst-standing first (the service orders it). The two columns
 * that carry the regulation are Age and Next update: a reader should be able
 * to see which files are out of time without opening any of them.
 */
const columns: Column<Complaint>[] = [
  { header: "Reference", cell: (row) => row.reference },
  {
    header: "Complainant",
    cell: (row) => (
      <>
        {row.complainant_name}
        {row.client_name ? <span className="muted block">{row.client_name}</span> : null}
      </>
    ),
  },
  { header: "About", cell: (row) => titleCase(row.category) },
  { header: "Received", cell: (row) => formatPeriodDate(row.received_on) },
  {
    header: "Age",
    align: "right",
    cell: (row) => (
      <>
        {row.days_open}d
        {row.escalation_due ? (
          <span className="block">
            <Pill tone="red">
              {row.escalated_at ? "Reported" : "Report to CMA"}
              {!row.escalated_at && row.hours_to_escalate > 0 ? ` in ${row.hours_to_escalate}h` : ""}
            </Pill>
          </span>
        ) : null}
      </>
    ),
  },
  {
    header: "Next update",
    cell: (row) => {
      if (!row.open) return <span className="muted">—</span>;
      if (row.update_overdue) {
        return <Pill tone="red">{`Overdue ${Math.abs(row.days_to_next_update)}d`}</Pill>;
      }
      if (!row.next_update_due) return <span className="muted">—</span>;
      return `${formatPeriodDate(row.next_update_due)} (${row.days_to_next_update}d)`;
    },
  },
  { header: "Owner", cell: (row) => row.owner_name },
  {
    header: "Status",
    cell: (row) => (
      <>
        <StatusPill status={row.status} />
        {row.severity === "MATERIAL" ? (
          <span className="block">
            <Pill tone="red">Material</Pill>
          </span>
        ) : null}
      </>
    ),
  },
];

export function ComplaintsTable({ complaints }: { complaints: Complaint[] }) {
  const router = useRouter();
  return (
    <DataTable
      columns={columns}
      rows={complaints}
      rowKey={(row) => row.id}
      empty="No complaint has been logged yet. Reg 16 expects the register to exist whether or not anyone has complained."
      onRowClick={(row) => router.push(`/complaints/${row.id}`)}
    />
  );
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}
