"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { startScreening } from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh } from "@/lib/format";
import type { ScreeningQueueRow } from "@/lib/types";

/**
 * Where every client stands on compliance screening. The states are ordered
 * by what needs doing: a blocked or expired file first, a cleared and current
 * one last.
 */

const STATE_TONES: Record<string, PillTone> = {
  NONE: "grey",
  IN_PROGRESS: "blue",
  NEEDS_DECISION: "amber",
  EXPIRING: "amber",
  STALE: "amber",
  EXPIRED: "red",
  BLOCKED: "red",
  CURRENT: "green",
};

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

const STATE_LABELS: Record<string, string> = {
  NONE: "Not screened",
  IN_PROGRESS: "Being recorded",
  NEEDS_DECISION: "Awaiting a decision",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  STALE: "Directors changed",
  BLOCKED: "Blocked",
  CURRENT: "Current",
};

const TABS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All" },
  { value: "NONE", label: "Not screened" },
  { value: "IN_PROGRESS", label: "Being recorded" },
  { value: "NEEDS_DECISION", label: "Awaiting a decision" },
  { value: "EXPIRING", label: "Expiring" },
  { value: "EXPIRED", label: "Expired" },
  { value: "BLOCKED", label: "Blocked" },
];

export function ComplianceQueue({ rows }: { rows: ScreeningQueueRow[] }) {
  const router = useRouter();
  const { can } = useAuth();
  const [tab, setTab] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  const canScreen = can(PERMISSIONS.complianceRiskScreen);

  const filtered = useMemo(
    () => (tab === "all" ? rows : rows.filter((row) => row.state === tab)),
    [rows, tab],
  );

  const totals = useMemo(
    () => ({
      unscreened: rows.filter((row) => row.state === "NONE").length,
      awaiting: rows.filter((row) => row.state === "NEEDS_DECISION" || row.state === "IN_PROGRESS")
        .length,
      lapsing: rows.filter((row) => row.state === "EXPIRING" || row.state === "EXPIRED").length,
      blocked: rows.filter((row) => row.state === "BLOCKED").length,
    }),
    [rows],
  );

  async function begin(row: ScreeningQueueRow) {
    setError(null);
    setStarting(row.client_id);
    try {
      const view = await startScreening(row.client_id);
      router.push(`/risk/compliance/${view.id}`);
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : `A screening could not be started for ${row.client_name}`,
      );
      setStarting(null);
    }
  }

  const columns: Column<ScreeningQueueRow>[] = [
    {
      header: "Client",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.client_name}</span>
          <div className="muted">
            {row.client_type.toLowerCase()} ·{" "}
            {row.onboarding_source === "HARD_COPY" ? "historical file" : "onboarded here"}
          </div>
        </>
      ),
    },
    {
      header: "Screening",
      cell: (row) => (
        <>
          <Pill tone={STATE_TONES[row.state] ?? "grey"}>
            {STATE_LABELS[row.state] ?? row.state}
          </Pill>
          {row.stale ? <div className="muted">Directors changed since the case was run</div> : null}
        </>
      ),
    },
    {
      header: "Outcome",
      cell: (row) =>
        row.outcome ? (
          <>
            <span className="font-semibold">{row.outcome}</span>
            <div className="muted">
              score {row.score}
              {row.decision ? ` · ${row.decision.toLowerCase()}` : ""}
            </div>
          </>
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      header: "Compliance rating",
      cell: (row) => (
        <Pill tone={RATING_TONES[row.compliance_risk_rating] ?? "grey"}>
          {row.compliance_risk_rating}
        </Pill>
      ),
    },
    {
      header: "Valid until",
      cell: (row) => (row.valid_until ? formatDate(row.valid_until) : "—"),
    },
    {
      header: "Placed",
      align: "right",
      cell: (row) => (row.placement_total ? formatKsh(row.placement_total) : "—"),
    },
    {
      header: "",
      align: "right",
      cell: (row) =>
        row.screening_id ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => router.push(`/risk/compliance/${row.screening_id}`)}
          >
            Open
          </button>
        ) : canScreen ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => begin(row)}
            disabled={starting === row.client_id}
          >
            {starting === row.client_id ? "Starting…" : "Start screening"}
          </button>
        ) : null,
    },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Never screened"
          value={totals.unscreened}
          tone={totals.unscreened ? "negative" : "neutral"}
          hint="No case recorded for the client"
        />
        <KpiCard
          label="Awaiting the officer"
          value={totals.awaiting}
          hint="Being recorded, or recorded and undecided"
        />
        <KpiCard
          label="Expiring or expired"
          value={totals.lapsing}
          tone={totals.lapsing ? "negative" : "neutral"}
          hint="Needs re-screening in the portal"
        />
        <KpiCard
          label="Blocked"
          value={totals.blocked}
          tone={totals.blocked ? "negative" : "neutral"}
          hint="Confirmed match or declined"
        />
      </Grid>

      <FormError message={error} />

      <Card>
        <div className="flex gap-1 border-b border-line mb-4 overflow-x-auto">
          {TABS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="tab-btn whitespace-nowrap"
              data-active={tab === option.value}
              onClick={() => setTab(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.client_id}
          empty="No clients in this state."
          onRowClick={(row) => {
            if (row.screening_id) router.push(`/risk/compliance/${row.screening_id}`);
          }}
        />
      </Card>
    </>
  );
}
