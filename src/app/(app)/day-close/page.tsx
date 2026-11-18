import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { DayLock, DayReopenRequest } from "@/lib/types";
import { DayCloseWorkspace } from "./day-close-workspace";

export const metadata: Metadata = { title: "Day Close | Salaam Fund Management" };

/**
 * What makes a day's figures final.
 *
 * Everything the platform produces can still move while a day is open — a
 * price gets corrected, a trade gets reversed, a valuation gets re-run. That
 * is right until a client statement or a CMA return has gone out on those
 * figures, and wrong afterwards. The lock is the line between the two: after
 * it, a backdated write is refused by the database itself, not merely
 * discouraged.
 *
 * A lock is earned rather than taken. Ten gates are evaluated and every
 * attempt is kept — what was outstanding on the third try and dealt with by
 * the fourth is the record of the day having been closed properly.
 */
export default async function DayClosePage() {
  const [calendar, reopenRequests] = await Promise.all([
    getFromBackend<DayLock[]>(BACKEND_ROUTES.dayClose.calendar),
    getFromBackend<DayReopenRequest[]>(BACKEND_ROUTES.dayClose.reopenRequests),
  ]);

  if (calendar.forbidden) {
    return (
      <>
        <PageHeader title="Day Close" description="What makes a day's figures final." />
        <ApiErrorPanel error={calendar.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Day Close"
        description="A day is locked only when it earns it: every portfolio valued on prices inside their window, the book proved out against the bank, every rule failure looked at, and the trial balance at zero. After the lock, a posting dated on or before that day is refused by the database — which is what makes the figures publishable."
        actions={<DataSourceNote live endpoint="POST /api/day-close/{date}/preflight" />}
      />

      <ApiErrorPanel error={calendar.error} />

      <DayCloseWorkspace
        calendar={calendar.data ?? []}
        reopenRequests={reopenRequests.data ?? []}
      />
    </>
  );
}
