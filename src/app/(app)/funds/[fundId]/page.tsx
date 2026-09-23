import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type {
  AssetClassRegister,
  ClientSummary,
  FundHoldingsReport,
  FundValuation,
  FundView,
} from "@/lib/types";
import { FundDetail } from "./fund-detail";

export const metadata: Metadata = { title: "Fund | Salaam Fund Management" };

export default async function FundPage({ params }: { params: Promise<{ fundId: string }> }) {
  const { fundId } = await params;
  const [fund, valuations, report, classes, clients] = await Promise.all([
    getFromBackend<FundView>(BACKEND_ROUTES.funds.detail(fundId)),
    getFromBackend<FundValuation[]>(BACKEND_ROUTES.funds.valuations(fundId)),
    getFromBackend<FundHoldingsReport>(BACKEND_ROUTES.funds.holdingsReport(fundId)),
    getFromBackend<AssetClassRegister>(BACKEND_ROUTES.assetClasses.list),
    getFromBackend<ClientSummary[]>(BACKEND_ROUTES.clients.list),
  ]);

  if (!fund.data) {
    return (
      <>
        <PageHeader title="Fund" description="The fund register." />
        <ApiErrorPanel error={fund.error} forbidden={fund.forbidden} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`${fund.data.code} — ${fund.data.name}`}
        description="What the fund holds, who participates in it, and the holdings report as at the last valuation. A holding earns a profit rate; nothing here bears interest."
        actions={<DataSourceNote live endpoint={`GET /api/funds/${fundId}`} />}
      />
      <ApiErrorPanel error={fund.error} />
      <FundDetail
        fund={fund.data}
        valuations={valuations.data ?? []}
        report={report.data}
        classes={classes.data?.asset_classes ?? []}
        clients={clients.data ?? []}
      />
    </>
  );
}
