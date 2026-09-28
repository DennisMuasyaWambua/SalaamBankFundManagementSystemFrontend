"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { deleteClient, updateClient } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import {
  KYC_APPROVAL_THRESHOLD,
  type ClientProfile,
  type Eligibility,
  type KycAssessment,
} from "@/lib/types";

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

/**
 * The Part D decision on a client's page.
 *
 * Two things have to hold before the API will approve a new client, and both
 * are Know Your Investor: the file scores the KYC threshold, and the
 * compliance screening has been run and cleared. The button says up front
 * whether it will go through, and names whichever is outstanding — a
 * hard-copy client is excepted from both.
 */
export function DecisionActions({
  client,
  kyc,
  eligibility,
}: {
  client: ClientProfile;
  kyc: KycAssessment | null;
  eligibility: Eligibility | null;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!can(PERMISSIONS.clientsWrite)) return null;

  const gated = client.onboarding_source !== "HARD_COPY";
  const kycMet = !gated || (kyc?.meets_threshold ?? false);
  // Absent an eligibility read, fall back to the KYC check alone rather than
  // claiming a screening is missing we cannot see.
  const screened = !gated || (eligibility?.compliance.met ?? true);
  const signed = client.declaration_accepted && client.terms_accepted;
  const pendingDecision = client.onboarding_status !== "ACTIVE";

  function whyNotReady(): string {
    if (!kycMet) {
      return `The file scores ${kyc?.score ?? 0}% — approval needs ${KYC_APPROVAL_THRESHOLD}%`;
    }
    if (!screened) return "The client has not been screened and cleared";
    return "Approve the client";
  }

  async function decide(status: "ACTIVE" | "REJECTED" | "SUSPENDED" | "PENDING") {
    setError(null);
    setPending(true);
    try {
      await updateClient(client.client_id, { onboarding_status: status });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not record the decision");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <div className="flex gap-2 flex-wrap">
        {pendingDecision ? (
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            title={
              !signed
                ? "The Part B declaration and Part C terms must be signed first"
                : whyNotReady()
            }
            onClick={() => decide("ACTIVE")}
          >
            {pending ? "Saving…" : "Approve"}
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => decide("SUSPENDED")}
          >
            Suspend
          </button>
        )}
        {client.onboarding_status !== "REJECTED" ? (
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => decide("REJECTED")}
          >
            Decline
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => decide("PENDING")}
          >
            Reopen
          </button>
        )}
      </div>

      {gated && pendingDecision && !kycMet ? (
        <p className="muted mt-2 mb-0">
          Approval needs {KYC_APPROVAL_THRESHOLD}% of KYC requirements met; the file is at{" "}
          {kyc?.score ?? 0}%. Outstanding: {kyc?.outstanding.join(", ") || "—"}.
        </p>
      ) : null}

      {gated && pendingDecision && kycMet && !screened ? (
        <p className="muted mt-2 mb-0">
          Approval also needs a cleared compliance screening — screening is part of knowing the
          investor, so it happens before the client is taken on, not after.{" "}
          {eligibility?.compliance.state === "NONE"
            ? "No case has been recorded yet; start one from the risk panel below."
            : (eligibility?.reason ?? "The screening on file is not current and cleared.")}
        </p>
      ) : null}

      <FormError message={error} />
    </div>
  );
}
