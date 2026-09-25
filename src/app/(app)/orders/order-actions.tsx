"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { approveOrder, checkOrder, rejectOrder } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { OrderSummary } from "@/lib/types";

/**
 * An order executes immediately on capture, so these buttons only ever show
 * for one still sitting in a legacy CHECKER/APPROVER stage from before that
 * changed — and, now that the maker-checker separation is gone, to anyone
 * holding the permission, the maker included.
 */
export function OrderActions({ order }: { order: OrderSummary }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const stage = order.approval?.stage;
  const isMaker = order.maker_id === user.id;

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

  const canCheck = stage === "CHECKER" && can(PERMISSIONS.ordersCheck);
  const canApprove = stage === "APPROVER" && can(PERMISSIONS.ordersApprove);
  const canReject =
    (stage === "CHECKER" || stage === "APPROVER") &&
    (can(PERMISSIONS.ordersCheck) || can(PERMISSIONS.ordersApprove));

  if (!canCheck && !canApprove && !canReject) {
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
      </div>
      {error ? <span className="text-[10px] text-negative">{error}</span> : null}
    </div>
  );
}
