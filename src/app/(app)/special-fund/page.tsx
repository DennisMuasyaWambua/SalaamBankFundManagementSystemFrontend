import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { SpecialFundWorkspace } from "./special-fund-workspace";

export const metadata: Metadata = { title: "Special Fund | Salaam Fund Management" };

/**
 * The special fund register and its monthly schedule.
 *
 * Every other asset class earns against terms the firm itself strikes, so a
 * month's profit follows from the placement. A special fund pays what its
 * manager declares and is worth what its manager values it at, and the
 * custodian charges on that declared value — so both figures are recorded
 * here month by month, and closing a month is what posts it.
 */
export default function SpecialFundPage() {
  return (
    <>
      <PageHeader
        title="Special Fund"
        description="Every special fund holding, and what each month came to: the profit the fund manager declared, the month-end value the custodian charges on, the fee, excise duty and VAT that come off it, and how the remainder divides between the client and SIBK."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/special-fund" />
            <OrderCaptureModal
              label="＋ New Special Fund Investment"
              title="Special Fund Subscription"
              assetClass="Special Fund"
              lockAssetClass
            />
          </>
        }
      />
      <SpecialFundWorkspace />
    </>
  );
}
