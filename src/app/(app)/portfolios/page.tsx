import type { Metadata } from "next";
import { NewPortfolioWizard } from "@/components/portfolios/new-portfolio-wizard";
import { AddCustodianModal, CustodianRegister } from "@/components/portfolios/custodian-register";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, shortId } from "@/lib/format";
import type { Custodian, PortfolioSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Portfolios | Salaam Fund Management" };

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

const columns: Column<PortfolioSummary>[] = [
  {
    header: "Portfolio",
    cell: (row) => (
      <>
        <span className="font-semibold">{row.name}</span>
        {row.is_legacy ? (
          <div className="muted">
            Historical{row.legacy_reference ? ` · ${row.legacy_reference}` : ""}
          </div>
        ) : null}
      </>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Mandate", cell: (row) => row.mandate_type || "—" },
  { header: "Status", cell: (row) => <StatusPill status={row.status ?? "DRAFT"} /> },
  {
    header: "Risk at opening",
    cell: (row) => (
      <Pill tone={RATING_TONES[row.overall_risk_at_creation ?? ""] ?? "grey"}>
        {row.overall_risk_at_creation || "—"}
      </Pill>
    ),
  },
  { header: "Placed", cell: (row) => formatKsh(row.placement_amount ?? 0), align: "right" },
  { header: "AUM", cell: (row) => formatKsh(row.aum), align: "right" },
  { header: "Custodian", cell: (row) => row.custodian || "—" },
  {
    header: "Allocation",
    cell: (row) =>
      row.current_allocation_version ? `v${row.current_allocation_version}` : "Not set",
  },
];

export default async function PortfoliosPage() {
  const [{ data, error, forbidden }, custodians] = await Promise.all([
    getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list),
    getFromBackend<Custodian[]>(BACKEND_ROUTES.custodians.list),
  ]);

  if (forbidden) {
    return (
      <>
        <PageHeader title="Portfolios" description="Portfolio register." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  const portfolios = data ?? [];
  const totalAum = portfolios.reduce((total, portfolio) => total + portfolio.aum, 0);
  const active = portfolios.filter((portfolio) => portfolio.status === "ACTIVE").length;
  const pending = portfolios.filter(
    (portfolio) => portfolio.status === "PENDING_ACTIVATION",
  ).length;
  const register = custodians.data ?? [];
  const activeCustodians = register.filter((custodian) => custodian.active).length;

  return (
    <>
      <PageHeader
        title="Portfolios"
        description="Each client mandate is a portfolio: what was placed, the policy it is bound by, and the spread across the investment universe. A portfolio is only activated once the client clears the eligibility gate — or, for a historical client, captured as it already stands."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/portfolios" />
            <AddCustodianModal />
            <NewPortfolioWizard />
          </>
        }
      />

      <Grid cols={4}>
        <KpiCard label="Active portfolios" value={active} hint={`${portfolios.length} in total`} />
        <KpiCard label="Total AUM" value={formatKsh(totalAum)} />
        <KpiCard
          label="Awaiting activation"
          value={pending}
          tone={pending ? "negative" : "neutral"}
          hint="Held back by the eligibility gate or by a reviewer"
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
