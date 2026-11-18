"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { approveOrder, checkOrder, deleteOrder, rejectOrder } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { OrderSummary } from "@/lib/types";

/**
 * An order executes immediately on capture, so the check/approve/reject
 * buttons only ever show for one still sitting in a legacy CHECKER/APPROVER
 * stage from before that changed — and, now that the maker-checker
 * separation is gone, to anyone holding the permission, the maker included.
 *
 * Delete is separate from that: it is offered on every order, not just a
 * legacy one, to whoever holds the same permission a checker-stage approval
 * would have needed. The server is the one that actually decides whether an
 * order can go — one with money already posted against it in the ledger is
 * refused there, same as the fixed-deposit register's own delete button —
 * so this only has to ask, not pre-judge.
 */
export function OrderActions({ order }: { order: OrderSummary }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const stage = order.approval?.stage;
  const isMaker = order.maker_id === user.id;
  const canDelete = can(PERMISSIONS.ordersApprove);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Action failed");
    } finally {
      setPending(false);
    }
  }

  async function onDelete() {
    setError(null);
    setPending(true);
    try {
      await deleteOrder(order.id);
      setConfirmingDelete(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not delete this order");
    } finally {
      setPending(false);
    }
  }

  const canCheck = stage === "CHECKER" && can(PERMISSIONS.ordersCheck);
  const canApprove = stage === "APPROVER" && can(PERMISSIONS.ordersApprove);
  const canReject =
    (stage === "CHECKER" || stage === "APPROVER") &&
    (can(PERMISSIONS.ordersCheck) || can(PERMISSIONS.ordersApprove));

  if (!canCheck && !canApprove && !canReject && !canDelete) {
    return <span className="muted">{isMaker && stage ? "You raised this" : "—"}</span>;
  }

  return (
    <div className="flex flex-col gap-1 items-start">
      <div className="flex gap-1.5">
        {canCheck ? (
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => run(() => checkOrder(order.id))}
          >
            Check
          </button>
        ) : null}
        {canApprove ? (
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => run(() => approveOrder(order.id))}
          >
            Approve
          </button>
        ) : null}
        {canReject ? (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => run(() => rejectOrder(order.id))}
          >
            Reject
          </button>
        ) : null}
        {canDelete ? (
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete
          </button>
        ) : null}
      </div>
      {error ? <span className="text-[10px] text-negative">{error}</span> : null}

      {confirmingDelete ? (
        <Modal
          open
          onClose={() => setConfirmingDelete(false)}
          title={`Delete ${order.order_number || order.instrument_id}?`}
          description="For an order raised in error. One with money already posted against it in the ledger is refused — that one is rejected instead, so the record survives."
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={onDelete} disabled={pending}>
                {pending ? "Deleting…" : "Delete this order"}
              </button>
            </>
          }
        >
          <p className="m-0">This removes the order and its paperwork. It cannot be undone.</p>
        </Modal>
      ) : null}
    </div>
  );
}
