"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/ui/form";
import { updateClient } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { KYC_APPROVAL_THRESHOLD, type ClientProfile, type KycAssessment } from "@/lib/types";

/**
 * The Part D decision on a client's page. Approval is refused by the API
 * until the file scores the KYC threshold (a hard-copy client excepted), so
 * the button says up front whether it will go through and the refusal names
 * what is outstanding.
 */
export function DecisionActions({
  client,
  kyc,
}: {
  client: ClientProfile;
  kyc: KycAssessment | null;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!can(PERMISSIONS.clientsWrite)) return null;

  const gated = client.onboarding_source !== "HARD_COPY";
  const ready = !gated || (kyc?.meets_threshold ?? false);
  const signed = client.declaration_accepted && client.terms_accepted;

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
        {client.onboarding_status !== "ACTIVE" ? (
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            title={
              !signed
                ? "The Part B declaration and Part C terms must be signed first"
                : ready
                  ? "Approve the client"
                  : `The file scores ${kyc?.score ?? 0}% — approval needs ${KYC_APPROVAL_THRESHOLD}%`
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
      {gated && !ready && client.onboarding_status !== "ACTIVE" ? (
        <p className="muted mt-2 mb-0">
          Approval needs {KYC_APPROVAL_THRESHOLD}% of KYC requirements met; the file is at{" "}
          {kyc?.score ?? 0}%. Outstanding: {kyc?.outstanding.join(", ") || "—"}.
        </p>
      ) : null}
      <FormError message={error} />
    </div>
  );
}
