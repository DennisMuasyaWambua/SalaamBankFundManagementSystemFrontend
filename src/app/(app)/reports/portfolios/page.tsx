import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable } from "@/components/ui/table";
import { portfolioColumns } from "@/components/portfolios/portfolio-columns";
import { AssetMixPie, AssetMixBar } from "@/components/reports/asset-mix-charts";
import { ESignPanel } from "@/components/sign/esign-panel";
import { ReportLetterhead } from "@/components/reports/report-letterhead";
import { ClientPortfolioStatement } from "../../../../components/reports/client-portfolio-statement";
import { formatKsh } from "@/lib/format";
import { getPortfolioReportData } from "@/lib/reports/portfolio-report";
import { getClientStatementData } from "@/lib/reports/client-statement";
export const metadata: Metadata = { title: "Portfolio Statement | Salaam Fund Management" };

const REPORT_TARGET_ID = "portfolio-report-content";

interface PortfolioReportPageProps {
  searchParams: Promise<{ client?: string }>;
}

export default async function PortfolioReportPage({ searchParams }: PortfolioReportPageProps) {
  const { client: clientId } = await searchParams;

  // ---- By client: one client's own statement --------------------------
  if (clientId) {
    const data = await getClientStatementData(clientId);
    return (
      <div id="print-area">
        <div className="print-footer">Salaam Investment Bank</div>
        <div id={REPORT_TARGET_ID}>
          <ReportLetterhead reportTitle="Salaam Client Portfolio Holdings Report" />
          <PageHeader
            title="Client Portfolio Statement"
            description={`Holdings and asset allocation for ${data.clientName}.`}
          />
          <ClientPortfolioStatement data={data} />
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
      <div className="print-footer">Salaam Investment Bank</div>
      <div id={REPORT_TARGET_ID}>
        <ReportLetterhead reportTitle="Salaam Portfolio Holdings Report" />

        <PageHeader
          title="Portfolio Statement"
          description="Every portfolio in the register, then each client's holdings broken down by asset class."
        />

        <Card title="All portfolios" className="mt-3.5">
          <DataTable
            columns={portfolioColumns}
            rows={portfolios}
            rowKey={(row) => row.id}
            empty="No portfolios yet."
          />
        </Card>

        {clientGroups.map((group) => (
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