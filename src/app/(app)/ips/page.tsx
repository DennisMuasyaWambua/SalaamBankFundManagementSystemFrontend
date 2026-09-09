import type { Metadata } from "next";
import { CreateIPSModal } from "@/components/portfolios/create-ips-modal";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, CheckLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatDate, formatPercent, shortId } from "@/lib/format";
import type { IPSMandate } from "@/lib/types";

export const metadata: Metadata = { title: "IPS & Mandates | Salaam Fund Management" };

const columns: Column<IPSMandate>[] = [
  { header: "IPS", cell: (row) => shortId(row.id) },
  { header: "Portfolio", cell: (row) => shortId(row.portfolio_id) },
  { header: "Min Cash", cell: (row) => formatPercent(row.min_cash_pct), align: "right" },
  { header: "Sukuk Max", cell: (row) => formatPercent(row.sukuk_max_pct), align: "right" },
  { header: "Property Max", cell: (row) => formatPercent(row.property_max_pct), align: "right" },
  { header: "Review", cell: (row) => formatDate(row.review_date) },
];

export default async function IpsPage() {
  const { data, error, forbidden } = await getFromBackend<IPSMandate[]>(BACKEND_ROUTES.ips.list);

  if (forbidden) {
    return (
      <>
        <PageHeader title="IPS & Mandates" description="Investment policy statements." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="IPS & Mandates"
        description="Capture investment policy rules once and enforce them automatically during every transaction."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/ips" />
            <CreateIPSModal />
          </>
        }
      />

      <Card>
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={data ?? []}
          rowKey={(row) => row.id}
          empty="No mandates recorded. Set limits on a portfolio to create one."
        />
      </Card>

      <Card title="Rule Engine" className="mt-3.5">
        <CheckLine>
          Limits are stored per portfolio as models.IPSMandate and are the values pre-trade checks
          are measured against.
        </CheckLine>
        <CheckLine tone="warn">
          Automatic enforcement at order capture is not wired yet — orders are currently controlled
          by the maker-checker-approver chain.
        </CheckLine>
      </Card>
    </>
  );
}
