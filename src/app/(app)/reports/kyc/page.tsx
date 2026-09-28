import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { ESignPanel } from "@/components/sign/esign-panel";
import { ReportLetterhead } from "@/components/reports/report-letterhead";
import { KycStatementView } from "@/components/reports/kyc-statement-view";
import { getKycStatementData } from "@/lib/reports/kyc-statement";

export const metadata: Metadata = { title: "KYC Statement | Salaam Fund Management" };

const REPORT_TARGET_ID = "kyc-report-content";

interface KycReportPageProps {
  searchParams: Promise<{ client?: string }>;
}

export default async function KycReportPage({ searchParams }: KycReportPageProps) {
  const { client: clientId } = await searchParams;
  const data = await getKycStatementData(clientId);

  return (
    <div id="print-area">
      <div className="print-footer">Salaam Investment Bank</div>
      <div id={REPORT_TARGET_ID}>
        <ReportLetterhead
          reportTitle={clientId ? "Salaam Client KYC Statement" : "Salaam KYC Statement"}
        />
        <PageHeader
          title="KYC Statement"
          description={
            data.scope
              ? `Document completeness and verification outcome for ${data.scope.clientName}.`
              : "Document completeness and verification outcome per client, for CMA reporting."
          }
        />
        <KycStatementView data={data} />
      </div>

      <Card title="Authorize & Sign" className="mt-3.5">
        <ESignPanel
          documentKey="kyc"
          documentLabel={data.scope ? `KYC Statement — ${data.scope.clientName}` : "KYC Statement"}
          reportTargetId={REPORT_TARGET_ID}
          scopeQuery={clientId ? { client: clientId } : undefined}
        />
      </Card>
    </div>
  );
}