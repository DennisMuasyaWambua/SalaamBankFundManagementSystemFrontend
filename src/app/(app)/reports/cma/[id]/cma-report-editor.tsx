"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, Input } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { approveCMAReport, cmaReportExportURL, reopenCMAReport, updateCMAReport } from "@/lib/api/cma";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh } from "@/lib/format";
import type { CMAReportLine, CMAReportSection, CMAReportView } from "@/lib/types";

const SECTIONS: { key: CMAReportSection; title: string }[] = [
  { key: "INCOME", title: "Income" },
  { key: "EXPENSE", title: "Expenses" },
  { key: "BELOW_OPERATING", title: "Finance costs, FX and tax" },
  { key: "NON_CURRENT_ASSET", title: "Non-Current Assets" },
  { key: "CURRENT_ASSET", title: "Current Assets" },
  { key: "NON_CURRENT_LIABILITY", title: "Non-Current Liabilities" },
  { key: "CURRENT_LIABILITY", title: "Current Liabilities" },
];

interface WorkingLine extends CMAReportLine {
  _key: string;
}

let nextKey = 0;
function makeKey() {
  nextKey += 1;
  return `new-${nextKey}`;
}

/**
 * Edits one period's lines while it is a draft, shows the figures and
 * disclosures computed from them, and carries it through approval and
 * export. Approval is refused server-side if the signed-in user is also the
 * preparer; the button stays visible either way so the message explains why
 * rather than the option simply vanishing.
 */
export function CMAReportEditor({ report }: { report: CMAReportView }) {
  const router = useRouter();
  const { user, can } = useAuth();
  const isDraft = report.status === "DRAFT";
  const canWrite = can(PERMISSIONS.cmaReportsWrite) && isDraft;
  const canApprove = can(PERMISSIONS.cmaReportsApprove) && isDraft;
  const isPreparer = report.prepared_by_user_id === user.id;

  const [lines, setLines] = useState<WorkingLine[]>(
    report.lines.map((line) => ({ ...line, _key: line.id })),
  );
  const [shareCapital, setShareCapital] = useState(String(report.share_capital));
  const [openingRetained, setOpeningRetained] = useState(String(report.opening_retained_earnings));
  const [approverName, setApproverName] = useState("");
  const [approverTitle, setApproverTitle] = useState("C.E.O");
  const [error, setError] = useState<string | null>(null);
  const [savePending, setSavePending] = useState(false);
  const [approvePending, setApprovePending] = useState(false);
  const [reopenPending, setReopenPending] = useState(false);

  function updateLine(key: string, patch: Partial<WorkingLine>) {
    setLines((current) => current.map((line) => (line._key === key ? { ...line, ...patch } : line)));
  }
  function removeLine(key: string) {
    setLines((current) => current.filter((line) => line._key !== key));
  }
  function addLine(section: CMAReportSection) {
    setLines((current) => [
      ...current,
      { id: makeKey(), _key: makeKey(), report_id: report.id, section, label: "", amount: 0, sort_order: current.length },
    ]);
  }

  async function onSave() {
    setError(null);
    setSavePending(true);
    try {
      await updateCMAReport(report.id, {
        share_capital: Number(shareCapital) || 0,
        opening_retained_earnings: Number(openingRetained) || 0,
        lines: lines
          .filter((line) => line.label.trim() !== "")
          .map((line) => ({ section: line.section, label: line.label, amount: Number(line.amount) || 0 })),
      });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save the report");
    } finally {
      setSavePending(false);
    }
  }

  async function onApprove() {
    setError(null);
    setApprovePending(true);
    try {
      await approveCMAReport(report.id, {
        approved_by_name: approverName || undefined,
        approved_by_title: approverTitle || undefined,
      });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not approve the report");
    } finally {
      setApprovePending(false);
    }
  }

  async function onReopen() {
    setError(null);
    setReopenPending(true);
    try {
      await reopenCMAReport(report.id);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not reopen the report");
    } finally {
      setReopenPending(false);
    }
  }

  const figures = report.figures;
  const canReopen = can(PERMISSIONS.cmaReportsApprove) && !isDraft;

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Net Income /(Loss)" value={formatKsh(figures.net_income)} />
        <KpiCard label="Total Assets" value={formatKsh(figures.total_assets)} />
        <KpiCard label="Total Shareholders' Funds" value={formatKsh(figures.total_shareholders_funds)} />
        <KpiCard
          label="Balance check"
          value={figures.balanced ? "Balanced" : "Out of balance"}
        />
      </Grid>

      <Card
        title="Statement figures"
        className="mt-3.5"
        action={
          <div className="flex gap-2">
            <a
              className="btn-secondary text-xs no-underline inline-block"
              href={cmaReportExportURL(report.id)}
            >
              Export .xlsx
            </a>
            {canWrite && (
              <button type="button" className="btn-primary text-xs" onClick={onSave} disabled={savePending}>
                {savePending ? "Saving…" : "Save draft"}
              </button>
            )}
            {canReopen && (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={onReopen}
                disabled={reopenPending}
                title="Clears the existing sign-off so the period can be corrected and resubmitted."
              >
                {reopenPending ? "Reopening…" : "Reopen for editing"}
              </button>
            )}
          </div>
        }
      >
        <p className="muted mt-0">
          {report.status} — prepared by {report.prepared_by_name} ({report.prepared_by_title})
          {report.approved_by_name
            ? `, approved by ${report.approved_by_name} (${report.approved_by_title}) on ${formatDate(report.approved_at)}`
            : ", not yet approved"}
          {report.prior ? ` — compared against ${formatDate(report.prior.period_end)}` : ""}
        </p>
        {lines.some((line) => line.source === "SYSTEM") && (
          <p className="muted mt-0 mb-3">
            Lines marked <Pill tone="blue">From ledger</Pill> are read from the accounting module
            each time this report is opened or saved — they cannot be typed over, and reappear if
            removed.
          </p>
        )}

        {canWrite && (
          <div className="flex gap-4 mb-3">
            <label className="text-xs flex flex-col gap-1">
              Share Capital
              <Input value={shareCapital} onChange={(e) => setShareCapital(e.target.value)} inputMode="decimal" />
            </label>
            <label className="text-xs flex flex-col gap-1">
              Opening Retained Earnings
              <Input value={openingRetained} onChange={(e) => setOpeningRetained(e.target.value)} inputMode="decimal" />
            </label>
          </div>
        )}

        {SECTIONS.map((section) => (
          <div key={section.key} className="mb-4">
            <h4 className="text-xs font-semibold uppercase text-muted mb-1.5">{section.title}</h4>
            <table className="table">
              <tbody>
                {lines
                  .filter((line) => line.section === section.key)
                  .map((line) => {
                    const isSystem = line.source === "SYSTEM";
                    return (
                      <tr key={line._key}>
                        <td>
                          {canWrite && !isSystem ? (
                            <Input
                              value={line.label}
                              onChange={(e) => updateLine(line._key, { label: e.target.value })}
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1.5">
                              {line.label}
                              {isSystem && (
                                <span title="Read from the ledger on every open and save — this figure cannot be typed over.">
                                  <Pill tone="blue">From ledger</Pill>
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="text-right w-40">
                          {canWrite && !isSystem ? (
                            <Input
                              inputMode="decimal"
                              value={String(line.amount)}
                              onChange={(e) => updateLine(line._key, { amount: Number(e.target.value) || 0 })}
                            />
                          ) : (
                            formatKsh(line.amount)
                          )}
                        </td>
                        {canWrite && (
                          <td className="w-10">
                            {!isSystem && (
                              <button
                                type="button"
                                className="btn-secondary text-xs"
                                onClick={() => removeLine(line._key)}
                              >
                                Remove
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            {canWrite && (
              <button
                type="button"
                className="btn-secondary text-xs mt-1.5"
                onClick={() => addLine(section.key)}
              >
                + Add line
              </button>
            )}
          </div>
        ))}

        <FormError message={error} />
      </Card>

      <Card title="Other disclosures" className="mt-3.5">
        <table className="table">
          <tbody>
            <tr>
              <td>1. Capital Strength — Paid Up Capital</td>
              <td className="text-right">{formatKsh(figures.paid_up_capital)}</td>
            </tr>
            <tr>
              <td>Minimum Capital Required</td>
              <td className="text-right">{formatKsh(figures.minimum_capital_required)}</td>
            </tr>
            <tr>
              <td>(a-b) Excess</td>
              <td className="text-right">{formatKsh(figures.capital_excess)}</td>
            </tr>
            <tr>
              <td>2. Shareholders&rsquo; funds — Total</td>
              <td className="text-right">{formatKsh(figures.total_shareholders_funds)}</td>
            </tr>
            <tr>
              <td>Minimum shareholders&rsquo; funds required</td>
              <td className="text-right">{formatKsh(figures.minimum_shareholders_funds_required)}</td>
            </tr>
            <tr>
              <td>(a-b) Excess</td>
              <td className="text-right">{formatKsh(figures.shareholders_funds_excess)}</td>
            </tr>
            <tr>
              <td>3. Liquidity — Liquid Capital</td>
              <td className="text-right">{formatKsh(figures.liquid_capital)}</td>
            </tr>
            <tr>
              <td>Minimum Liquid Capital Required</td>
              <td className="text-right">{formatKsh(figures.minimum_liquid_capital_required)}</td>
            </tr>
            <tr>
              <td>(a-b) Excess</td>
              <td className="text-right">{formatKsh(figures.liquid_capital_excess)}</td>
            </tr>
          </tbody>
        </table>
      </Card>

      {isDraft && (
        <Card title="Approve this period" className="mt-3.5">
          {isPreparer ? (
            <p className="muted mt-0">
              You prepared this report, so you cannot also approve it — ask the CEO or another
              approver to sign it off.
            </p>
          ) : !can(PERMISSIONS.cmaReportsApprove) ? (
            <p className="muted mt-0">Approving requires the {PERMISSIONS.cmaReportsApprove} permission.</p>
          ) : (
            <div className="flex gap-4 items-end">
              <label className="text-xs flex flex-col gap-1">
                Approved by (name)
                <Input value={approverName} onChange={(e) => setApproverName(e.target.value)} />
              </label>
              <label className="text-xs flex flex-col gap-1">
                Title
                <Input value={approverTitle} onChange={(e) => setApproverTitle(e.target.value)} />
              </label>
              <button type="button" className="btn-primary" onClick={onApprove} disabled={approvePending || !canApprove}>
                {approvePending ? "Approving…" : "Approve"}
              </button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
