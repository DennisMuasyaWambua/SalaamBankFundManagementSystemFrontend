import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { RecordConflictModal } from "@/components/governance/record-conflict-modal";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { ConflictOfInterest, ConflictsOverview } from "@/lib/types";
import { ConflictsTable } from "./conflicts-table";

export const metadata: Metadata = { title: "Conflicts of Interest | Salaam Fund Management" };

/**
 * The conflicts of interest register — Conduct of Business Regs 2011, reg 12.
 *
 * The regulation asks for three things, and the headline figures are the two
 * ways a register fails them: entries with no measure recorded, and measures
 * never disclosed to the party they affect. A register that only counted
 * entries would look healthy while satisfying none of reg 12.
 */
export default async function ConflictsPage() {
  const [conflicts, overview] = await Promise.all([
    getFromBackend<ConflictOfInterest[]>(BACKEND_ROUTES.conflicts.list),
    getFromBackend<ConflictsOverview>(BACKEND_ROUTES.conflicts.overview),
  ]);

  if (conflicts.forbidden) {
    return (
      <>
        <PageHeader
          title="Conflicts of Interest"
          description="The register required by Conduct of Business reg 12."
        />
        <ApiErrorPanel error={conflicts.error} forbidden />
      </>
    );
  }

  const counts = overview.data;

  return (
    <>
      <PageHeader
        title="Conflicts of Interest"
        description="Reg 12 asks for three separate things: conflicts identified, documented with how each is managed, and disclosed to whoever they affect. An entry here moves through those three as its own states, so the register can show which have actually happened."
        actions={<DataSourceNote live endpoint="GET /api/conflicts" />}
      />

      <ApiErrorPanel error={conflicts.error} />

      {counts ? (
        <Grid cols={4}>
          <KpiCard
            label="Live entries"
            value={counts.identified + counts.mitigated + counts.disclosed}
            hint={`${counts.total} on the register, ${counts.closed} closed`}
          />
          <KpiCard
            label="No measure recorded"
            value={counts.awaiting_mitigation}
            tone={counts.awaiting_mitigation > 0 ? "negative" : "positive"}
            hint="Identified but not yet managed"
          />
          <KpiCard
            label="Not disclosed"
            value={counts.awaiting_disclosure}
            tone={counts.awaiting_disclosure > 0 ? "negative" : "positive"}
            hint="Managed but the affected party has not been told"
          />
          <KpiCard
            label="Reviews overdue"
            value={counts.reviews_overdue}
            tone={counts.reviews_overdue > 0 ? "negative" : "positive"}
            hint={`Reviewed every ${counts.review_interval_days} days`}
          />
        </Grid>
      ) : null}

      <Card title="Register" className="mt-3.5" action={<RecordConflictModal />}>
        <ConflictsTable conflicts={conflicts.data ?? []} />
      </Card>
    </>
  );
}
