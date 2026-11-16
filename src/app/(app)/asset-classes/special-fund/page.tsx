import type { Metadata } from "next";
import Link from "next/link";
import { SpecialFundWorkspace } from "@/app/(app)/special-fund/special-fund-workspace";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Special Fund | Salaam Fund Management" };

/**
 * The Special Fund segment of the investment universe.
 *
 * A static route deliberately placed beside [slug], the same way Cash Control
 * is. Special Fund *is* a class on the asset-class register — its code makes
 * this very slug — so without this the universe's own link would land on the
 * generic placement blotter every other class gets. That blotter cannot say
 * what a special fund is actually worth: profit here is declared by the fund
 * manager against the whole holding one month at a time, and the custodian
 * charges on the value it declares, so the holding only reads correctly as a
 * monthly schedule. Next resolves a static segment ahead of the dynamic one,
 * so the register's own link lands here instead.
 *
 * The same workspace is served at /special-fund. This is the address the
 * universe links to; that one is the standalone page.
 */
export default function SpecialFundSegmentPage() {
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
            <Link className="btn-secondary no-underline" href="/asset-classes">
              ← Investment universe
            </Link>
          </>
        }
      />
      <SpecialFundWorkspace />
    </>
  );
}
