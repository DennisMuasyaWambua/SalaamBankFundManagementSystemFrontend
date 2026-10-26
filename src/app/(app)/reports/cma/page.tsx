import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { CreateCMAReportModal } from "@/components/reports/create-cma-report-modal";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatDate } from "@/lib/format";
import type { CMAReport } from "@/lib/types";

export const metadata: Metadata = { title: "CMA Capital Adequacy | Salaam Fund Management" };

/**
 * The CMA Risk-Based Capital Adequacy return, one period at a time: SIBK's
 * own corporate financial statements and the three capital-adequacy checks
 * the regulator reads off them. A different ledger from the client/fund
 * investment chart of accounts the rest of this app tracks, which is why
 * most of a period's figures are entered by hand rather than pulled from it.
 */
export default async function CMAReportsPage() {
  const reports = await getFromBackend<CMAReport[]>(BACKEND_ROUTES.cma.list);

  if (reports.forbidden) {
    return (
      <>
        <PageHeader title="CMA Capital Adequacy" description="Risk-Based Capital Adequacy return." />
        <ApiErrorPanel error={reports.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="CMA Capital Adequacy"
        description="The firm's own Risk-Based Capital Adequacy return, filed with the Capital Markets Authority each period. Finance opens a draft, fills in the period's figures, and whoever approves it cannot be whoever prepared it."
        actions={<DataSourceNote live endpoint="GET /api/reports/cma" />}
      />

      <ApiErrorPanel error={reports.error} />

      <Card title="Periods on file" action={<CreateCMAReportModal />}>
        <DataTable
          columns={columns}
          rows={reports.data ?? []}
          rowKey={(row) => row.id}
          empty="No CMA report has been opened yet."
        />
      </Card>
    </>
  );
}

const columns: Column<CMAReport>[] = [
  {
    header: "Period end",
    cell: (row) => <Link href={`/reports/cma/${row.id}`}>{formatDate(row.period_end)}</Link>,
  },
  { header: "Status", cell: (row) => row.status },
  { header: "Prepared by", cell: (row) => `${row.prepared_by_name} (${row.prepared_by_title})` },
  {
    header: "Approved by",
    cell: (row) => (row.approved_by_name ? `${row.approved_by_name} (${row.approved_by_title})` : "—"),
  },
];
