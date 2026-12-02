"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import {
  getJournal,
  postTransaction,
  rejectTransaction,
  reverseTransaction,
  submitTransaction,
} from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useMakerChecker } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import type { JournalView } from "@/lib/types";

const CATEGORY_LABEL: Record<string, string> = {
  receipt: "Receipt",
  investment: "Investment",
  proceeds: "Proceeds / profit",
  fee: "Fee",
  withdrawal: "Withdrawal",
  transfer: "Transfer",
  opening: "Opening balance",
  alloc: "Allocated to client",
};

type Mode = "view" | "reject" | "reverse";

/**
 * One journal as the template's journal view shows it: every line with its
 * account, client, portfolio and category, in the journal's own currency and
 * in USD, the warnings raised for the checker, and the audit trail. The
 * actions offered are exactly those the journal's state allows — approve or
 * reject a pending one, submit a draft, reverse a posted one — and the
 * service enforces each again regardless.
 */
export function JournalDetailModal({
  journalId,
  onClose,
  onChanged,
  onEdit,
  initialMode = "view",
}: {
  journalId: string | null;
  onClose: () => void;
  onChanged: () => void;
  /** Opens the maker's edit form for a draft or pending journal. */
  onEdit?: (journal: JournalView) => void;
  initialMode?: Mode;
}) {
  const { can, user } = useAuth();
  const canPost = can(PERMISSIONS.accountingPost);
  const canWrite = can(PERMISSIONS.accountingWrite);
  const makerChecker = useMakerChecker();

  const [journal, setJournal] = useState<JournalView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [reason, setReason] = useState("");
  const [reversalDate, setReversalDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Bumped after every action, so the journal is read again as it now stands.
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!journalId) return;
    let live = true;
    getJournal(journalId)
      .then((view) => {
        if (!live) return;
        setJournal(view);
        setLoadError(null);
      })
      .catch((cause) => {
        if (live) setLoadError(cause instanceof ApiError ? cause.message : "The journal could not be loaded");
      });
    return () => {
      live = false;
    };
  }, [journalId, revision]);

  async function act(action: () => Promise<unknown>, failure: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
      onChanged();
      setMode("view");
      setReason("");
      setRevision((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : failure);
    } finally {
      setBusy(false);
    }
  }

  if (!journalId) return null;

  const own = journal?.maker_id === user.id;
  const status = journal?.status ?? "";
  const reversalOpen =
    journal?.reversal && journal.reversal.status !== "REJECTED" && journal.reversal.status !== "REVERSED";
  const canApprove = status === "PENDING" && canPost && (!makerChecker || !own);
  const canReject = (status === "PENDING" || status === "DRAFT") && (own || canPost);
  const canSubmit = status === "DRAFT" && canWrite;
  const canEdit = (status === "PENDING" || status === "DRAFT") && own && canWrite && !!onEdit;
  const canReverse =
    status === "POSTED" && !journal?.reversal_of_id && !reversalOpen && (canWrite || canPost);

  const lines = journal?.journal_lines ?? [];
  const sum = (pick: (line: (typeof lines)[number]) => number) =>
    lines.reduce((total, line) => total + (pick(line) || 0), 0);

  const footer =
    journal && mode === "view" ? (
      <>
        {canEdit ? (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => onEdit?.(journal)}>
            Edit
          </button>
        ) : null}
        {canReject ? (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => setMode("reject")}>
            {own && !canPost ? "Withdraw" : "Reject"}
          </button>
        ) : null}
        {canReverse ? (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => setMode("reverse")}>
            Reverse
          </button>
        ) : null}
        {canSubmit ? (
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => act(() => submitTransaction(journal.id), "Could not submit the journal")}
          >
            {makerChecker ? "Submit for approval" : "Submit and post"}
          </button>
        ) : null}
        {status === "PENDING" ? (
          <button
            type="button"
            className="btn-primary"
            disabled={!canApprove || busy}
            title={
              !canPost
                ? `Requires the ${PERMISSIONS.accountingPost} permission`
                : makerChecker && own
                  ? "You prepared this journal, so a different person must approve it"
                  : undefined
            }
            onClick={() => act(() => postTransaction(journal.id), "Could not post the journal")}
          >
            {busy ? "Posting…" : "Approve & post"}
          </button>
        ) : null}
      </>
    ) : journal && mode === "reject" ? (
      <>
        <button type="button" className="btn-secondary" onClick={() => setMode("view")}>
          Back
        </button>
        <button
          type="button"
          className="btn-danger"
          disabled={busy || !reason.trim()}
          onClick={() => act(() => rejectTransaction(journal.id, reason.trim()), "Could not reject the journal")}
        >
          {busy ? "Rejecting…" : "Reject journal"}
        </button>
      </>
    ) : journal && mode === "reverse" ? (
      <>
        <button type="button" className="btn-secondary" onClick={() => setMode("view")}>
          Back
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || !reason.trim()}
          onClick={() =>
            act(
              () => reverseTransaction(journal.id, reason.trim(), reversalDate || undefined),
              "Could not reverse the journal",
            )
          }
        >
          {busy ? "Reversing…" : makerChecker ? "Raise reversal for approval" : "Reverse and post"}
        </button>
      </>
    ) : null;

  return (
    <Modal
      open
      onClose={onClose}
      size="wide"
      title={journal ? `Journal ${journal.reference}` : "Journal"}
      description={
        journal
          ? `${journal.txn_type.replace(/_/g, " ").toLowerCase()} · ${formatDate(journal.txn_date)} · ${journal.currency}${
              journal.currency !== "USD" ? ` @ ${journal.fx_rate}` : ""
            }`
          : undefined
      }
      footer={footer}
    >
      <FormError message={loadError} />
      {journal ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 mb-3">
            <Detail label="Status">
              <StatusPill status={journal.status} />
              {journal.is_opening ? (
                <span className="ml-2">
                  <Pill tone="blue">Opening balance</Pill>
                </span>
              ) : null}
            </Detail>
            <Detail label="Narration">{journal.narration || "—"}</Detail>
            <Detail label="Posting date">{formatDate(journal.txn_date)}</Detail>
            <Detail label="Entered on">{formatDateTime(journal.created_at)}</Detail>
            <Detail label="Prepared by">{journal.maker_name || "—"}</Detail>
            <Detail label="Approved / posted">
              {journal.checker_name || "—"}
              {journal.posted_at ? ` · ${formatDateTime(journal.posted_at)}` : ""}
            </Detail>
            {journal.client_name ? <Detail label="Client">{journal.client_name}</Detail> : null}
            {journal.portfolio_name ? <Detail label="Portfolio">{journal.portfolio_name}</Detail> : null}
            {journal.reversal_of_id ? <Detail label="Reverses">{journal.reverses_reference || "—"}</Detail> : null}
            {journal.reversal ? (
              <Detail label="Reversal">
                {journal.reversal.reference} · <StatusPill status={journal.reversal.status} />
              </Detail>
            ) : null}
            {journal.status === "REJECTED" ? (
              <Detail label="Rejected">
                {journal.rejection_reason || "—"}
                {journal.rejected_at ? ` · ${formatDateTime(journal.rejected_at)}` : ""}
              </Detail>
            ) : null}
          </div>

          {journal.exceptions && journal.exceptions.length > 0 ? (
            <div className="rounded-lg border border-[#f0d9a8] bg-[#fff8e8] px-3 py-2 mb-3">
              <b>Flagged for the checker</b>
              <ul className="m-0 mt-1 pl-4">
                {journal.exceptions.map((exception) => (
                  <li key={exception}>{exception}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="overflow-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Client</th>
                  <th>Portfolio</th>
                  <th>Category</th>
                  <th className="text-right">Debit ({journal.currency})</th>
                  <th className="text-right">Credit ({journal.currency})</th>
                  <th className="text-right">Dr USD</th>
                  <th className="text-right">Cr USD</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={`${line.account}-${index}`}>
                    <td>
                      {line.account} · {line.account_name}
                      {line.narrative ? <div className="muted">{line.narrative}</div> : null}
                    </td>
                    <td>{line.client_name || "—"}</td>
                    <td>{line.portfolio_name || "—"}</td>
                    <td>{line.category ? CATEGORY_LABEL[line.category] ?? line.category : "—"}</td>
                    <td className="text-right">{line.debit ? formatNumber(line.debit) : ""}</td>
                    <td className="text-right">{line.credit ? formatNumber(line.credit) : ""}</td>
                    <td className="text-right">{line.base_debit ? formatNumber(line.base_debit) : ""}</td>
                    <td className="text-right">{line.base_credit ? formatNumber(line.base_credit) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={4}>Total</th>
                  <th className="text-right">{formatNumber(sum((line) => line.debit))}</th>
                  <th className="text-right">{formatNumber(sum((line) => line.credit))}</th>
                  <th className="text-right">{formatNumber(sum((line) => line.base_debit))}</th>
                  <th className="text-right">{formatNumber(sum((line) => line.base_credit))}</th>
                </tr>
              </tfoot>
            </table>
          </div>

          {mode === "reject" ? (
            <div className="mt-4">
              <Field label="Reason" hint="The journal stays on record with no accounting effect.">
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} />
              </Field>
            </div>
          ) : null}
          {mode === "reverse" ? (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Reason" full>
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} />
              </Field>
              <Field label="Reversal date" hint="Blank: today, or the original's date if that is later.">
                <Input type="date" value={reversalDate} onChange={(event) => setReversalDate(event.target.value)} />
              </Field>
              <p className="muted m-0 sm:col-span-2">
                Posts an equal and opposite journal. The original stays on record and shows as reversed
                once the reversal posts.
              </p>
            </div>
          ) : null}
          <FormError message={error} />

          <h3 className="mt-5 mb-2 text-sm font-semibold">Audit trail</h3>
          {journal.audit.length > 0 ? (
            <table className="w-full">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {journal.audit.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDateTime(entry.created_at)}</td>
                    <td>{entry.user_name}</td>
                    <td>{entry.action}</td>
                    <td>{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted m-0">Nothing recorded yet.</p>
          )}
        </>
      ) : !loadError ? (
        <p className="muted">Loading…</p>
      ) : null}
    </Modal>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1">
      <span className="muted">{label}</span>
      <b className="text-right">{children}</b>
    </div>
  );
}
