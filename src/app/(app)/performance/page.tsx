import type { Metadata } from "next";
import { PerformanceWorkspace } from "@/components/reports/performance-workspace";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Benchmark, PortfolioSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Performance & Attribution | Salaam Fund Management" };

/**
 * What a mandate returned, measured two ways because the guide (§6) requires
 * two and they answer different questions:
 *
 *   - Time-weighted compares the manager against the benchmark, because it
 *     removes the effect of client deposits and withdrawals.
 *   - Money-weighted shows the client's own experience, because when they
 *     funded the mandate changes what they actually got.
 *
 * Attribution proper — splitting excess return into allocation and
 * selection effects — is deliberately absent. The guide names the screen
 * for it but specifies no formula anywhere, and §6 is explicit that these
 * are the calculations finance systems most often get wrong and that each
 * is agreed with a worked example before it is coded. Excess return against
 * the benchmark is shown; how it decomposes waits for somebody to define it.
 */
export default async function PerformancePage() {
  const [portfolios, benchmarks] = await Promise.all([
    getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list),
    getFromBackend<Benchmark[]>(BACKEND_ROUTES.benchmarks.list),
  ]);

  if (portfolios.forbidden) {
    return (
      <>
        <PageHeader
          title="Performance & Attribution"
          description="What a mandate returned, and how that compares to its benchmark."
        />
        <ApiErrorPanel error={portfolios.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Performance & Attribution"
        description="What a mandate returned over a window — time-weighted to measure the manager, money-weighted to show the client their own experience — against the benchmark it is held to."
        actions={<DataSourceNote live endpoint="GET /api/performance/portfolios/{id}" />}
      />

      <ApiErrorPanel error={portfolios.error} />
      <ApiErrorPanel error={benchmarks.error} />

      <PerformanceWorkspace
        portfolios={portfolios.data ?? []}
        benchmarks={(benchmarks.data ?? []).filter((benchmark) => benchmark.active)}
      />
    </>
  );
}
