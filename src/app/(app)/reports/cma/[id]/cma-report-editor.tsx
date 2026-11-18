"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, Input } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { approveCMAReport, cmaReportExportURL, reopenCMAReport } from "@/lib/api/cma";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatKsh, formatPeriodDate } from "@/lib/format";
import type { CMAReportSection, CMAReportView } from "@/lib/types";

const SECTIONS: { key: CMAReportSection; title: string }[] = [
  { key: "INCOME", title: "Income" },
  { key: "EXPENSE", title: "Expenses" },
  { key: "BELOW_OPERATING", title: "Finance costs, FX and tax" },
  { key: "NON_CURRENT_ASSET", title: "Non-Current Assets" },
  { key: "CURRENT_ASSET", title: "Current Assets" },
  { key: "NON_CURRENT_LIABILITY", title: "Non-Current Liabilities" },
  { key: "CURRENT_LIABILITY", title: "Current Liabilities" },
];

/**
 * One period's return, shown as the system states it and carried through
 * approval and export.
 *
 * Nothing here is editable. Every figure is read from the accounting module
 * (or from the limits register, for paid-up capital) each time the report is
 * opened, and a line this system has no account for reads 0 rather than
 * offering a box to type one into — a regulatory return assembled partly
 * from the ledger and partly from whatever someone entered is not one the
 * ledger can stand behind. There is no update endpoint to call either; see
 * handlers/cma_reports.go.
 *
 * Approval is refused server-side if the signed-in user is also the
 * preparer; the button stays visible either way so the message explains why
 * rather than the option simply vanishing.
 */
export function CMAReportEditor({ report }: { report: CMAReportView }) {
  const router = useRouter();
  const { user, can } = useAuth();
  const isDraft = report.status === "DRAFT";
  const canApprove = can(PERMISSIONS.cmaReportsApprove) && isDraft;
  const isPreparer = report.prepared_by_user_id === user.id;

  const [approverName, setApproverName] = useState("");
  const [approverTitle, setApproverTitle] = useState("C.E.O");
  const [error, setError] = useState<string | null>(null);
  const [approvePending, setApprovePending] = useState(false);
  const [reopenPending, setReopenPending] = useState(false);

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
  const unsourced = report.lines.filter((line) => line.amount === 0).length;

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Net Income /(Loss)" value={formatKsh(figures.net_income)} />
        <KpiCard label="Total Assets" value={formatKsh(figures.total_assets)} />
        <KpiCard label="Total Shareholders' Funds" value={formatKsh(figures.total_shareholders_funds)} />
        <KpiCard label="Balance check" value={figures.balanced ? "Balanced" : "Out of balance"} />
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
            {canReopen && (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={onReopen}
                disabled={reopenPending}
                title="Clears the existing sign-off so the period can be re-read from the ledger and resubmitted."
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
            ? `, approved by ${report.approved_by_name} (${report.approved_by_title}) on ${formatDateTime(report.approved_at)}`
            : ", not yet approved"}
          {report.prior ? ` — compared against ${formatPeriodDate(report.prior.period_end)}` : ""}
        </p>
        <p className="muted mt-0 mb-3">
          Every figure below is <Pill tone="blue">From ledger</Pill> — read from the accounting
          module each time this report is opened, not typed in. A line showing 0 is one this
          system carries no account for{unsourced > 0 ? ` (${unsourced} of them this period)` : ""}
          ; client money held in trust is deliberately never reported as the firm&rsquo;s own.
          {isDraft
            ? " A draft re-reads the books on every open, so posting into the period updates it."
            : " An approved period is signed-off history and no longer re-reads anything."}
        </p>

        <table className="table mb-4">
          <tbody>
            <tr>
              <td>Share Capital</td>
              <td className="text-right w-40">{formatKsh(report.share_capital)}</td>
            </tr>
            <tr>
              <td>
                Opening Retained Earnings
                <span className="muted block text-[10px]">
                  {report.prior
                    ? "What the period before this one closed at"
                    : "No earlier period on file, so the firm opens at zero"}
                </span>
              </td>
              <td className="text-right">{formatKsh(report.opening_retained_earnings)}</td>
            </tr>
          </tbody>
        </table>

        {SECTIONS.map((section) => (
          <div key={section.key} className="mb-4">
            <h4 className="text-xs font-semibold uppercase text-muted mb-1.5">{section.title}</h4>
            <table className="table">
              <tbody>
                {report.lines
                  .filter((line) => line.section === section.key)
                  .map((line) => (
                    <tr key={line.id}>
                      <td className={line.amount === 0 ? "muted" : undefined}>{line.label}</td>
                      <td className={`text-right w-40${line.amount === 0 ? " muted" : ""}`}>
                        {formatKsh(line.amount)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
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
        <p className="muted">
          Paid-up capital is read from the risk-appetite limits register
          (CMA_SHARE_CAPITAL), where Finance maintains it with a full change history, rather
          than being entered on each return. The three minimums come from the same register.
        </p>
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
