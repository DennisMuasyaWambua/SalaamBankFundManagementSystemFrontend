import type { Metadata } from "next";
import { Money } from "@/components/currency/currency-switcher";
import { NewPortfolioWizard } from "@/components/portfolios/new-portfolio-wizard";
import { AddCustodianModal, CustodianRegister } from "@/components/portfolios/custodian-register";
import { PortfolioViewSwitcher } from "@/components/portfolios/portfolio-view-switcher";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Custodian, PortfolioAllocationBreakdowns, PortfolioSummary } from "@/lib/types";
import { PortfolioViews } from "./portfolio-views";

export const metadata: Metadata = { title: "Portfolios | Salaam Fund Management" };

export default async function PortfoliosPage() {
  const [{ data, error, forbidden }, custodians, breakdowns] = await Promise.all([
    getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list),
    getFromBackend<Custodian[]>(BACKEND_ROUTES.custodians.list),
    getFromBackend<PortfolioAllocationBreakdowns>(BACKEND_ROUTES.portfolios.allAllocationBreakdown),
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
  const totalCash = portfolios.reduce((total, portfolio) => total + (portfolio.cash_balance ?? 0), 0);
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

      <Grid cols={6}>
        <KpiCard label="Active portfolios" value={active} hint={`${portfolios.length} in total`} />
        <KpiCard label="Total AUM" value={<Money kes={totalAum} />} />
        <KpiCard label="Total cash balance" value={<Money kes={totalCash} />} />
        <KpiCard
          label="Awaiting activation"
          value={pending}
          tone={pending ? "negative" : "neutral"}
          hint="Held back by the eligibility gate or by a reviewer"
        />
        <KpiCard
          label="Custodians"
          value={activeCustodians}
          hint={
            register.length > activeCustodians
              ? `${register.length - activeCustodians} inactive`
              : undefined
          }
        />
      </Grid>

      <PortfolioViews
        portfolios={portfolios}
        breakdowns={breakdowns.data ?? {}}
        error={error}
      />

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