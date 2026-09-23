"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { deleteUser, reinstateUser, suspendUser } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { User } from "@/lib/types";

/**
 * Suspend, reinstate and delete for one account. Only a role holding
 * admin:users sees the buttons, and the service refuses self-edits, so an
 * administrator cannot lock themselves out.
 *
 * Suspension is reversible and takes effect on the user's next request, so it
 * runs on a single click. Deletion is not, and the service refuses it for any
 * account with history — the confirmation says so before the click, and the
 * service's own explanation is shown if it still refuses.
 */
export function UserActions({ user }: { user: User }) {
  const router = useRouter();
  const { can, user: currentUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (!can(PERMISSIONS.adminUsers)) return <span className="muted">—</span>;
  if (user.id === currentUser.id) return <span className="muted">Your account</span>;

  const suspended = Boolean(user.suspended_at);

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError(null);
    setPending(true);
    try {
      await action();
      setConfirmingDelete(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : fallback);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 items-start">
      <div className="flex gap-1.5">
        {suspended ? (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => run(() => reinstateUser(user.id), "Could not reinstate the account")}
          >
            Reinstate
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => run(() => suspendUser(user.id), "Could not suspend the account")}
          >
            Suspend
          </button>
        )}
        <button
          type="button"
          className="btn-danger"
          disabled={pending}
          onClick={() => {
            setError(null);
            setConfirmingDelete(true);
          }}
        >
          Delete
        </button>
      </div>
      {error && !confirmingDelete ? (
        <span className="text-[10px] text-negative">{error}</span>
      ) : null}

      <Modal
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title={`Delete ${user.name}?`}
        description={user.email}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setConfirmingDelete(false)}
              disabled={pending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={pending}
              onClick={() => run(() => deleteUser(user.id), "Could not delete the account")}
            >
              {pending ? "Deleting…" : "Delete account"}
            </button>
          </>
        }
      >
        <p className="m-0">
          This removes the account permanently and cannot be undone. The audit trail keeps a
          record of the deletion.
        </p>
        <p className="muted mt-2 mb-0">
          If this person is a client&apos;s account officer, or raised or checked any order or
          accounting transaction, the service will refuse and you should suspend the account
          instead — that locks them out at once while keeping the history intact.
        </p>
        {error ? (
          <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mt-3 mb-0">
            {error}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
