"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/ui/table";
import { formatPeriodDate } from "@/lib/format";
import type { CMAReport } from "@/lib/types";

const columns: Column<CMAReport>[] = [
  { header: "Period end", cell: (row) => formatPeriodDate(row.period_end) },
  { header: "Status", cell: (row) => row.status },
  { header: "Prepared by", cell: (row) => `${row.prepared_by_name} (${row.prepared_by_title})` },
  {
    header: "Approved by",
    cell: (row) => (row.approved_by_name ? `${row.approved_by_name} (${row.approved_by_title})` : "—"),
  },
];

/** Clicking any period opens it, draft or approved alike — editing (when the
 *  status and the viewer's permissions allow it) happens on that page. */
export function CMAReportsTable({ reports }: { reports: CMAReport[] }) {
  const router = useRouter();
  return (
    <DataTable
      columns={columns}
      rows={reports}
      rowKey={(row) => row.id}
      empty="No CMA report has been opened yet."
      onRowClick={(row) => router.push(`/reports/cma/${row.id}`)}
    />
  );
}
