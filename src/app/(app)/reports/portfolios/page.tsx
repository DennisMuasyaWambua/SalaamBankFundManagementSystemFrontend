import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/table";
import { portfolioColumns } from "@/components/portfolios/portfolio-columns";
import { AssetMixPie, AssetMixBar } from "@/components/reports/asset-mix-charts";
import { ESignPanel } from "@/components/sign/esign-panel";
import { ReportFooter, ReportLetterhead } from "@/components/reports/report-letterhead";
import { ClientPortfolioStatement } from "../../../../components/reports/client-portfolio-statement";
import { ClientProfitStatement } from "@/components/reports/client-profit-statement";
import { ProfitPeriodFilter } from "@/components/reports/profit-period-filter";
import { ProfitReportPanel } from "@/components/reports/profit-report-panel";
import { ReportAudienceToggle } from "@/components/reports/report-audience-toggle";
import { formatKsh } from "@/lib/format";
import { getPortfolioReportData } from "@/lib/reports/portfolio-report";
import { getClientStatementData } from "@/lib/reports/client-statement";
import {
  getProfitReport,
  resolveProfitPeriod,
  resolveReportAudience,
} from "@/lib/reports/profit-report";
export const metadata: Metadata = { title: "Portfolio Statement | Salaam Fund Management" };

const REPORT_TARGET_ID = "portfolio-report-content";
const REPORT_PATH = "/reports/portfolios";

interface PortfolioReportPageProps {
  searchParams: Promise<{ client?: string; period?: string; view?: string }>;
}

export default async function PortfolioReportPage({ searchParams }: PortfolioReportPageProps) {
  const { client: clientId, period: requestedPeriod, view } = await searchParams;
  const period = resolveProfitPeriod(requestedPeriod);
  const audience = resolveReportAudience(view);
  const forClient = audience === "client";
  const { data: profit, error: profitError } = await getProfitReport(clientId, period);

  const audienceToggle = (
    <ReportAudienceToggle
      basePath={REPORT_PATH}
      clientId={clientId}
      period={period}
      active={audience}
    />
  );

  const profitSection = (
    <Card
      title={forClient ? "The profit your holdings earned" : "Profit generated"}
      className="mt-3.5"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <ProfitPeriodFilter
            basePath={REPORT_PATH}
            clientId={clientId}
            view={audience}
            active={period}
          />
          {audienceToggle}
        </div>
      }
    >
      {profit ? (
        forClient ? (
          <ClientProfitStatement report={profit} />
        ) : (
          <ProfitReportPanel report={profit} />
        )
      ) : (
        <p className="muted mt-0">{profitError ?? "The profit report could not be read."}</p>
      )}
    </Card>
  );

  // ---- By client: one client's own statement --------------------------
  if (clientId) {
    const data = await getClientStatementData(clientId);
    return (
      <div id="print-area">
        <div id={REPORT_TARGET_ID}>
          <ReportLetterhead
            reportTitle={
              forClient ? "Salaam Client Profit Statement" : "Salaam Client Portfolio Holdings Report"
            }
          />
          <PageHeader
            title={forClient ? "Your Profit Statement" : "Client Portfolio Statement"}
            description={
              forClient
                ? `What ${data.clientName} earned, period by period.`
                : `Holdings, asset allocation and the profit generated for ${data.clientName}.`
            }
          />
          {/* The brief version is the profit and nothing else: a client
              statement answers what they made, not how the book is kept. */}
          {forClient ? null : <ClientPortfolioStatement data={data} />}
          {profitSection}
          <ReportFooter />
        </div>

        <Card title="Authorize & Sign" className="mt-3.5">
          <ESignPanel
            documentKey="portfolios"
            documentLabel={`Portfolio Statement — ${data.clientName}`}
            reportTargetId={REPORT_TARGET_ID}
            scopeQuery={{ client: clientId }}
          />
        </Card>
      </div>
    );
  }

  // ---- General: every portfolio, every client (unchanged) -------------
  const { portfolios, clientGroups } = await getPortfolioReportData();

  return (
    <div id="print-area">
      <div id={REPORT_TARGET_ID}>
        <ReportLetterhead
          reportTitle={forClient ? "Salaam Profit Statement" : "Salaam Portfolio Holdings Report"}
        />

        <PageHeader
          title={forClient ? "Profit Statement" : "Portfolio Statement"}
          description={
            forClient
              ? "What the book earned, period by period."
              : "Every portfolio in the register, each client's holdings broken down by asset class, then the profit the book generated."
          }
        />

        {forClient ? null : (
          <Card title="All portfolios" className="mt-3.5">
            <DataTable
              columns={portfolioColumns}
              rows={portfolios}
              rowKey={(row) => row.id}
              empty="No portfolios yet."
            />
          </Card>
        )}

        {(forClient ? [] : clientGroups).map((group) => (
          <Card key={group.clientId} title={group.clientName} className="mt-3.5">
            <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3 text-[13px]">
              {group.portfolios.map((portfolio) => (
                <div key={portfolio.id} className="rounded-md border border-line p-2.5">
                  <div className="font-medium">{portfolio.name}</div>
                  <div className="muted">{portfolio.mandate_type || "—"}</div>
                  <div className="mt-1 font-medium">{formatKsh(portfolio.aum)}</div>
                </div>
              ))}
            </div>

            {group.slices.length ? (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">                                                                                                                                                                                 
                <div className="flex flex-col items-center gap-3">
                  <AssetMixPie slices={group.slices} size={160} />
                  <ul className="w-full max-w-xs space-y-1 text-[13px]">
                    {group.slices.map((slice) => (
                      <li key={slice.label} className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 truncate">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                          />
                          {slice.label}
                        </span>
                        <span className="shrink-0 font-medium">
                          {group.total > 0 ? `${((slice.value / group.total) * 100).toFixed(1)}%` : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <AssetMixBar slices={group.slices} />
              </div>
            ) : (
              <p className="muted">No allocation recorded for this client's portfolios yet.</p>
            )}  
          </Card>
        ))}

        {profitSection}
        <ReportFooter />
      </div>

      <Card title="Authorize & Sign" className="mt-3.5">
        <ESignPanel
          documentKey="portfolios"
          documentLabel="Portfolio Statement"
          reportTargetId={REPORT_TARGET_ID}
        />
      </Card>
    </div>
  );
}