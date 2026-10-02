"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { deleteClient } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { ClientProfile } from "@/lib/types";

/**
 * For a client that never came to anything: not approved, no portfolio, no
 * compliance or financial record, no verified document. Hidden once the
 * client is approved, since the API refuses that outright regardless — this
 * just saves the click. Every other real record is checked server-side, not
 * guessed at here.
 */
export function DeleteClientButton({ client }: { client: ClientProfile }) {
  const router = useRouter();
  const { can } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!can(PERMISSIONS.clientsWrite) || client.onboarding_status === "ACTIVE") return null;

  async function onDelete() {
    setError(null);
    setDeleting(true);
    try {
      await deleteClient(client.client_id);
      router.push("/clients");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The client could not be deleted");
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn-danger"
        onClick={() => setConfirming(true)}
        title="Only a client with no portfolio, screening, assessment or verified document can be deleted"
      >
        Delete
      </button>

      {confirming ? (
        <Modal
          open
          onClose={() => setConfirming(false)}
          title="Delete this client?"
          description="For a file raised in error or a test entry. One that carries a portfolio, a compliance screening, a financial assessment, a KYC override or a verified document is refused — that one is suspended or rejected instead, so its record survives."
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={onDelete} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete this client"}
              </button>
            </>
          }
        >
          <FormError message={error} />
          <p className="m-0">
            This removes the client&apos;s file, its disclosures, bank account and documents. It
            cannot be undone.
          </p>
        </Modal>
      ) : null}
    </>
  );
}
