import type { Metadata } from "next";
import { CreatePortfolioModal } from "@/components/portfolios/create-portfolio-modal";
import { AddCustodianModal, CustodianRegister } from "@/components/portfolios/custodian-register";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, shortId } from "@/lib/format";
import type { Custodian, PortfolioSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Portfolios | Salaam Fund Management" };

const columns: Column<PortfolioSummary>[] = [
  { header: "Portfolio", cell: (row) => row.name },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Mandate", cell: (row) => row.mandate_type || "—" },
  { header: "AUM", cell: (row) => formatKsh(row.aum), align: "right" },
  { header: "Cash", cell: (row) => formatKsh(row.cash_balance), align: "right" },
  { header: "Custodian", cell: (row) => row.custodian || "—" },
  { header: "Manager", cell: (row) => row.manager_name || "—" },
  { header: "IPS", cell: (row) => (row.ips?.id ? "Configured" : "Not set") },
];

export default async function PortfoliosPage() {
  const [{ data, error, forbidden }, custodians] = await Promise.all([
    getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list),
    getFromBackend<Custodian[]>(BACKEND_ROUTES.custodians.list),
  ]);

  if (forbidden) {
    return (
      <>
        <PageHeader title="Funds / Portfolios" description="Portfolio register." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  const portfolios = data ?? [];
  const totalAum = portfolios.reduce((total, portfolio) => total + portfolio.aum, 0);
  const withIps = portfolios.filter((portfolio) => portfolio.ips?.id).length;
  const register = custodians.data ?? [];
  const activeCustodians = register.filter((custodian) => custodian.active).length;

  return (
    <>
      <PageHeader
        title="Funds / Portfolios"
        description="Each client mandate is linked to a portfolio, IPS, custodian and investment limits."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/portfolios" />
            <AddCustodianModal />
            <CreatePortfolioModal />
          </>
        }
      />

      <Grid cols={4}>
        <KpiCard label="Active Portfolios" value={portfolios.length} />
        <KpiCard label="Total AUM" value={formatKsh(totalAum)} />
        <KpiCard
          label="IPS Coverage"
          value={portfolios.length ? `${withIps}/${portfolios.length}` : "—"}
          tone={portfolios.length && withIps === portfolios.length ? "positive" : "neutral"}
        />
        <KpiCard
          label="Custodians"
          value={activeCustodians}
          hint={register.length > activeCustodians ? `${register.length - activeCustodians} inactive` : undefined}
        />
      </Grid>

      <Card className="mt-3.5">
        <ApiErrorPanel error={error} />
        <DataTable
          columns={columns}
          rows={portfolios}
          rowKey={(row) => row.id}
          empty="No portfolios yet. Create one against a client to start capturing orders."
        />
      </Card>

      <Card title="Custodians" action={<AddCustodianModal />} className="mt-3.5">
        <p className="muted mt-0 mb-3">
          The institutions that hold client assets. A portfolio picks its custodian from this
          register, and reconciliation matches each custodian&apos;s statement on the name here.
          Deactivating one hides it from new portfolios; existing ones keep it.
        </p>
        <ApiErrorPanel error={custodians.error} />
        <CustodianRegister custodians={register} />
      </Card>
    </>
  );
}
