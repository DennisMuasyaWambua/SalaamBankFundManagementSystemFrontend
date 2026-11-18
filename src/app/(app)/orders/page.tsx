import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { OrderSummary } from "@/lib/types";
import { OrdersBlotter } from "./orders-blotter";

export const metadata: Metadata = { title: "Orders & Execution | Salaam Fund Management" };

export default async function OrdersPage() {
  const { data, error, forbidden } = await getFromBackend<OrderSummary[]>(
    BACKEND_ROUTES.orders.list,
  );

  if (forbidden) {
    return (
      <>
        <PageHeader title="Orders & Execution" description="Execution blotter." />
        <ApiErrorPanel error={error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Orders & Execution"
        description="Every asset class is executed from here. The capture form asks for that class's own terms — a sukuk's issuer and clean price, a placement's bank, a facility's repayment schedule — and all of them land on this one blotter. What each class has placed is reported in the investment universe."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/orders" />
            <OrderCaptureModal label="＋ Create Order" />
          </>
        }
      />

      <Card>
        <ApiErrorPanel error={error} />
        <OrdersBlotter orders={data ?? []} />
      </Card>
    </>
  );
}
