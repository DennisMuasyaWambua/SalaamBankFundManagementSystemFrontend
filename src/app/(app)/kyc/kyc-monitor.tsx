"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, FormSuccess } from "@/components/ui/form";
import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { runKycSweep } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import { KYC_APPROVAL_THRESHOLD, type KycAlert, type KycMonitorRow } from "@/lib/types";

/**
 * KYC monitoring: every client's file scored against the checklist, the
 * documents that are missing, expiring or expired, and the alerts the daily
 * sweep has raised. Clicking a row opens the client's file.
 */

type StatusTab = "all" | "INCOMPLETE" | "EXPIRED" | "COMPLETE";
type SourceTab = "all" | "NEW" | "HARD_COPY";

const STATUS_TABS: Array<{ value: StatusTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "INCOMPLETE", label: "Incomplete" },
  { value: "EXPIRED", label: "Expired documents" },
  { value: "COMPLETE", label: "Complete" },
];

const SOURCE_TABS: Array<{ value: SourceTab; label: string }> = [
  { value: "all", label: "All sources" },
  { value: "NEW", label: "Onboarded here" },
  { value: "HARD_COPY", label: "Pre-existing (hard-copy)" },
];

const STATUS_TONES: Record<string, PillTone> = {
  COMPLETE: "green",
  INCOMPLETE: "amber",
  EXPIRED: "red",
};
const ALERT_TONES: Record<string, PillTone> = {
  MISSING: "amber",
  EXPIRING: "amber",
  EXPIRED: "red",
};

const columns: Column<KycMonitorRow>[] = [
  {
    header: "Client",
    cell: (row) => (
      <>
        <span className="font-semibold">{row.client_name}</span>
        <div className="muted">
          {row.client_type.toLowerCase()} ·{" "}
          {row.onboarding_source === "HARD_COPY"
            ? `hard-copy file ${row.legacy_file_reference || ""}`.trim()
            : "onboarded here"}
        </div>
      </>
    ),
  },
  { header: "Decision", cell: (row) => <StatusPill status={row.onboarding_status} /> },
  {
    header: "KYC",
    align: "right",
    cell: (row) => (
      <Pill tone={STATUS_TONES[row.status] ?? "grey"}>
        {`${Math.round(row.score)}% · ${row.met}/${row.total}`}
      </Pill>
    ),
  },
  { header: "Missing", align: "right", cell: (row) => row.missing || "—" },
  { header: "Expiring", align: "right", cell: (row) => row.expiring || "—" },
  { header: "Expired", align: "right", cell: (row) => row.expired || "—" },
  {
    header: "Outstanding",
    cell: (row) =>
      row.outstanding.length ? (
        <span title={row.outstanding.join(", ")}>
          {row.outstanding.slice(0, 3).join(", ")}
          {row.outstanding.length > 3 ? ` +${row.outstanding.length - 3} more` : ""}
        </span>
      ) : (
        <span className="muted">Nothing</span>
      ),
  },
  {
    header: "Alerts",
    cell: (row) =>
      row.open_alerts > 0 ? (
        <span
          title={row.last_alert_at ? `Last raised ${formatDate(row.last_alert_at)}` : undefined}
        >
          <Pill tone="red">{`${row.open_alerts} open`}</Pill>
        </span>
      ) : (
        <span className="muted">None</span>
      ),
  },
  { header: "Officer", cell: (row) => row.account_officer_name || "—" },
];

export function KycMonitor({ rows, alerts }: { rows: KycMonitorRow[]; alerts: KycAlert[] }) {
  const router = useRouter();
  const { can } = useAuth();
  const [status, setStatus] = useState<StatusTab>("all");
  const [source, setSource] = useState<SourceTab>("all");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (status === "all" || row.status === status) &&
          (source === "all" || row.onboarding_source === source),
      ),
    [rows, status, source],
  );

  const totals = useMemo(
    () => ({
      complete: rows.filter((row) => row.status === "COMPLETE").length,
      incomplete: rows.filter((row) => row.status === "INCOMPLETE").length,
      expired: rows.filter((row) => row.status === "EXPIRED").length,
      expiring: rows.reduce((sum, row) => sum + row.expiring, 0),
      alerts: rows.reduce((sum, row) => sum + row.open_alerts, 0),
    }),
    [rows],
  );

  async function sweep() {
    setError(null);
    setMessage(null);
    setRunning(true);
    try {
      const summary = await runKycSweep();
      setMessage(
        `Checked ${summary.clients_checked} client${summary.clients_checked === 1 ? "" : "s"}: ${summary.alerts_raised} alert${summary.alerts_raised === 1 ? "" : "s"} raised, ${summary.alerts_resolved} resolved, ${summary.emails_sent} email${summary.emails_sent === 1 ? "" : "s"} sent.`,
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The sweep could not be run");
    } finally {
      setRunning(false);
    }
  }

  const canRun = can(PERMISSIONS.clientsVerifyKYC);

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Files complete"
          value={totals.complete}
          tone="positive"
          hint={`At or above ${KYC_APPROVAL_THRESHOLD}%`}
        />
        <KpiCard
          label="Files incomplete"
          value={totals.incomplete}
          tone={totals.incomplete ? "negative" : "neutral"}
          hint="Below the approval threshold"
        />
        <KpiCard
          label="Expired documents"
          value={totals.expired}
          tone={totals.expired ? "negative" : "neutral"}
          hint={`${totals.expiring} expiring within 30 days`}
        />
        <KpiCard
          label="Open alerts"
          value={totals.alerts}
          tone={totals.alerts ? "negative" : "neutral"}
          hint="Account officers are emailed as alerts are raised"
        />
      </Grid>

      <Card
        className="mt-3.5"
        title="Client files"
        action={
          <button
            type="button"
            className="btn-secondary"
            disabled={!canRun || running}
            title={
              canRun
                ? "Score every file now and raise or resolve alerts"
                : `Requires the ${PERMISSIONS.clientsVerifyKYC} permission`
            }
            onClick={sweep}
          >
            {running ? "Checking…" : "Run check now"}
          </button>
        }
      >
        <FormSuccess message={message} />
        <FormError message={error} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-line mb-4">
          <div className="flex gap-1 overflow-x-auto">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                className="tab-btn whitespace-nowrap"
                data-active={tab.value === status}
                onClick={() => setStatus(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 overflow-x-auto">
            {SOURCE_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                className="tab-btn whitespace-nowrap"
                data-active={tab.value === source}
                onClick={() => setSource(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.client_id}
          onRowClick={(row) => router.push(`/clients/${row.client_id}`)}
          empty="No client files match."
        />
      </Card>

      <Card className="mt-3.5" title={`Open alerts (${alerts.length})`}>
        {alerts.length === 0 ? (
          <p className="muted m-0">
            Nothing outstanding. The sweep runs daily and whenever you run a check.
          </p>
        ) : (
          <ul className="list-none m-0 p-0 divide-y divide-line">
            {alerts.map((alert) => (
              <li
                key={alert.id}
                className="py-2 flex items-center gap-2 flex-wrap cursor-pointer"
                onClick={() => router.push(`/clients/${alert.client_id}`)}
              >
                <Pill tone={ALERT_TONES[alert.kind] ?? "grey"}>{alert.kind.toLowerCase()}</Pill>
                <span>{alert.message}</span>
                <span className="muted ml-auto">
                  {formatDate(alert.created_at)}
                  {alert.notified_at ? " · officer emailed" : " · not yet emailed"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
