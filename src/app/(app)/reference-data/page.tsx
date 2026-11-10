import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { ReferenceDataWorkspace } from "@/components/market-data/reference-data-workspace";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AssetClassRegister, BusinessCalendar } from "@/lib/types";

export const metadata: Metadata = { title: "Reference Data & Calendars | Salaam Fund Management" };

/**
 * Holidays and settlement cycles — the business calendar everything dated
 * ahead of time reads off: a contract note's next-trading-day deadline
 * (CoB reg 14), a settlement date, and the day lock's own business-day
 * arithmetic. Fully built on the backend since Phase 1
 * (services/business_calendar.go) but never had a screen to manage it from;
 * Securities & Issuers has only ever shown it read-only.
 *
 * Custodians are on Portfolios already. Counterparties, banks and brokers
 * are not a register yet — see docs/GAP_ANALYSIS.md §3.15 — so there is
 * nothing to show for them here.
 */
export default async function ReferenceDataPage() {
  // The register endpoint answers with an object — { asset_classes,
  // feasibility } — not a bare array. Typing it as an array type-checks
  // (getFromBackend's generic is an unchecked `as T` over JSON.parse) and
  // then throws at runtime on the first array method, which in a server
  // component is a bare 500 with no error boundary to catch it.
  const [calendar, register] = await Promise.all([
    getFromBackend<BusinessCalendar>(BACKEND_ROUTES.calendars.detail("KE")),
    getFromBackend<AssetClassRegister>(BACKEND_ROUTES.assetClasses.list),
  ]);

  if (calendar.forbidden) {
    return (
      <>
        <PageHeader
          title="Reference Data & Calendars"
          description="Holidays and settlement cycles the rest of the system dates itself against."
        />
        <ApiErrorPanel error={calendar.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Reference Data & Calendars"
        description="Holidays and settlement cycles the rest of the system dates itself against: next-trading-day deadlines, settlement dates, and the day lock's own business-day arithmetic."
        actions={<DataSourceNote live endpoint="GET /api/calendars/KE" />}
      />

      <ApiErrorPanel error={calendar.error} />
      <ApiErrorPanel error={register.error} />

      {calendar.data ? (
        <ReferenceDataWorkspace
          calendar={calendar.data}
          assetClasses={(register.data?.asset_classes ?? []).filter(
            (assetClass) => assetClass.active,
          )}
        />
      ) : null}
    </>
  );
}
