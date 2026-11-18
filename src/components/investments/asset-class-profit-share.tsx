"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  approveAssetClassProfitShare,
  listAssetClassProfitShares,
  proposeAssetClassProfitShare,
  rejectAssetClassProfitShare,
} from "@/lib/api/funds";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatPercent } from "@/lib/format";
import type { AssetClassProfitShare } from "@/lib/types";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthInWords(period: string): string {
  const [year, month] = period.split("-");
  return `${MONTH_NAMES[Number(month) - 1] ?? month} ${year}`;
}

/** The current month, as YYYY-MM — what a new proposal defaults to taking
 *  effect from, which is the ordinary case: a change agreed now. */
function thisMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The asset class's default client/firm split — proposed by one user,
 * approved by another, dated from the month it starts applying.
 *
 * Shown only for the classes this split actually feeds into (Fixed Deposit
 * and Private Credit): the mechanism will take a proposal for any registered
 * class, but reads it only where a profit schedule exists to apply it to.
 */
export function AssetClassProfitShareCard({ assetClass }: { assetClass: string }) {
  const { user, can } = useAuth();
  const canWrite = can(PERMISSIONS.assetClassesWrite);

  const [history, setHistory] = useState<AssetClassProfitShare[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(() => {
    listAssetClassProfitShares(assetClass)
      .then(setHistory)
      .catch((cause) => setError(cause instanceof ApiError ? cause.message : "Could not load"));
  }, [assetClass]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <Card title="Profit share" className="mt-3.5">{error}</Card>;
  if (!history) return null;

  const pending = history.find((row) => row.status === "PENDING");
  const current = [...history]
    .filter((row) => row.status === "APPROVED" && row.effective_from <= thisMonth())
    .sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];

  const onChanged = (text: string) => {
    setMessage(text);
    setShowForm(false);
    load();
  };

  return (
    <Card
      className="mt-3.5"
      title="Default profit share"
      action={
        canWrite && !pending ? (
          <button type="button" className="btn-secondary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? "Cancel" : "Propose a change"}
          </button>
        ) : null
      }
    >
      <p className="mt-0">
        {current ? (
          <>
            Placements in {assetClass} divide their profit{" "}
            <b>{formatPercent(current.client_share_pct, 0)}</b> to the client and{" "}
            <b>{formatPercent(100 - current.client_share_pct, 0)}</b> to SIBK, since{" "}
            {monthInWords(current.effective_from)} — unless a placement states a split of its own.
          </>
        ) : (
          <>
            No class-wide default has been approved for {assetClass} yet. Its placements fall back
            to the firm&rsquo;s own hardcoded default, unless one states a split of its own.
          </>
        )}
      </p>

      {pending ? (
        <PendingProposal
          proposal={pending}
          canDecide={canWrite && pending.proposed_by_user_id !== user.id}
          ownProposal={pending.proposed_by_user_id === user.id}
          onDecided={onChanged}
        />
      ) : null}

      {showForm && !pending ? (
        <ProposeForm assetClass={assetClass} onChanged={onChanged} onClose={() => setShowForm(false)} />
      ) : null}

      <FormSuccess message={message} />

      {history.length > 0 ? (
        <>
          <p className="label mt-4 mb-2">History</p>
          <DataTable
            columns={historyColumns}
            rows={history}
            rowKey={(row) => row.id}
            empty="Nothing proposed yet."
          />
        </>
      ) : null}
    </Card>
  );
}

const historyColumns: Column<AssetClassProfitShare>[] = [
  { header: "From", cell: (row) => monthInWords(row.effective_from) },
  {
    header: "Split",
    cell: (row) => `${formatPercent(row.client_share_pct, 0)} client / ${formatPercent(100 - row.client_share_pct, 0)} SIBK`,
  },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  { header: "Proposed by", cell: (row) => `${row.proposed_by_name} · ${formatDate(row.proposed_at)}` },
  {
    header: "Decided by",
    cell: (row) =>
      row.status === "APPROVED"
        ? `${row.approved_by_name} · ${formatDate(row.approved_at ?? "")}`
        : row.status === "REJECTED"
          ? `${row.rejected_by_name} · ${formatDate(row.rejected_at ?? "")}`
          : "—",
  },
];

function PendingProposal({
  proposal,
  canDecide,
  ownProposal,
  onDecided,
}: {
  proposal: AssetClassProfitShare;
  canDecide: boolean;
  ownProposal: boolean;
  onDecided: (message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setBusy("approve");
    setError(null);
    try {
      await approveAssetClassProfitShare(proposal.id);
      onDecided(
        `Approved: ${formatPercent(proposal.client_share_pct, 0)} to the client from ${monthInWords(proposal.effective_from)}.`,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not approve");
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    setBusy("reject");
    setError(null);
    try {
      await rejectAssetClassProfitShare(proposal.id, reason);
      onDecided("Proposal rejected. The class's current default is unaffected.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not reject");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded border p-3 mb-3.5">
      <FormError message={error} />
      <p className="mt-0">
        <Pill tone="amber">Awaiting approval</Pill>{" "}
        <b>{formatPercent(proposal.client_share_pct, 0)}</b> to the client from{" "}
        {monthInWords(proposal.effective_from)}, proposed by {proposal.proposed_by_name} on{" "}
        {formatDate(proposal.proposed_at)}
        {proposal.notes ? <> — &ldquo;{proposal.notes}&rdquo;</> : null}.
      </p>
      {ownProposal ? (
        <p className="muted">You proposed this change — a different user has to decide it.</p>
      ) : canDecide ? (
        <>
          <Field label="Reason, if rejecting" hint="Optional, but shown on the history below.">
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <div className="flex gap-2">
            <button type="button" className="btn-primary" disabled={busy !== null} onClick={approve}>
              {busy === "approve" ? "Approving…" : "Approve"}
            </button>
            <button type="button" className="btn-secondary" disabled={busy !== null} onClick={reject}>
              {busy === "reject" ? "Rejecting…" : "Reject"}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ProposeForm({
  assetClass,
  onChanged,
  onClose,
}: {
  assetClass: string;
  onChanged: (message: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const [from, setFrom] = useState(thisMonth());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = Number(value);
  const valid =
    value.trim() !== "" && Number.isFinite(next) && next >= 0 && next <= 100 && /^\d{4}-\d{2}$/.test(from);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await proposeAssetClassProfitShare({
        asset_class: assetClass, client_share_pct: next, effective_from: from, notes,
      });
      onChanged(
        `Proposed: ${formatPercent(next, 0)} to the client from ${monthInWords(from)}. ` +
          "A different user needs to approve it before it takes effect.",
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not propose this change");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded border p-3 mb-3.5">
      <FormError message={error} />
      <p className="mt-0">
        <b>Propose a new default.</b> It applies to a placement only where that placement states no
        split of its own, and only from the month named onward — a placement already running keeps
        reading whatever applied when it started.
      </p>
      <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2">
        <Field label="Client share %">
          <Input
            type="number" min={0} max={100} step="0.01"
            value={value} onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <Field label="Effective from" hint="The month the new default starts applying.">
          <Input type="month" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
      </div>
      <Field label="Notes" hint="Optional — why the split is changing.">
        <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <div className="flex gap-2">
        <button type="button" className="btn-primary" disabled={!valid || saving} onClick={save}>
          {saving ? "Proposing…" : "Propose change"}
        </button>
        <button type="button" className="btn-secondary" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
