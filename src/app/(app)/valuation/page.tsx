import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { CheckLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { VALUATION_CONTROLS } from "@/lib/demo/operations";

export const metadata: Metadata = { title: "Valuation & NAV | Salaam Fund Management" };

export default function ValuationPage() {
  return (
    <>
      <PageHeader
        title="Valuation & NAV"
        description="Automate portfolio valuation, accruals, realised/unrealised profit and fund NAV."
        actions={
          <>
            <DataSourceNote endpoint="POST /api/valuation/run" />
            <button type="button" className="btn-primary" disabled>
              Run Valuation
            </button>
          </>
        }
      />

      <Grid cols={3}>
        <KpiCard label="Gross Assets" value="KSh 2.17B" />
        <KpiCard label="Liabilities / Fees" value="KSh 30.2M" />
        <KpiCard label="Net Asset Value" value="KSh 2.14B" />
      </Grid>

      <Card title="Valuation Controls" className="mt-3.5">
        {VALUATION_CONTROLS.map((control) => (
          <CheckLine key={control.label} tone={control.ok ? "ok" : "warn"}>
            {control.label}
          </CheckLine>
        ))}
      </Card>
    </>
  );
}
