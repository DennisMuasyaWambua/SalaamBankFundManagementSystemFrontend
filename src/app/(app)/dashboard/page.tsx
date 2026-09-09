import type { Metadata } from "next";
import { NewInvestmentModal } from "@/components/investments/new-investment-modal";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { AllocationDonut, AllocationLegend, BarChart } from "@/components/ui/charts";
import { AlertLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { Workflow } from "@/components/ui/workflow";
import {
  ASSET_ALLOCATION,
  CONTROL_CENTRE,
  DASHBOARD_KPIS,
  INVESTMENT_WORKFLOW,
  PROFIT_TREND,
} from "@/lib/demo/dashboard";

export const metadata: Metadata = { title: "Dashboard | Salaam Fund Management" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Fund Management Dashboard"
        description="Executive view of AUM, investment performance, liquidity and control status."
        actions={
          <>
            <DataSourceNote endpoint="portfolio valuation endpoints" />
            <NewInvestmentModal />
          </>
        }
      />

      <Grid cols={6}>
        {DASHBOARD_KPIS.map((kpi) => (
          <KpiCard key={kpi.label} {...kpi} />
        ))}
      </Grid>

      <SplitGrid className="mt-3.5">
        <Card
          title="Asset Allocation"
          action={<Pill tone="green">Shariah Compliant</Pill>}
        >
          <div className="flex flex-wrap items-center gap-7">
            <AllocationDonut segments={ASSET_ALLOCATION} centerLabel="KSh 2.14B" />
            <AllocationLegend segments={ASSET_ALLOCATION} />
          </div>
        </Card>

        <Card title="Today's Control Centre" action={<Pill tone="amber">7 actions</Pill>}>
          {CONTROL_CENTRE.map((item) => (
            <AlertLine key={item.label} label={item.label} value={item.value} />
          ))}
        </Card>
      </SplitGrid>

      <SplitGrid className="mt-3.5">
        <Card title="12-Month Profit Trend">
          <BarChart bars={PROFIT_TREND} />
        </Card>

        <Card title="Investment Workflow">
          <Workflow steps={INVESTMENT_WORKFLOW} />
          <p className="muted mt-4 mb-0">
            Every transaction retains maker, checker, approver, timestamps and supporting
            documents.
          </p>
        </Card>
      </SplitGrid>
    </>
  );
}
