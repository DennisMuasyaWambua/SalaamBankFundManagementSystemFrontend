import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { CreateCMAReportModal } from "@/components/reports/create-cma-report-modal";
import { CMAReturnsCalendarCard } from "@/components/reports/cma-returns-calendar";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { CMAReport, CMAReturnsCalendar } from "@/lib/types";
import { CMAReportsTable } from "./cma-reports-table";

export const metadata: Metadata = { title: "CMA Returns | Salaam Fund Management" };

/**
 * Every return the Licensing Regulations 2025 (reg 40) list: when each is
 * due, who owns it, and whether it has gone — then, below it, the one
 * return this system files in full.
 *
 * Capital Adequacy is SIBK's own corporate financial statements and the
 * three capital-adequacy checks the regulator reads off them — a different
 * ledger from the client/fund investment chart of accounts the rest of this
 * app tracks, which is why most of a period's figures are entered by hand
 * rather than pulled from it. The other five returns reg 40 lists —
 * management accounts, the portfolio report, and the quarterly, half-yearly
 * and annual returns — have no filing screen of their own yet
 * (docs/GAP_ANALYSIS.md §3.17), so the calendar above tracks only that each
 * is owed, by when, by whom, and whether it has gone.
 */
export default async function CMAReportsPage() {
  const [reports, calendar] = await Promise.all([
    getFromBackend<CMAReport[]>(BACKEND_ROUTES.cma.list),
    getFromBackend<CMAReturnsCalendar>(BACKEND_ROUTES.cma.calendar()),
  ]);

  if (reports.forbidden) {
    return (
      <>
        <PageHeader title="CMA Returns" description="Every return the regulator requires, and when each is due." />
        <ApiErrorPanel error={reports.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="CMA Returns"
        description="Every return the Capital Markets Authority requires, when each is due, and who owns getting it filed."
        actions={<DataSourceNote live endpoint="GET /api/reports/cma/calendar" />}
      />

      <ApiErrorPanel error={calendar.error} />
      {calendar.data ? <CMAReturnsCalendarCard calendar={calendar.data} /> : null}

      <ApiErrorPanel error={reports.error} />

      <Card
        className="mt-3.5"
        title="Capital Adequacy — periods on file"
        action={<CreateCMAReportModal />}
      >
        <p className="muted mt-0">
          Finance opens a draft, the system fills in every figure it can state from the ledger, and
          whoever approves it cannot be whoever prepared it.
        </p>
        <CMAReportsTable reports={reports.data ?? []} />
      </Card>
    </>
  );
}
