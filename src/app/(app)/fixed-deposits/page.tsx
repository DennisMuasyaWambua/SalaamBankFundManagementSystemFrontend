import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AssetClassSummary } from "@/lib/types";
import { FixedDepositRegister } from "./fixed-deposit-register";

export const metadata: Metadata = { title: "Fixed Deposits | Salaam Fund Management" };

/** The class name every fixed-deposit order is captured and reported under. */
const FIXED_DEPOSIT = "Fixed Deposit";

export default async function FixedDepositsPage() {
  const summary = await getFromBackend<AssetClassSummary>(
    BACKEND_ROUTES.orders.assetClassSummary(FIXED_DEPOSIT),
  );

  return (
    <>
      <PageHeader
        title="Fixed Deposits & Placements"
        description="Every Wakala placement on the book, with the profit each earns month by month over its own term — gross profit, the withholding tax, custody fee, VAT and excise that come off it, and the split between client and firm."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/orders/asset-class-summary" />
            <OrderCaptureModal
              label="＋ New Placement"
              title="Fixed Deposit Placement"
              assetClass={FIXED_DEPOSIT}
              lockAssetClass
            />
          </>
        }
      />
      <ApiErrorPanel error={summary.error} forbidden={summary.forbidden} />
      {summary.data ? <FixedDepositRegister summary={summary.data} /> : null}
    </>
  );
}
