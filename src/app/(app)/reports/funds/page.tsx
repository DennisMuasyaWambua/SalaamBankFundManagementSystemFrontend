import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ESignPanel } from "@/components/sign/esign-panel";
import { ReportLetterhead } from "@/components/reports/report-letterhead";
import { FundStatementView } from "@/components/reports/fund-statement-view";
import { getFundStatementData } from "@/lib/reports/fund-statement";

export const metadata: Metadata = { title: "Fund Statement | Salaam Fund Management" };

const REPORT_TARGET_ID = "fund-report-content";

interface FundReportPageProps {
  searchParams: Promise<{ client?: string }>;
}

export default async function FundReportPage({ searchParams }: FundReportPageProps) {
  const { client: clientId } = await searchParams;
  const data = await getFundStatementData(clientId);

  return (
    <div id="print-area">
      <div className="print-footer">Salaam Investment Bank</div>
      <div id={REPORT_TARGET_ID}>
        <ReportLetterhead
          reportTitle={clientId ? "Salaam Client Fund Holdings Report" : "Salaam Fund Holdings Report"}
        />
        <PageHeader
          title="Fund Statement"
          description={
            data.scope
              ? `The funds ${data.scope.clientName} participates in, and what they hold.`
              : "Every fund's participating clients, asset mix and holdings by valuation date."
          }
        />
        <FundStatementView data={data} />
      </div>

      <Card title="Authorize & Sign" className="mt-3.5">
        <ESignPanel
          documentKey="funds"
          documentLabel={data.scope ? `Fund Statement — ${data.scope.clientName}` : "Fund Statement"}
          reportTargetId={REPORT_TARGET_ID}
          scopeQuery={clientId ? { client: clientId } : undefined}
        />
      </Card>
    </div>
  );
}