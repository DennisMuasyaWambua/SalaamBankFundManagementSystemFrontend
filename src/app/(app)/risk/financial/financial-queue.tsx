"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { startFinancialRisk } from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh } from "@/lib/format";
import type { FinancialQueueRow } from "@/lib/types";

const STATE_TONES: Record<string, PillTone> = {
  NONE: "grey",
  DRAFT: "blue",
  AWAITING_REVIEW: "amber",
  REJECTED: "red",
  EXCEEDED: "amber",
  EXPIRING: "amber",
  EXPIRED: "red",
  BLOCKED: "red",
  CURRENT: "green",
};

const STATE_LABELS: Record<string, string> = {
  NONE: "Not assessed",
  DRAFT: "Being prepared",
  AWAITING_REVIEW: "With the reviewer",
  REJECTED: "Returned for correction",
  EXCEEDED: "Outgrown by the placement",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  BLOCKED: "Unsatisfactory",
  CURRENT: "Current",
};

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

const TABS = [
  { value: "all", label: "All" },
  { value: "NONE", label: "Not assessed" },
  { value: "DRAFT", label: "Being prepared" },
  { value: "AWAITING_REVIEW", label: "With the reviewer" },
  { value: "EXCEEDED", label: "Outgrown" },
  { value: "EXPIRED", label: "Expired" },
  { value: "BLOCKED", label: "Unsatisfactory" },
];

export function FinancialQueue({ rows }: { rows: FinancialQueueRow[] }) {
  const router = useRouter();
  const { can } = useAuth();
  const [tab, setTab] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<FinancialQueueRow | null>(null);

  const canAssess = can(PERMISSIONS.financialRiskAssess);

  const filtered = useMemo(
    () => (tab === "all" ? rows : rows.filter((row) => row.state === tab)),
    [rows, tab],
  );

  const totals = useMemo(
    () => ({
      unassessed: rows.filter((row) => row.state === "NONE").length,
      awaiting: rows.filter((row) => row.state === "AWAITING_REVIEW").length,
      exceeded: rows.filter((row) => row.exceeded).length,
      blocked: rows.filter((row) => row.state === "BLOCKED").length,
    }),
    [rows],
  );

  const columns: Column<FinancialQueueRow>[] = [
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
      header: "Assessment",
      cell: (row) => (
        <Pill tone={STATE_TONES[row.state] ?? "grey"}>{STATE_LABELS[row.state] ?? row.state}</Pill>
      ),
    },
    { header: "Result", cell: (row) => row.result || <span className="muted">—</span> },
    {
      header: "Financial rating",
      cell: (row) => (
        <Pill tone={RATING_TONES[row.financial_risk_rating] ?? "grey"}>
          {row.financial_risk_rating}
        </Pill>
      ),
    },
    {
      header: "Assessed capacity",
      align: "right",
      cell: (row) => (row.assessed_capacity ? formatKsh(row.assessed_capacity) : "—"),
    },
    {
      header: "Placed",
      align: "right",
      cell: (row) => (
        <>
          {row.placement_total ? formatKsh(row.placement_total) : "—"}
          {row.exceeded ? <div className="muted">Above the assessed capacity</div> : null}
        </>
      ),
    },
    { header: "Valid until", cell: (row) => (row.valid_until ? formatDate(row.valid_until) : "—") },
    {
      header: "",
      align: "right",
      cell: (row) =>
        row.assessment_id ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => router.push(`/risk/financial/${row.assessment_id}`)}
          >
            Open
          </button>
        ) : canAssess ? (
          <button type="button" className="btn-secondary" onClick={() => setStarting(row)}>
            Start assessment
          </button>
        ) : null,
    },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Never assessed"
          value={totals.unassessed}
          tone={totals.unassessed ? "negative" : "neutral"}
          hint="No assessment prepared for the client"
        />
        <KpiCard
          label="With the Finance Manager"
          value={totals.awaiting}
          hint="Submitted and awaiting review"
        />
        <KpiCard
          label="Outgrown by a placement"
          value={totals.exceeded}
          tone={totals.exceeded ? "negative" : "neutral"}
          hint="A newer, larger placement needs a fresh assessment"
        />
        <KpiCard
          label="Unsatisfactory"
          value={totals.blocked}
          tone={totals.blocked ? "negative" : "neutral"}
          hint="A critical check failed"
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
            if (row.assessment_id) router.push(`/risk/financial/${row.assessment_id}`);
          }}
        />
      </Card>

      {starting ? (
        <StartDialog
          row={starting}
          onClose={() => setStarting(null)}
          onFailed={(cause, fallback) =>
            setError(cause instanceof ApiError ? cause.message : fallback)
          }
        />
      ) : null}
    </>
  );
}

function StartDialog({
  row,
  onClose,
  onFailed,
}: {
  row: FinancialQueueRow;
  onClose: () => void;
  onFailed: (cause: unknown, fallback: string) => void;
}) {
  const router = useRouter();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [placement, setPlacement] = useState(row.placement_total ? String(row.placement_total) : "");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const view = await startFinancialRisk(row.client_id, {
        period_from: from || undefined,
        period_to: to || undefined,
        placement_amount_ref: placement ? Number(placement) : undefined,
      });
      router.push(`/risk/financial/${view.id}`);
    } catch (cause) {
      onFailed(cause, `An assessment could not be started for ${row.client_name}`);
      setSaving(false);
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Assess ${row.client_name}`}
      description="The period is the financial year the accounts cover. The placement is what the client intends to place, which is what the capacity ratios are measured against."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Opening…" : "Open the assessment"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Period from">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="Period to">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <Field label="Placement being assessed" full hint="In shillings.">
          <AmountInput
            value={placement}
            onChange={(event) => setPlacement(event.target.value)}
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
