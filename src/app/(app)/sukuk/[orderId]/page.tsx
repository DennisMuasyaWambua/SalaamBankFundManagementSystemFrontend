import type { Metadata } from "next";
import Link from "next/link";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { SukukOrderDetail } from "@/lib/types";
import { SukukOrderDetailView } from "./sukuk-order-detail-view";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orderId: string }>;
}): Promise<Metadata> {
  const { orderId } = await params;
  const detail = await getFromBackend<SukukOrderDetail>(BACKEND_ROUTES.orders.sukukDetail(orderId));
  const label = detail.data ? `${detail.data.issuer} · ${detail.data.isin}` : "Sukuk";
  return { title: `${label} | Salaam Fund Management` };
}

/**
 * One sukuk's own detail page, opened from the investment universe: the
 * pricing sheet behind the ticket — clean/dirty split, accrued profit, and
 * the coupon profile going forward — the same breakdown the prototype shows
 * when a sukuk row is opened.
 */
export default async function SukukOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const detail = await getFromBackend<SukukOrderDetail>(BACKEND_ROUTES.orders.sukukDetail(orderId));

  return (
    <>
      <PageHeader
        title={detail.data ? `${detail.data.issuer} · ${detail.data.isin}` : "Sukuk"}
        description="The pricing sheet behind this trade: clean/dirty split, accrued profit, and the coupon profile going forward."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/orders/{orderID}/sukuk" />
            <Link className="btn-secondary no-underline" href="/asset-classes/sukuk">
              ← Sukuk
            </Link>
          </>
        }
      />
      <ApiErrorPanel error={detail.error} forbidden={detail.forbidden} />
      {detail.data ? <SukukOrderDetailView detail={detail.data} /> : null}
    </>
  );
}
