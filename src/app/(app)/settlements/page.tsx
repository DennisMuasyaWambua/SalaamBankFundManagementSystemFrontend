import type { Metadata } from "next";
import { SettlementsWorkspace } from "@/components/investments/settlements-workspace";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { SettlementsView } from "@/lib/types";

export const metadata: Metadata = { title: "Settlements & Contract Notes | Salaam Fund Management" };

/**
 * Conduct of Business reg 14: every executed trade is confirmed to its
 * client, and the confirmation must not be issued later than the end of the
 * next trading day. Its delivery is logged, because the regulation asks for
 * evidence it reached the client rather than only that it was sent.
 *
 * The deadline is a calendar question rather than arithmetic — the next
 * trading day after a Friday trade is Monday, and after a gazetted holiday
 * whatever the calendar says — so both it and the settlement date are
 * worked out on the server against the business calendar
 * (services/contract_notes.go). Nothing on this screen recomputes a date.
 */
export default async function SettlementsPage() {
  const settlements = await getFromBackend<SettlementsView>(BACKEND_ROUTES.settlements.list());

  if (settlements.forbidden) {
    return (
      <>
        <PageHeader
          title="Settlements & Contract Notes"
          description="Trade confirmations, their next-trading-day deadline, and the delivery log."
        />
        <ApiErrorPanel error={settlements.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Settlements & Contract Notes"
        description="Every executed trade confirmed to its client by the end of the next trading day, with delivery logged — and when each trade actually settles."
        actions={<DataSourceNote live endpoint="GET /api/settlements" />}
      />

      <ApiErrorPanel error={settlements.error} />

      {settlements.data ? <SettlementsWorkspace view={settlements.data} /> : null}
    </>
  );
}
