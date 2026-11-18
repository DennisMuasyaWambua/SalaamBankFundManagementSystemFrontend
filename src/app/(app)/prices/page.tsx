import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type {
  Benchmark,
  PriceExceptionReport,
  PriceOverrideRequest,
  PriceStalenessRule,
  Security,
} from "@/lib/types";
import { PricesWorkspace } from "./prices-workspace";

export const metadata: Metadata = { title: "Prices & Benchmarks | Salaam Fund Management" };

/**
 * The price master: what the book can be valued on, and what it cannot.
 *
 * The headline figures are the exceptions rather than the count of prices
 * held, because a price master is only ever interesting where it has a hole.
 * Every holding priced is the normal state and needs no attention; a holding
 * with no price, or one whose last figure is older than its asset class
 * allows, is what stops a valuation being signed off and the day being
 * closed.
 *
 * Two rules on this screen are the server's. A price is never overwritten —
 * a correction supersedes it, and the superseded figure stays on file so a
 * valuation signed off last month can still show what it used. And a price
 * set by hand needs two people: one to ask, with a reason on the record, and
 * a different one to agree.
 */
export default async function PricesPage() {
  const [exceptions, rules, overrides, benchmarks, securities] = await Promise.all([
    getFromBackend<PriceExceptionReport>(BACKEND_ROUTES.prices.exceptions),
    getFromBackend<PriceStalenessRule[]>(BACKEND_ROUTES.prices.stalenessRules),
    getFromBackend<PriceOverrideRequest[]>(BACKEND_ROUTES.prices.overrides),
    getFromBackend<Benchmark[]>(BACKEND_ROUTES.benchmarks.list),
    getFromBackend<Security[]>(`${BACKEND_ROUTES.securities.list}?tradeable=true`),
  ]);

  if (exceptions.forbidden) {
    return (
      <>
        <PageHeader
          title="Prices & Benchmarks"
          description="What the book is valued on."
        />
        <ApiErrorPanel error={exceptions.error} forbidden />
      </>
    );
  }

  const report = exceptions.data;
  const pending = (overrides.data ?? []).filter((request) => request.state === "PENDING");

  return (
    <>
      <PageHeader
        title="Prices & Benchmarks"
        description="Every figure the book is valued on, and where it came from. A price is never overwritten: a correction supersedes it and the old figure stays on file, so a valuation signed off last month can still show what it was struck on. Setting a price by hand needs two people."
        actions={<DataSourceNote live endpoint="GET /api/prices/exceptions" />}
      />

      <ApiErrorPanel error={exceptions.error} />

      {report ? (
        <Grid cols={4}>
          <KpiCard
            label="Priced"
            value={report.priced}
            hint={`of ${report.holdings} ${report.holdings === 1 ? "holding" : "holdings"} as at ${report.as_of}`}
          />
          <KpiCard
            label="Stale"
            value={report.stale}
            tone={report.stale === 0 ? "neutral" : "negative"}
            hint="Last price older than the class allows"
          />
          <KpiCard
            label="No price at all"
            value={report.missing}
            tone={report.missing === 0 ? "neutral" : "negative"}
            hint="Held, and nothing on file to value it"
          />
          <KpiCard
            label="Blocking a close"
            value={report.hard_blocks}
            tone={report.hard_blocks === 0 ? "positive" : "negative"}
            hint="Exceptions on a class whose window is hard"
          />
        </Grid>
      ) : null}

      {pending.length > 0 ? (
        <Card className="mt-3.5">
          <p className="m-0">
            <strong>
              {pending.length} price {pending.length === 1 ? "override" : "overrides"} awaiting a
              decision.
            </strong>{" "}
            <span className="muted">
              Nothing is priced until a second person agrees — and never the person who asked.
            </span>
          </p>
        </Card>
      ) : null}

      <PricesWorkspace
        report={report ?? null}
        rules={rules.data ?? []}
        overrides={overrides.data ?? []}
        benchmarks={benchmarks.data ?? []}
        securities={securities.data ?? []}
      />
    </>
  );
}
