"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  ipsDownloadURL,
  ipsPreviewURL,
  publishIPS,
  setIPSRules,
  uploadIPS,
} from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { AssetClass, FundView, IPSDocument, IPSRulePayload } from "@/lib/types";

/**
 * The policy register. A draft can be edited freely; once published it is
 * what every new portfolio is validated against, and the version it replaces
 * is retired rather than deleted.
 */

type IPSScope = "FIRM" | "FUND" | "PORTFOLIO";

/** What a policy version bands, named rather than coded. */
function scopeLabel(policy: IPSDocument, funds: FundView[]): string {
  if (policy.scope === "FUND") {
    const fund = funds.find((row) => row.id === policy.fund_id);
    return fund ? `bands ${fund.code}` : "bands one fund";
  }
  if (policy.scope === "PORTFOLIO") return "bands one portfolio";
  return "bands all asset classes";
}

const STATUS_TONES: Record<string, PillTone> = {
  DRAFT: "blue",
  PUBLISHED: "green",
  RETIRED: "grey",
};

export function IPSRegister({
  policies,
  classes,
  funds,
}: {
  policies: IPSDocument[];
  classes: AssetClass[];
  funds: FundView[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<IPSDocument | null>(null);
  const [publishing, setPublishing] = useState<IPSDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.ipsWrite);
  const canPublish = can(PERMISSIONS.ipsPublish);

  const columns: Column<IPSDocument>[] = [
    {
      header: "Policy",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.title}</span>
          <div className="muted">
            v{row.version} · {scopeLabel(row, funds)}
          </div>
        </>
      ),
    },
    {
      header: "Status",
      cell: (row) => <Pill tone={STATUS_TONES[row.status] ?? "grey"}>{row.status}</Pill>,
    },
    { header: "Effective from", cell: (row) => formatDate(row.effective_from) },
    { header: "Bands", cell: (row) => `${row.rules?.length ?? 0} classes` },
    { header: "What changed", cell: (row) => row.change_summary || "—" },
    {
      header: "Document",
      cell: (row) =>
        row.document_id ? (
          <span className="flex gap-2">
            <Link href={ipsPreviewURL(row.id)} target="_blank">
              Preview
            </Link>
            <Link href={ipsDownloadURL(row.id)} target="_blank">
              Download
            </Link>
          </span>
        ) : (
          <span className="muted">None</span>
        ),
    },
    {
      header: "",
      align: "right",
      cell: (row) => (
        <span className="flex gap-2 justify-end">
          {canWrite && row.status === "DRAFT" ? (
            <button type="button" className="btn-secondary" onClick={() => setEditing(row)}>
              Set bands
            </button>
          ) : null}
          {canPublish && row.status === "DRAFT" ? (
            <button type="button" className="btn-primary" onClick={() => setPublishing(row)}>
              Publish
            </button>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <>
      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        title="Policy register"
        action={
          canWrite ? (
            <button type="button" className="btn-primary" onClick={() => setUploading(true)}>
              ＋ File a policy
            </button>
          ) : null
        }
      >
        <DataTable
          columns={columns}
          rows={policies}
          rowKey={(row) => row.id}
          empty="No policy filed yet. Upload the signed statement to start a draft."
        />
      </Card>

      {uploading ? (
        <UploadDialog
          funds={funds}
          onClose={() => setUploading(false)}
          onDone={(text) => {
            setUploading(false);
            setMessage(text);
            setError(null);
            router.refresh();
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}

      {editing ? (
        <BandsDialog
          policy={editing}
          classes={classes}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setMessage(text);
            setError(null);
            router.refresh();
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}

      {publishing ? (
        <PublishDialog
          policy={publishing}
          onClose={() => setPublishing(null)}
          onDone={(text) => {
            setPublishing(null);
            setMessage(text);
            setError(null);
            router.refresh();
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}
    </>
  );
}

function UploadDialog({
  funds,
  onClose,
  onDone,
  onFailed,
}: {
  funds: FundView[];
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<IPSScope>("FIRM");
  const [portfolioID, setPortfolioID] = useState("");
  const [fundID, setFundID] = useState(funds[0]?.id ?? "");
  const [summary, setSummary] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!file) return onFailed("Choose the signed policy document");
    if (!title.trim()) return onFailed("Give the policy a title");
    if (scope === "FUND" && !fundID) return onFailed("Choose the fund this policy bands");
    setSaving(true);
    try {
      const policy = await uploadIPS(file, {
        scope,
        portfolio_id: scope === "PORTFOLIO" ? portfolioID.trim() : undefined,
        fund_id: scope === "FUND" ? fundID : undefined,
        title: title.trim(),
        change_summary: summary.trim() || undefined,
      });
      onDone(`${policy.title} filed as draft v${policy.version}. Set its bands next.`);
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The policy could not be filed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="File a policy"
      description="The document is filed as a new draft version. It starts from the bands of the version it supersedes, so an editor amends what is in force rather than starting blank."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Filing…" : "File as draft"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Title" full>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Investment Policy Statement 2026"
          />
        </Field>
        <Field
          label="What it bands"
          hint={
            scope === "FIRM"
              ? "Every asset class in the investment universe."
              : scope === "FUND"
                ? "Publishing it puts its bands in force on that fund."
                : "One portfolio's own allocation."
          }
        >
          <Select value={scope} onChange={(event) => setScope(event.target.value as IPSScope)}>
            <option value="FIRM">All asset classes</option>
            <option value="FUND">One fund</option>
            <option value="PORTFOLIO">One portfolio</option>
          </Select>
        </Field>
        {scope === "FUND" ? (
          <Field label="Fund">
            <Select value={fundID} onChange={(event) => setFundID(event.target.value)}>
              {funds.length === 0 ? <option value="">No funds yet</option> : null}
              {funds.map((fund) => (
                <option key={fund.id} value={fund.id}>
                  {fund.code} — {fund.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {scope === "PORTFOLIO" ? (
          <Field label="Portfolio id">
            <Input value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)} />
          </Field>
        ) : null}
        <Field label="Signed document" full>
          <input
            type="file"
            className="input"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="What changed" full>
          <Textarea
            rows={2}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Sukuk ceiling raised to 60% following the Board review."
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}

function BandsDialog({
  policy,
  classes,
  onClose,
  onDone,
  onFailed,
}: {
  policy: IPSDocument;
  classes: AssetClass[];
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [rules, setRules] = useState<IPSRulePayload[]>(() =>
    classes.map((assetClass) => {
      const existing = policy.rules?.find((rule) => rule.asset_class_id === assetClass.id);
      return {
        asset_class_code: assetClass.code,
        min_allocation_pct: existing?.min_allocation_pct ?? assetClass.min_allocation_pct,
        max_allocation_pct: existing?.max_allocation_pct ?? assetClass.max_allocation_pct,
        strategic_target_pct: existing?.strategic_target_pct ?? assetClass.strategic_target_pct,
      };
    }),
  );
  const [saving, setSaving] = useState(false);

  function patch(code: string, field: keyof IPSRulePayload, value: string) {
    setRules((rows) =>
      rows.map((row) =>
        row.asset_class_code === code ? { ...row, [field]: Number(value) || 0 } : row,
      ),
    );
  }

  const targetTotal =
    Math.round(rules.reduce((sum, rule) => sum + rule.strategic_target_pct, 0) * 100) / 100;

  async function submit() {
    setSaving(true);
    try {
      await setIPSRules(policy.id, rules);
      onDone(`Bands saved on ${policy.title} v${policy.version}.`);
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The bands could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Bands for ${policy.title} v${policy.version}`}
      description="Each class gets a minimum, a strategic target and a maximum. An allocation is refused outside these bands; drifting from the target is only a warning."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Saving…" : "Save bands"}
          </button>
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Asset class</th>
              <th className="text-right">Minimum</th>
              <th className="text-right">Target</th>
              <th className="text-right">Maximum</th>
            </tr>
          </thead>
          <tbody>
            {classes.map((assetClass) => {
              const rule = rules.find((row) => row.asset_class_code === assetClass.code);
              if (!rule) return null;
              return (
                <tr key={assetClass.id}>
                  <td>
                    <span className="font-semibold">{assetClass.name}</span>
                    <div className="muted">{assetClass.code}</div>
                  </td>
                  {(
                    [
                      ["min_allocation_pct", "minimum"],
                      ["strategic_target_pct", "target"],
                      ["max_allocation_pct", "maximum"],
                    ] as const
                  ).map(([field, label]) => (
                    <td key={field} className="text-right">
                      <Input
                        inputMode="decimal"
                        aria-label={`${assetClass.name} ${label}`}
                        value={String(rule[field])}
                        onChange={(event) => patch(assetClass.code, field, event.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
            <tr>
              <td className="font-semibold">Targets total</td>
              <td />
              <td className="text-right">
                <Pill tone={Math.abs(targetTotal - 100) < 0.01 ? "green" : "amber"}>
                  {targetTotal}%
                </Pill>
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function PublishDialog({
  policy,
  onClose,
  onDone,
  onFailed,
}: {
  policy: IPSDocument;
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [effectiveFrom, setEffectiveFrom] = useState(policy.effective_from ?? "");
  const [summary, setSummary] = useState(policy.change_summary ?? "");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      await publishIPS(policy.id, {
        effective_from: effectiveFrom || undefined,
        change_summary: summary.trim() || undefined,
      });
      onDone(`${policy.title} v${policy.version} is in force.`);
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The policy could not be published");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Publish ${policy.title} v${policy.version}`}
      description="The version it supersedes is retired. No existing portfolio is rewritten: each keeps the version it was built on and is prompted to re-align."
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
      <FormGrid>
        <Field label="Effective from" hint="Defaults to today when left blank.">
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </Field>
        <Field label="What changed" full>
          <Textarea rows={2} value={summary} onChange={(event) => setSummary(event.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}
