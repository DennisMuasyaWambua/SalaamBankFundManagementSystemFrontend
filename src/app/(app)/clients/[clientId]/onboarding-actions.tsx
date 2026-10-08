"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FormError } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import {
  activateClientOnboarding,
  decideClientOnboarding,
  decideClientRisk,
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
  type RiskDecision,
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
  const [riskDecision, setRiskDecision] = useState<RiskDecision | null>(null);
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

  /* ---- 1. Onboarding clerk: capture, then submit ---- */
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
                ? "Score the client's AML risk and hand the file to the risk desk"
                : `The file scores ${kyc?.score ?? 0}% — submitting needs ${KYC_APPROVAL_THRESHOLD}%`
            }
            onClick={() =>
              run(() => submitClientOnboarding(client.client_id), "The file could not be submitted")
            }
          >
            {pending ? "Submitting…" : "Submit to the risk desk"}
          </button>
        </div>
        {!kycMet ? (
          <p className="muted mt-2 mb-0">
            Submitting needs {KYC_APPROVAL_THRESHOLD}% of KYC requirements met; the file is at{" "}
            {kyc?.score ?? 0}%. Outstanding: {kyc?.outstanding.join(", ") || "—"}.
          </p>
        ) : (
          <p className="muted mt-2 mb-0">
            Submitting scores the client against the AML grid and tells the risk officer the file is
            waiting. It comes back here only if the risk desk or legal sends it back.
          </p>
        )}
        <FormError message={error} />
      </div>
    );
  }

  /* ---- 2. Risk officer: approve or reject on the AML score ---- */
  // SCREENING and RISK_ASSESSMENT are stages of the older process; the
  // backend moves a file off them at boot, and the risk desk is where it
  // lands, so they are treated as the same step here.
  if (stage === "RISK_REVIEW" || stage === "SCREENING" || stage === "RISK_ASSESSMENT") {
    if (!can(PERMISSIONS.onboardingRiskDecide)) {
      return <WaitingOn owner="Risk officer" error={error} />;
    }
    return (
      <div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => setRiskDecision("APPROVE")}
            title="Accept the client's risk rating and hand the file to legal"
          >
            Approve risk
          </button>
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => setRiskDecision("REJECT")}
          >
            Reject
          </button>
        </div>
        <p className="muted mt-2 mb-0">
          Decide on the AML/CFT/CPF score below. Approving tells legal the file is with them;
          rejecting ends the onboarding.
        </p>
        <FormError message={error} />

        {riskDecision ? (
          <RiskDecisionDialog
            decision={riskDecision}
            pending={pending}
            onClose={() => setRiskDecision(null)}
            onSubmit={async (note) => {
              const ok = await run(
                () => decideClientRisk(client.client_id, { decision: riskDecision, note }),
                "The decision could not be recorded",
              );
              if (ok) setRiskDecision(null);
            }}
          />
        ) : null}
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
            title="Approve the onboarding and put the client on the books"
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
          Approving puts the client on the books. The client agreement and customer mandate are
          executed with them afterwards and recorded by finance.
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

  /* ---- A file left on the retired activation stage ---- */
  // Legal's approval is what activates a client now, so nothing new reaches
  // here and the backend moves any such file back to legal at boot. Kept so
  // a file read before that migration ran can still be finished.
  if (stage === "ACTIVATION") {
    if (!can(PERMISSIONS.onboardingActivate)) {
      return <WaitingOn owner="Finance" error={error} />;
    }
    return (
      <div>
        <button
          type="button"
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            run(
              () => activateClientOnboarding(client.client_id),
              "The client could not be activated",
            )
          }
        >
          {pending ? "Working…" : "Activate client"}
        </button>
        <p className="muted mt-2 mb-0">
          This file is on the retired activation stage of the older onboarding process. Activating
          finishes it; the agreement and mandate can be recorded afterwards.
        </p>
        <FormError message={error} />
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

  // ACTIVE: onboarding is behind them. Suspending or reinstating is an
  // ordinary operational move, and the client agreement and customer mandate
  // are executed with a client who is already live — so finance records them
  // here rather than at a stage the client waits behind.
  const canWrite = can(PERMISSIONS.clientsWrite);
  const canRecordAgreement = can(PERMISSIONS.onboardingActivate);
  if (!canWrite && !canRecordAgreement) return null;

  const suspended = client.onboarding_status === "SUSPENDED";
  const recorded = Boolean(client.agreement_recorded_at);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {canWrite ? (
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
        ) : null}
        {canRecordAgreement ? (
          <button
            type="button"
            className={recorded ? "btn-secondary" : "btn-primary"}
            disabled={pending}
            onClick={() => setAgreement(true)}
          >
            {recorded ? "Amend agreement & mandate" : "Record agreement & mandate"}
          </button>
        ) : null}
      </div>

      {recorded ? (
        <p className="muted mt-2 mb-0">
          Agreement {client.agreement_reference} signed by {client.agreement_signatory}
          {client.agreement_executed_on ? ` on ${client.agreement_executed_on}` : ""} · mandate{" "}
          {client.mandate_reference}.
        </p>
      ) : (
        <p className="muted mt-2 mb-0">
          {suspended
            ? "This client is suspended. Reinstating puts them back on the books."
            : "This client has been through onboarding and is on the books."}
          {canRecordAgreement
            ? " The executed client agreement and customer mandate are not yet recorded."
            : ""}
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
      "This puts the client on the books. The client agreement and customer mandate are executed with them afterwards and recorded by finance.",
    cta: "Approve",
  },
  REMEDIATE: {
    title: "Send this file back?",
    blurb:
      "It returns to the onboarding clerk to be put right, and they are told what you say here.",
    cta: "Send back",
  },
  REJECT: {
    title: "Decline this client?",
    blurb:
      "The process ends and the file is kept as a record. The onboarding clerk is told why.",
    cta: "Decline",
  },
};

const RISK_DECISION_COPY: Record<RiskDecision, { title: string; blurb: string; cta: string }> = {
  APPROVE: {
    title: "Accept this client's risk rating?",
    blurb:
      "The file goes to legal, who are told it is with them. The rating stands as the assessment recorded against the client.",
    cta: "Approve risk",
  },
  REJECT: {
    title: "Reject this client on risk?",
    blurb:
      "The onboarding ends here and the client is declined. The clerk who built the file is told why.",
    cta: "Reject",
  },
};

/** The risk officer's verdict. Rejecting a client has to say why. */
function RiskDecisionDialog({
  decision,
  pending,
  onClose,
  onSubmit,
}: {
  decision: RiskDecision;
  pending: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const copy = RISK_DECISION_COPY[decision];
  const needsNote = decision === "REJECT";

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
      <label className="mb-1 block text-[13px] font-medium" htmlFor="risk-decision-note">
        {needsNote ? "Why is this client rejected?" : "Note (optional)"}
      </label>
      <textarea
        id="risk-decision-note"
        className="textarea"
        rows={4}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={needsNote ? "The clerk who built the file is sent this." : ""}
      />
    </Modal>
  );
}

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
