import type { Metadata } from "next";
import Link from "next/link";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { shortId } from "@/lib/format";
import type {
  AllocationSlice,
  Eligibility,
  PortfolioAllocationBreakdowns,
  PortfolioSummary,
} from "@/lib/types";
import { PortfolioDetail } from "./portfolio-detail";

export const metadata: Metadata = { title: "Portfolio | Salaam Fund Management" };

export default async function PortfolioPage({
  params,
}: {
  params: Promise<{ portfolioId: string }>;
}) {
  const { portfolioId } = await params;
  // The book-wide breakdown comes along only for its class list: the colours
  // are assigned across every portfolio, so a class keeps the hue it had on the
  // card this screen was opened from.
  const [portfolio, breakdown, book] = await Promise.all([
    getFromBackend<PortfolioSummary>(BACKEND_ROUTES.portfolios.detail(portfolioId)),
    getFromBackend<AllocationSlice[]>(BACKEND_ROUTES.portfolios.allocationBreakdown(portfolioId)),
    getFromBackend<PortfolioAllocationBreakdowns>(BACKEND_ROUTES.portfolios.allAllocationBreakdown),
  ]);

  // The gate the client must clear before this portfolio can be activated.
  // Read against this portfolio's own placement, since the financial
  // assessment is only required past a size.
  const gate = portfolio.data
    ? await getFromBackend<Eligibility>(
        BACKEND_ROUTES.clients.eligibility(
          portfolio.data.client_id,
          portfolio.data.placement_amount,
        ),
      )
    : null;

  if (!portfolio.data) {
    return (
      <>
        <PageHeader
          title="Portfolio"
          description="A single client mandate: what was placed, the policy it is bound by, and the spread across the investment universe."
          actions={
            <Link className="btn-secondary no-underline" href="/portfolios">
              ← All portfolios
            </Link>
          }
        />
        <ApiErrorPanel error={portfolio.error} forbidden={portfolio.forbidden} />
      </>
    );
  }

  const data = portfolio.data;

  return (
    <>
      <PageHeader
        title={data.name}
        description={`${data.client_name || shortId(data.client_id)} · ${data.mandate_type || "No mandate set"}`}
        actions={
          <>
            <DataSourceNote live endpoint={`GET /api/portfolios/${portfolioId}`} />
            <Link className="btn-secondary no-underline" href="/portfolios">
              ← All portfolios
            </Link>
          </>
        }
      />
      <ApiErrorPanel error={portfolio.error} />
      <PortfolioDetail
        portfolio={data}
        breakdown={breakdown.data ?? []}
        book={book.data ?? { [data.id]: breakdown.data ?? [] }}
        gate={gate?.data ?? null}
      />
    </>
  );
}
