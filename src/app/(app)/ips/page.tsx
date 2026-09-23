import type { Metadata } from "next";
import { CreateIPSModal } from "@/components/portfolios/create-ips-modal";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatDate, formatPercent, shortId } from "@/lib/format";
import type { AssetClassRegister, FundView, IPSDocument, IPSMandate } from "@/lib/types";
import { IPSRegister } from "./ips-register";

export const metadata: Metadata = { title: "IPS & Mandates | Salaam Fund Management" };

/**
 * The Investment Policy Statement register: the signed policy document, the
 * allocation bands it sets, and the version history behind them. A portfolio
 * is validated against the version it was opened on, so publishing a new one
 * never silently rewrites an existing allocation.
 */
export default async function IpsPage() {
  const [policies, classes, mandates, funds] = await Promise.all([
    getFromBackend<IPSDocument[]>(BACKEND_ROUTES.ips.list),
    getFromBackend<AssetClassRegister>(BACKEND_ROUTES.assetClasses.list),
    getFromBackend<IPSMandate[]>(BACKEND_ROUTES.ips.mandates),
    getFromBackend<FundView[]>(BACKEND_ROUTES.funds.list),
  ]);

  if (policies.forbidden) {
    return (
      <>
        <PageHeader title="IPS & Mandates" description="Investment policy statements." />
        <ApiErrorPanel error={policies.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="IPS & Mandates"
        description="A policy bands either the whole investment universe or one fund. It is filed as a document, given its bands, and published — publishing a fund-scoped policy is what puts its bands in force on that fund. Publishing is restricted to Admin, the CEO and the Finance Manager, and whoever uploaded a version may not be the one who publishes it."
        actions={<DataSourceNote live endpoint="GET /api/ips" />}
      />

      <ApiErrorPanel error={policies.error} />
      <IPSRegister
        policies={policies.data ?? []}
        classes={classes.data?.asset_classes ?? []}
        funds={funds.data ?? []}
      />

      <Card
        title="Per-portfolio numeric mandates"
        action={<CreateIPSModal />}
        className="mt-3.5"
      >
        <p className="muted mt-0 mb-3">
          The simple numeric limits that predate the policy register. They are still what the
          pre-trade checks read on a portfolio with no published policy of its own.
        </p>
        <ApiErrorPanel error={mandates.error} />
        <DataTable
          columns={mandateColumns}
          rows={mandates.data ?? []}
          rowKey={(row) => row.id}
          empty="No numeric mandates recorded."
        />
      </Card>
    </>
  );
}

const mandateColumns: Column<IPSMandate>[] = [
  { header: "IPS", cell: (row) => shortId(row.id) },
  { header: "Portfolio", cell: (row) => shortId(row.portfolio_id) },
  { header: "Min cash", cell: (row) => formatPercent(row.min_cash_pct), align: "right" },
  { header: "Sukuk max", cell: (row) => formatPercent(row.sukuk_max_pct), align: "right" },
  { header: "Property max", cell: (row) => formatPercent(row.property_max_pct), align: "right" },
  { header: "Review", cell: (row) => formatDate(row.review_date) },
];
