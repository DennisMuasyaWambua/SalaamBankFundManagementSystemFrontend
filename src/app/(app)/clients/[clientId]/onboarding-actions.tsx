"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { FormError } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import {
  activateClientOnboarding,
  decideClientOnboarding,
  recordClientAgreement,
  submitClientOnboarding,
  updateClient,
} from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { stageOwner } from "@/lib/onboarding";
import {
  KYC_APPROVAL_THRESHOLD,
  type ClientProfile,
  type Eligibility,
  type KycAssessment,
  type OnboardingDecision,
} from "@/lib/types";

/**
 * The move this desk can make on this file, and nothing else.
 *
 * The process hands a client between four desks, and each one's move is
 * permissioned on the service. Rather than show buttons that will be refused,
 * this shows the one action belonging to the stage the file is actually at —
 * and where that action belongs to somebody else, says who is holding it, so
 * the reader knows who to chase instead of being told nothing.
 */
export function OnboardingActions({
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
  const [decision, setDecision] = useState<OnboardingDecision | null>(null);
  const [agreement, setAgreement] = useState(false);

  const stage = client.onboarding_stage ?? "CAPTURE";
  const legacy = client.onboarding_source === "HARD_COPY";

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError(null);
    setPending(true);
    try {
      await action();
      router.refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : fallback);
      return false;
    } finally {
      setPending(false);
    }
  }

  // A pre-existing client was taken on before the system existed, so the
  // process does not apply and the old direct decision is still theirs.
  if (legacy) {
    return <LegacyDecision client={client} pending={pending} run={run} error={error} />;
  }

  /* ---- 1. Onboarding officer: submit once the documents are complete ---- */
  if (stage === "CAPTURE" || stage === "ON_HOLD") {
    const kycMet = kyc?.meets_threshold ?? false;
    if (!can(PERMISSIONS.clientsWrite)) {
      return <WaitingOn owner={stageOwner(stage)} error={error} />;
    }
    return (
      <div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            title={
              kycMet
                ? "Hand the file to compliance for screening"
                : `The file scores ${kyc?.score ?? 0}% — submitting needs ${KYC_APPROVAL_THRESHOLD}%`
            }
            onClick={() =>
              run(() => submitClientOnboarding(client.client_id), "The file could not be submitted")
            }
          >
            {pending ? "Submitting…" : "Submit for screening"}
          </button>
        </div>
        {!kycMet ? (
          <p className="muted mt-2 mb-0">
            Submitting needs {KYC_APPROVAL_THRESHOLD}% of KYC requirements met; the file is at{" "}
            {kyc?.score ?? 0}%. Outstanding: {kyc?.outstanding.join(", ") || "—"}.
          </p>
        ) : (
          <p className="muted mt-2 mb-0">
            Compliance screens the client next, then assesses them. The file comes back here only
            if legal sends it back.
          </p>
        )}
        <FormError message={error} />
      </div>
    );
  }

  /* ---- 2. Compliance: screening, then the assessment ---- */
  if (stage === "SCREENING" || stage === "RISK_ASSESSMENT") {
    const screening = stage === "SCREENING";
    return (
      <div>
        <p className="muted mt-0 mb-2">
          {screening
            ? "With compliance to screen for adverse findings. The file moves on by itself once the screening is decided — cleared sends it to the risk assessment, anything else holds it here."
            : "With compliance for the AML, sanctions/PEP, source-of-funds and risk assessment. Reviewing the assessment sends the file to legal."}
        </p>
        <Link
          href={screening ? "/risk/compliance" : "/risk/financial"}
          className="btn-secondary inline-block text-center no-underline"
        >
          {screening ? "Open compliance screening" : "Open the risk assessment"}
        </Link>
        <FormError message={error} />
      </div>
    );
  }

  /* ---- 3. Legal: approve, send back, or decline ---- */
  if (stage === "LEGAL_APPROVAL") {
    if (!can(PERMISSIONS.onboardingApprove)) {
      return <WaitingOn owner="Legal" error={error} />;
    }
    const blocked = eligibility && !eligibility.compliance.met;
    return (
      <div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => setDecision("APPROVE")}
            title="Approve the onboarding and hand the file to finance"
          >
            Approve
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() => setDecision("REMEDIATE")}
          >
            Send back
          </button>
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => setDecision("REJECT")}
          >
            Decline
          </button>
        </div>
        <p className="muted mt-2 mb-0">
          Approving does not activate the client — finance executes the agreement and mandate, then
          puts them on the books.
          {blocked ? " The compliance screening on file is not cleared, so approval will be refused." : ""}
        </p>
        <FormError message={error} />

        {decision ? (
          <DecisionDialog
            decision={decision}
            pending={pending}
            onClose={() => setDecision(null)}
            onSubmit={async (note) => {
              const ok = await run(
                () => decideClientOnboarding(client.client_id, { decision, note }),
                "The decision could not be recorded",
              );
              if (ok) setDecision(null);
            }}
          />
        ) : null}
      </div>
    );
  }

  /* ---- 4. Finance: the agreement and mandate, then activation ---- */
  if (stage === "ACTIVATION") {
    if (!can(PERMISSIONS.onboardingActivate)) {
      return <WaitingOn owner="Finance" error={error} />;
    }
    const recorded = Boolean(client.agreement_recorded_at);
    return (
      <div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={recorded ? "btn-secondary" : "btn-primary"}
            disabled={pending}
            onClick={() => setAgreement(true)}
          >
            {recorded ? "Amend agreement & mandate" : "Record agreement & mandate"}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={pending || !recorded}
            title={
              recorded
                ? "Put the client on the books"
                : "Record the executed agreement and mandate first"
            }
            onClick={() =>
              run(
                () => activateClientOnboarding(client.client_id),
                "The client could not be activated",
              )
            }
          >
            {pending ? "Working…" : "Activate client"}
          </button>
        </div>
        {recorded ? (
          <p className="muted mt-2 mb-0">
            Agreement {client.agreement_reference} signed by {client.agreement_signatory}
            {client.agreement_executed_on ? ` on ${client.agreement_executed_on}` : ""} · mandate{" "}
            {client.mandate_reference}.
          </p>
        ) : (
          <p className="muted mt-2 mb-0">
            Legal has approved this client. Execute the client agreement and customer mandate,
            record them here, then activate.
          </p>
        )}
        <FormError message={error} />

        {agreement ? (
          <AgreementDialog
            client={client}
            pending={pending}
            onClose={() => setAgreement(false)}
            onSubmit={async (payload) => {
              const ok = await run(
                () => recordClientAgreement(client.client_id, payload),
                "The agreement could not be recorded",
              );
              if (ok) setAgreement(false);
            }}
          />
        ) : null}
      </div>
    );
  }

  /* ---- Finished, one way or the other ---- */
  if (stage === "REJECTED") {
    return (
      <p className="muted mt-0 mb-0">
        This client was declined{client.onboarding_stage_note ? `: ${client.onboarding_stage_note}` : "."}{" "}
        The file is kept as a record.
      </p>
    );
  }

  // ACTIVE: the process is behind them, and suspending or reinstating is an
  // ordinary operational move rather than part of onboarding.
  if (!can(PERMISSIONS.clientsWrite)) return null;
  const suspended = client.onboarding_status === "SUSPENDED";
  return (
    <div>
      <button
        type="button"
        className={suspended ? "btn-primary" : "btn-secondary"}
        disabled={pending}
        onClick={() =>
          run(
            () =>
              updateClient(client.client_id, {
                onboarding_status: suspended ? "ACTIVE" : "SUSPENDED",
              }),
            "The client could not be updated",
          )
        }
      >
        {pending ? "Saving…" : suspended ? "Reinstate" : "Suspend"}
      </button>
      <p className="muted mt-2 mb-0">
        {suspended
          ? "This client is suspended. Reinstating puts them back on the books."
          : "This client has been through onboarding and is on the books."}
      </p>
      <FormError message={error} />
    </div>
  );
}

/** Says who is holding the file, where the reader cannot move it themselves. */
function WaitingOn({ owner, error }: { owner: string; error: string | null }) {
  return (
    <div>
      <p className="muted mt-0 mb-0">
        This file is with <b>{owner}</b>. The next move is theirs.
      </p>
      <FormError message={error} />
    </div>
  );
}

const DECISION_COPY: Record<OnboardingDecision, { title: string; blurb: string; cta: string }> = {
  APPROVE: {
    title: "Approve this onboarding?",
    blurb:
      "The file goes to finance to execute the client agreement and customer mandate. The client is not on the books until finance activates them.",
    cta: "Approve",
  },
  REMEDIATE: {
    title: "Send this file back?",
    blurb:
      "It returns to the onboarding officer to be put right, and they are told what you say here.",
    cta: "Send back",
  },
  REJECT: {
    title: "Decline this client?",
    blurb:
      "The process ends and the file is kept as a record. The onboarding officer is told why.",
    cta: "Decline",
  },
};

function DecisionDialog({
  decision,
  pending,
  onClose,
  onSubmit,
}: {
  decision: OnboardingDecision;
  pending: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const copy = DECISION_COPY[decision];
  // Sending a file back or declining it has to say why; approving need not.
  const needsNote = decision !== "APPROVE";

  return (
    <Modal
      open
      onClose={onClose}
      title={copy.title}
      description={copy.blurb}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={decision === "REJECT" ? "btn-danger" : "btn-primary"}
            disabled={pending || (needsNote && note.trim() === "")}
            onClick={() => onSubmit(note.trim())}
          >
            {pending ? "Recording…" : copy.cta}
          </button>
        </>
      }
    >
      <label className="mb-1 block text-[13px] font-medium" htmlFor="decision-note">
        {needsNote ? "What has to be put right, or why are they declined?" : "Note (optional)"}
      </label>
      <textarea
        id="decision-note"
        className="textarea"
        rows={4}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={needsNote ? "The officer who built the file is sent this." : ""}
      />
    </Modal>
  );
}

function AgreementDialog({
  client,
  pending,
  onClose,
  onSubmit,
}: {
  client: ClientProfile;
  pending: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    agreement_reference: string;
    agreement_signatory: string;
    agreement_executed_on: string;
    mandate_reference: string;
    mandate_recorded_on?: string;
  }) => void;
}) {
  const [form, setForm] = useState({
    agreement_reference: client.agreement_reference ?? "",
    agreement_signatory: client.agreement_signatory ?? "",
    agreement_executed_on: client.agreement_executed_on ?? "",
    mandate_reference: client.mandate_reference ?? "",
    mandate_recorded_on: client.mandate_recorded_on ?? "",
  });

  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const ready =
    form.agreement_reference.trim() !== "" &&
    form.agreement_signatory.trim() !== "" &&
    form.agreement_executed_on !== "" &&
    form.mandate_reference.trim() !== "";

  return (
    <Modal
      open
      onClose={onClose}
      title="Client agreement & customer mandate"
      description="The agreement executed with the client and the mandate recorded against it. Separate from the Part B declaration and Part C terms on the onboarding form."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={pending || !ready}
            onClick={() =>
              onSubmit({
                agreement_reference: form.agreement_reference.trim(),
                agreement_signatory: form.agreement_signatory.trim(),
                agreement_executed_on: form.agreement_executed_on,
                mandate_reference: form.mandate_reference.trim(),
                mandate_recorded_on: form.mandate_recorded_on || undefined,
              })
            }
          >
            {pending ? "Recording…" : "Record"}
          </button>
        </>
      }
    >
      <Field label="Agreement reference">
        <input className="input" value={form.agreement_reference} onChange={set("agreement_reference")} />
      </Field>
      <Field label="Signed by">
        <input className="input" value={form.agreement_signatory} onChange={set("agreement_signatory")} />
      </Field>
      <Field label="Executed on">
        <input
          type="date"
          className="input"
          value={form.agreement_executed_on ?? ""}
          onChange={set("agreement_executed_on")}
        />
      </Field>
      <Field label="Mandate reference">
        <input className="input" value={form.mandate_reference} onChange={set("mandate_reference")} />
      </Field>
      <Field label="Mandate dated (optional)">
        <input
          type="date"
          className="input"
          value={form.mandate_recorded_on ?? ""}
          onChange={set("mandate_recorded_on")}
        />
      </Field>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <label className="mb-1 block text-[13px] font-medium">{label}</label>
      {children}
    </div>
  );
}

/**
 * A pre-existing hard-copy client keeps the direct decision: they were
 * approved on paper long before the system existed, so there is no process
 * for them to run through.
 */
function LegacyDecision({
  client,
  pending,
  run,
  error,
}: {
  client: ClientProfile;
  pending: boolean;
  run: (action: () => Promise<unknown>, fallback: string) => Promise<boolean>;
  error: string | null;
}) {
  const { can } = useAuth();
  if (!can(PERMISSIONS.clientsWrite)) return null;
  const active = client.onboarding_status === "ACTIVE";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={active ? "btn-secondary" : "btn-primary"}
          disabled={pending}
          onClick={() =>
            run(
              () =>
                updateClient(client.client_id, {
                  onboarding_status: active ? "SUSPENDED" : "ACTIVE",
                }),
              "The client could not be updated",
            )
          }
        >
          {pending ? "Saving…" : active ? "Suspend" : "Record as approved"}
        </button>
      </div>
      <p className="muted mt-2 mb-0">
        A pre-existing hard-copy client, recorded rather than onboarded here. KYC monitoring still
        flags whatever their file is missing.
      </p>
      <FormError message={error} />
    </div>
  );
}
