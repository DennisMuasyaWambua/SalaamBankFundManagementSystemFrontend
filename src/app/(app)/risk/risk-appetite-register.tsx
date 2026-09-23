"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import {
  Field,
  FormError,
  FormGrid,
  FormSuccess,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  publishRiskAppetite,
  startRiskAppetiteDraft,
  updateRiskLimit,
} from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type {
  RiskAppetiteCategory,
  RiskAppetiteLimit,
  RiskAppetiteVersion,
  RiskAppetiteView,
  RiskLimitStatus,
} from "@/lib/types";

/**
 * The register, read as published and edited as a draft.
 *
 * A limit is more than a number: its operator, unit and basis are fixed by
 * the code that reads it, so only the figure, the early warning, the owner
 * and the monitoring frequency can be edited — and only within the guard the
 * statement set, which is why every row shows the range it may move in.
 */

const STATUS_TONES: Record<string, PillTone> = {
  WITHIN: "green",
  EARLY_WARNING: "amber",
  BREACH: "red",
};

const CATEGORY_LABELS: Record<string, string> = {
  CLIENT_ONBOARDING: "Client onboarding",
  CREDIT: "Credit and counterparty",
  MARKET: "Market",
  LIQUIDITY: "Liquidity",
  OPERATIONAL: "Operational",
  COMPLIANCE: "Regulatory compliance",
  AML: "AML / CFT",
  IT_CYBER: "IT and cyber",
  REPUTATION: "Reputation",
  FRAUD: "Fraud",
  STRATEGIC: "Strategic",
};

/** How a limit reads in prose: "at most 5%", "at least 110%", "exactly 0". */
function describeLimit(limit: RiskAppetiteLimit): string {
  if (limit.value === null || limit.value === undefined) return "Not set";
  const figure = formatLimitValue(limit.value, limit.unit);
  switch (limit.operator) {
    case "LTE":
      return `at most ${figure}`;
    case "GTE":
      return `at least ${figure}`;
    case "EQ":
      return `exactly ${figure}`;
    default:
      return figure;
  }
}

function formatLimitValue(value: number, unit?: string): string {
  const trimmed = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
  switch (unit) {
    case "PERCENT":
      return `${trimmed}%`;
    case "CURRENCY":
      return `KSh ${value.toLocaleString("en-KE")}`;
    case "HOURS":
      return `${trimmed} hours`;
    case "DAYS":
      return `${trimmed} days`;
    case "COUNT":
      return trimmed;
    default:
      return trimmed;
  }
}

function guardRange(limit: RiskAppetiteLimit): string | null {
  const { guard_min: min, guard_max: max, unit } = limit;
  if (min === null && max === null) return null;
  if (min !== null && max !== null) {
    return `${formatLimitValue(min, unit)} – ${formatLimitValue(max, unit)}`;
  }
  if (min !== null) return `no lower than ${formatLimitValue(min, unit)}`;
  return `no higher than ${formatLimitValue(max as number, unit)}`;
}

export function RiskAppetiteRegister({
  published,
  measured,
  versions,
  openDraft,
}: {
  published: RiskAppetiteView | null;
  measured: RiskLimitStatus[];
  versions: RiskAppetiteVersion[];
  openDraft: RiskAppetiteView | null;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canEdit = can(PERMISSIONS.riskAppetiteWrite);
  const canPublish = can(PERMISSIONS.riskAppetitePublish);
  const draft = openDraft;
  const view = editing && draft ? draft : published;

  const status = useMemo(() => {
    const byCode = new Map<string, RiskLimitStatus>();
    measured.forEach((row) => byCode.set(row.code, row));
    return byCode;
  }, [measured]);

  const totals = useMemo(
    () => ({
      limits: measured.length,
      enforced: measured.filter((row) => row.enforced).length,
      warnings: measured.filter((row) => row.status === "EARLY_WARNING").length,
      breaches: measured.filter((row) => row.status === "BREACH").length,
    }),
    [measured],
  );

  async function openDraftVersion() {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      await startRiskAppetiteDraft();
      setEditing(true);
      setMessage("A draft is open. Changes here do not affect the published figures until it is published.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The draft could not be opened");
    } finally {
      setBusy(false);
    }
  }

  if (!published && !draft) {
    return (
      <Card title="No risk appetite version">
        <p className="muted">
          The register seeds itself from the Risk Appetite Statement when the service starts. If
          this stays empty, the seed has not run.
        </p>
      </Card>
    );
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Limits in the register"
          value={totals.limits}
          hint={`${totals.enforced} enforced by the platform`}
        />
        <KpiCard
          label="Early warnings"
          value={totals.warnings}
          tone={totals.warnings ? "negative" : "neutral"}
          hint="Approaching the limit"
        />
        <KpiCard
          label="Breaches"
          value={totals.breaches}
          tone={totals.breaches ? "negative" : "neutral"}
          hint="Outside appetite today"
        />
        <KpiCard
          label="Version in force"
          value={published ? `v${published.version}` : "—"}
          hint={
            published?.board_approval_ref
              ? `Board ${published.board_approval_ref} · ${formatDate(published.board_approved_on)}`
              : "Awaiting Board approval"
          }
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        title={
          editing && draft
            ? `Draft version ${draft.version} — not yet in force`
            : `Version ${published?.version ?? "—"} — in force${
                published?.effective_from ? ` from ${formatDate(published.effective_from)}` : ""
              }`
        }
        action={
          <div className="flex gap-2 flex-wrap">
            {draft ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditing((was) => !was)}
              >
                {editing ? "Show the published version" : `Open draft v${draft.version}`}
              </button>
            ) : null}
            {canEdit && !draft ? (
              <button type="button" className="btn-secondary" onClick={openDraftVersion} disabled={busy}>
                {busy ? "Opening…" : "Start a draft"}
              </button>
            ) : null}
            {canPublish && draft ? (
              <button type="button" className="btn-primary" onClick={() => setPublishing(true)}>
                Publish draft
              </button>
            ) : null}
          </div>
        }
      >
        <p className="muted mb-3">
          {view?.overall_appetite
            ? `Overall appetite: ${view.overall_appetite}. `
            : ""}
          {editing && draft
            ? "Editing the draft. Every figure stays within the guard range the statement set; a zero-tolerance limit cannot be raised without an Administrator and a note."
            : "These are the figures the gates read right now."}
        </p>

        {(view?.categories ?? []).map((category) => (
          <CategoryBlock
            key={category.category}
            category={category}
            status={status}
            editable={editing && Boolean(draft) && canEdit}
            onSaved={(text) => {
              setMessage(text);
              setError(null);
              router.refresh();
            }}
            onError={(text) => {
              setError(text);
              setMessage(null);
            }}
          />
        ))}
      </Card>

      <Card title="Version history">
        <DataTable
          columns={versionColumns}
          rows={versions}
          rowKey={(row) => row.id}
          empty="No versions recorded."
        />
      </Card>

      {publishing && draft ? (
        <PublishDialog
          draft={draft}
          onClose={() => setPublishing(false)}
          onPublished={() => {
            setPublishing(false);
            setEditing(false);
            setMessage(`Version ${draft.version} is now in force. Every gate reads it from here on.`);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

const versionColumns: Column<RiskAppetiteVersion>[] = [
  { header: "Version", cell: (row) => `v${row.version}` },
  {
    header: "Status",
    cell: (row) => (
      <Pill tone={row.status === "PUBLISHED" ? "green" : row.status === "DRAFT" ? "blue" : "grey"}>
        {row.status}
      </Pill>
    ),
  },
  { header: "Effective from", cell: (row) => formatDate(row.effective_from) },
  {
    header: "Board approval",
    cell: (row) =>
      row.board_approval_ref
        ? `${row.board_approval_ref} · ${formatDate(row.board_approved_on)}`
        : "—",
  },
  { header: "Overall appetite", cell: (row) => row.overall_appetite || "—" },
  { header: "What changed", cell: (row) => row.change_summary || "—" },
];

function CategoryBlock({
  category,
  status,
  editable,
  onSaved,
  onError,
}: {
  category: RiskAppetiteCategory;
  status: Map<string, RiskLimitStatus>;
  editable: boolean;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  return (
    <div className="mb-6">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h4 className="font-semibold">
          {CATEGORY_LABELS[category.category] ?? category.category}
        </h4>
        {category.appetite_level ? (
          <span className="muted">Appetite: {category.appetite_level}</span>
        ) : null}
      </div>
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Limit</th>
              <th>Basis</th>
              <th className="text-right">Set at</th>
              <th className="text-right">Early warning</th>
              <th className="text-right">Measured</th>
              <th>Owner</th>
              <th>Read by</th>
              {editable ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {category.limits.map((limit) => (
              <LimitRow
                key={limit.id}
                limit={limit}
                measured={status.get(limit.code) ?? null}
                editable={editable}
                onSaved={onSaved}
                onError={onError}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LimitRow({
  limit,
  measured,
  editable,
  onSaved,
  onError,
}: {
  limit: RiskAppetiteLimit;
  measured: RiskLimitStatus | null;
  editable: boolean;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [value, setValue] = useState(limit.value === null ? "" : String(limit.value));
  const [warning, setWarning] = useState(
    limit.early_warning_value === null ? "" : String(limit.early_warning_value),
  );
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const guard = guardRange(limit);

  async function save() {
    setSaving(true);
    try {
      await updateRiskLimit(limit.id, {
        value: value.trim() === "" ? null : Number(value),
        early_warning_value: warning.trim() === "" ? null : Number(warning),
        notes: note.trim() || undefined,
      });
      onSaved(`${limit.name} saved on the draft.`);
      setNote("");
    } catch (cause) {
      onError(cause instanceof ApiError ? cause.message : `${limit.name} could not be saved`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr>
      <td>
        <span className="font-semibold">{limit.name}</span>
        <div className="muted">
          <code>{limit.code}</code>
          {limit.enforced ? " · enforced" : " · monitored"}
          {limit.source_clause ? ` · ${limit.source_clause}` : ""}
        </div>
        {limit.notes ? <div className="muted">{limit.notes}</div> : null}
      </td>
      <td className="muted">{limit.basis || "—"}</td>
      <td className="text-right">
        {editable ? (
          <>
            <Input
              value={value}
              inputMode="decimal"
              onChange={(event) => setValue(event.target.value)}
              aria-label={`${limit.name} limit`}
            />
            {guard ? <div className="muted">Allowed: {guard}</div> : null}
          </>
        ) : (
          describeLimit(limit)
        )}
      </td>
      <td className="text-right">
        {editable ? (
          <Input
            value={warning}
            inputMode="decimal"
            onChange={(event) => setWarning(event.target.value)}
            aria-label={`${limit.name} early warning`}
          />
        ) : limit.early_warning_value === null ? (
          "—"
        ) : (
          formatLimitValue(limit.early_warning_value, limit.unit)
        )}
      </td>
      <td className="text-right">
        {measured && measured.measured_value !== null ? (
          <>
            <Pill tone={STATUS_TONES[measured.status] ?? "grey"}>
              {formatLimitValue(measured.measured_value, limit.unit)}
            </Pill>
            <div className="muted">{formatDate(measured.measured_on)}</div>
          </>
        ) : (
          <span className="muted">Not measured</span>
        )}
      </td>
      <td className="muted">{limit.owner_role || "—"}</td>
      <td className="muted">{limit.used_by || "—"}</td>
      {editable ? (
        <td>
          <Textarea
            rows={2}
            placeholder="Why it changed"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-label={`${limit.name} note`}
          />
          <button type="button" className="btn-secondary mt-1" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </td>
      ) : null}
    </tr>
  );
}

function PublishDialog({
  draft,
  onClose,
  onPublished,
}: {
  draft: RiskAppetiteView;
  onClose: () => void;
  onPublished: () => void;
}) {
  const [boardRef, setBoardRef] = useState(draft.board_approval_ref ?? "");
  const [approvedOn, setApprovedOn] = useState(draft.board_approved_on ?? "");
  const [effectiveFrom, setEffectiveFrom] = useState(draft.effective_from ?? "");
  const [summary, setSummary] = useState(draft.change_summary ?? "");
  const [appetite, setAppetite] = useState(draft.overall_appetite ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError(null);
    setSaving(true);
    try {
      await publishRiskAppetite(draft.id, {
        board_approval_ref: boardRef.trim(),
        board_approved_on: approvedOn,
        effective_from: effectiveFrom || undefined,
        change_summary: summary.trim() || undefined,
        overall_appetite: appetite.trim() || undefined,
      });
      onPublished();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The version could not be published");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Publish version ${draft.version}`}
      description="A material change to the risk appetite needs formal Board approval, so the minute reference and the date it was approved are both required. Publishing retires the version in force; nothing already decided is rewritten."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Publishing…" : "Publish"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <FormGrid>
        <Field label="Board approval reference">
          <Input
            value={boardRef}
            onChange={(event) => setBoardRef(event.target.value)}
            placeholder="BRD/2026/014"
          />
        </Field>
        <Field label="Approved on">
          <Input
            type="date"
            value={approvedOn}
            onChange={(event) => setApprovedOn(event.target.value)}
          />
        </Field>
        <Field label="Effective from" hint="Defaults to today when left blank.">
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </Field>
        <Field label="Overall appetite">
          <Select value={appetite} onChange={(event) => setAppetite(event.target.value)}>
            <option value="">Unchanged</option>
            <option>Conservative</option>
            <option>Moderate</option>
            <option>Balanced</option>
          </Select>
        </Field>
        <Field label="What changed" full>
          <Textarea
            rows={3}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Single counterparty limit raised from 20% to 25% following the Board review."
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
