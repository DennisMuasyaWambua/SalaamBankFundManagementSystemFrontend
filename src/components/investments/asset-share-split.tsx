"use client";

import { useEffect, useState } from "react";
import { FormError, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  addSpecialFundShareChange,
  addSukukShareChange,
  fetchSpecialFundTerms,
  fetchSukukCouponSchedule,
  removeSpecialFundShareChange,
  removeSukukShareChange,
} from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatPercent } from "@/lib/format";
import type { FixedDepositShareChange } from "@/lib/types";

/**
 * Renegotiating a sukuk holding's or a special fund's own client/bank split
 * — the same dated-change control a fixed deposit's profit schedule and a
 * lease's rent share already offer, reached here instead of from inside a
 * schedule dialog, since neither class has one of its own in this screen:
 * a sukuk opens into its pricing sheet, and a special fund's placement has
 * no schedule at all. Both read and write the split through the one
 * generic editor below; only how the current figure is fetched differs.
 */

/** The current month, as YYYY-MM — what a change defaults to taking effect
 *  from, the ordinary case: a renegotiation agreed now. */
function thisMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Everything the editor needs, independent of which asset class is behind
 *  it: today's base split, the dated changes already on file, and how to
 *  add or remove one. */
interface SplitState {
  clientSharePct: number;
  shareChanges: FixedDepositShareChange[];
}

function SplitEditor({
  orderID,
  state,
  onAdd,
  onRemove,
  onChanged,
}: {
  orderID: string;
  state: SplitState;
  onAdd: (orderID: string, clientSharePct: number, effectiveFrom: string) => Promise<unknown>;
  onRemove: (orderID: string, month: string) => Promise<unknown>;
  onChanged: () => void;
}) {
  const [month, setMonth] = useState(thisMonth);
  const [share, setShare] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The split could not be changed");
    } finally {
      setBusy(false);
    }
  }

  function add() {
    const value = Number(share);
    if (!month || share.trim() === "" || !Number.isFinite(value) || value < 0 || value > 100) {
      setError("Enter a month and a client share between 0 and 100.");
      return;
    }
    void run(() => onAdd(orderID, value, month)).then(() => setShare(""));
  }

  return (
    <div className="text-[11px]">
      <p className="mt-0 mb-3">
        Client currently takes <b>{formatPercent(state.clientSharePct, 0)}</b>, SIBK the rest. A
        change bites from the month it names onward — nothing already scheduled or posted is
        restated.
      </p>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <b>Renegotiate the split</b>
        <span className="muted">from month</span>
        <Input type="month" className="!w-auto" value={month} onChange={(event) => setMonth(event.target.value)} />
        <Input
          type="number"
          step="0.01"
          min={0}
          max={100}
          className="!w-28"
          placeholder="Client share %"
          value={share}
          onChange={(event) => setShare(event.target.value)}
        />
        <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy} onClick={add}>
          Add
        </button>
      </div>
      {state.shareChanges.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 mb-2">
          {state.shareChanges.map((change) => (
            <span key={change.effective_from} className="inline-flex items-center gap-1">
              <Pill tone="grey">
                From {change.effective_from} → client {formatPercent(change.client_share_pct, 0)}
              </Pill>
              <button
                type="button"
                className="text-negative border-0 bg-transparent cursor-pointer"
                title="Remove"
                disabled={busy}
                onClick={() => void run(() => onRemove(orderID, change.effective_from))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="muted">No dated change is on file — every period reads the base split above.</p>
      )}
      <FormError message={error} />
    </div>
  );
}

export function SukukShareSplitButton({
  orderID,
  name,
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the holding is called, for the dialog's heading. */
  name: string;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<SplitState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchSukukCouponSchedule(orderID)
      .then((schedule) => {
        if (cancelled) return;
        setState({
          clientSharePct: schedule.terms.client_share_pct,
          shareChanges: schedule.terms.share_changes ?? [],
        });
        setError(null);
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(cause instanceof ApiError ? cause.message : "The holding's split could not be read");
      });
    return () => {
      cancelled = true;
    };
    // orderID never changes under one button; `open` and `reloadKey` decide
    // when to (re)fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reloadKey]);
  const load = () => setReloadKey((key) => key + 1);

  if (!can(PERMISSIONS.ordersCreate)) return null;

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        Profit split
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Profit split — ${name}`}
        description="How this sukuk holding's coupon income divides between the client and SIBK."
      >
        <FormError message={error} />
        {state ? (
          <SplitEditor
            orderID={orderID}
            state={state}
            onAdd={addSukukShareChange}
            onRemove={removeSukukShareChange}
            onChanged={load}
          />
        ) : error ? null : (
          <p className="muted">Reading the current split…</p>
        )}
      </Modal>
    </>
  );
}

export function SpecialFundShareSplitButton({
  orderID,
  name,
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the fund is called, for the dialog's heading. */
  name: string;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<SplitState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchSpecialFundTerms(orderID)
      .then((terms) => {
        if (cancelled) return;
        setState({ clientSharePct: terms.client_share_pct, shareChanges: terms.share_changes ?? [] });
        setError(null);
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(cause instanceof ApiError ? cause.message : "The fund's split could not be read");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reloadKey]);
  const load = () => setReloadKey((key) => key + 1);

  if (!can(PERMISSIONS.ordersCreate)) return null;

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        Profit split
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Profit split — ${name}`}
        description="How this fund's next distribution divides between the client and SIBK. A distribution already recorded keeps the split it was posted on."
      >
        <FormError message={error} />
        {state ? (
          <SplitEditor
            orderID={orderID}
            state={state}
            onAdd={addSpecialFundShareChange}
            onRemove={removeSpecialFundShareChange}
            onChanged={load}
          />
        ) : error ? null : (
          <p className="muted">Reading the current split…</p>
        )}
      </Modal>
    </>
  );
}
