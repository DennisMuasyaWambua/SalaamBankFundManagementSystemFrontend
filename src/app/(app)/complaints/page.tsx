import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { LogComplaintModal } from "@/components/governance/log-complaint-modal";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Complaint, ComplaintsOverview } from "@/lib/types";
import { ComplaintsTable } from "./complaints-table";

export const metadata: Metadata = { title: "Complaints | Salaam Fund Management" };

/**
 * The complaints register — Conduct of Business Regs 2011, reg 16.
 *
 * The three figures that matter are not counts of complaints but counts of
 * obligations the firm is behind on: complainants owed an update, and files
 * old enough that the CMA must be told. Those lead the screen, because a
 * register read as a list is a register nobody acts on.
 */
export default async function ComplaintsPage() {
  const [complaints, overview] = await Promise.all([
    getFromBackend<Complaint[]>(BACKEND_ROUTES.complaints.list),
    getFromBackend<ComplaintsOverview>(BACKEND_ROUTES.complaints.overview),
  ]);

  if (complaints.forbidden) {
    return (
      <>
        <PageHeader
          title="Complaints"
          description="The complaints register required by Conduct of Business reg 16."
        />
        <ApiErrorPanel error={complaints.error} forbidden />
      </>
    );
  }

  const counts = overview.data;
  const rows = complaints.data ?? [];

  return (
    <>
      <PageHeader
        title="Complaints"
        description={
          counts
            ? `Every complainant is updated at least every ${counts.update_interval_days} days, and any complaint unresolved after ${counts.escalation_days} days is reported to the CMA within ${counts.notify_hours} hours. Both intervals are limits on the risk appetite register, not settings in code.`
            : "The complaints register required by Conduct of Business reg 16."
        }
        actions={<DataSourceNote live endpoint="GET /api/complaints" />}
      />

      <ApiErrorPanel error={complaints.error} />

      {counts ? (
        <Grid cols={4}>
          <KpiCard label="Open" value={counts.open} hint={`${counts.total} on the register`} />
          <KpiCard
            label="Updates overdue"
            value={counts.updates_overdue}
            tone={counts.updates_overdue > 0 ? "negative" : "positive"}
            hint={`Reg 16: every ${counts.update_interval_days} days`}
          />
          <KpiCard
            label="Reportable to the CMA"
            value={counts.awaiting_cma_report}
            tone={counts.awaiting_cma_report > 0 ? "negative" : "positive"}
            hint={`Unresolved past ${counts.escalation_days} days`}
          />
          <KpiCard
            label="Reported to date"
            value={counts.reported_to_cma}
            hint={`${counts.resolved} resolved, ${counts.closed} closed`}
          />
        </Grid>
      ) : null}

      <Card title="Register" className="mt-3.5" action={<LogComplaintModal />}>
        <ComplaintsTable complaints={rows} />
      </Card>
    </>
  );
}
