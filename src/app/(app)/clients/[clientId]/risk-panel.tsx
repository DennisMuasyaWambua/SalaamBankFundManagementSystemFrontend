"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  acknowledgeKycException,
  approveKycException,
  rejectKycException,
  requestKycException,
  startAmlAssessment,
  startScreening,
} from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh } from "@/lib/format";
import type { AmlAssessmentView, Eligibility, KycException } from "@/lib/types";

/**
 * Where this client stands against the portfolio gate, on the client's own
 * file rather than in a risk queue — so whoever is looking at the file can see
 * what is outstanding and act on it without leaving the screen.
 */

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

export function RiskPanel({
  clientID,
  eligibility,
  amlAssessments = [],
}: {
  clientID: string;
  eligibility: Eligibility | null;
  /** The client's AML/CFT/CPF assessments, newest first. */
  amlAssessments?: AmlAssessmentView[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startingAml, setStartingAml] = useState(false);

  if (!eligibility) {
    return (
      <Card title="Risk and eligibility">
        <p className="muted">
          The gate could not be read for this client. Your role may not grant `clients:read` on
          the risk records.
        </p>
      </Card>
    );
  }

  const canScreen = can(PERMISSIONS.complianceRiskScreen);
  const canRequestException = can(PERMISSIONS.kycExceptionRequest);
  const canAssessAml = can(PERMISSIONS.amlRiskAssess);
  const { kyc, compliance, financial } = eligibility;

  // The one that counts is the latest reviewed; failing that, whatever is
  // still open, so the panel can offer to carry on with it.
  const reviewedAml = amlAssessments.find((row) => row.status === "REVIEWED");
  const openAml = amlAssessments.find(
    (row) => row.status === "DRAFT" || row.status === "SUBMITTED",
  );
  const currentAml = reviewedAml ?? openAml ?? amlAssessments[0];

  async function beginScreening() {
    setStarting(true);
    try {
      const view = await startScreening(clientID);
      router.push(`/risk/compliance/${view.id}`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "A screening could not be started");
      setStarting(false);
    }
  }

  async function beginAmlAssessment() {
    setStartingAml(true);
    try {
      const view = await startAmlAssessment(clientID);
      router.push(`/risk/aml/${view.id}`);
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : "The assessment could not be started",
      );
      setStartingAml(false);
    }
  }

  return (
    <>
      <Card
        title="Risk and eligibility"
        action={
          <div className="flex gap-2 flex-wrap">
            {compliance.screening_id ? (
              <Link
                className="btn-secondary no-underline"
                href={`/risk/compliance/${compliance.screening_id}`}
              >
                Open the screening
              </Link>
            ) : canScreen ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={beginScreening}
                disabled={starting}
              >
                {starting ? "Starting…" : "Start a screening"}
              </button>
            ) : null}
            {financial.assessment_id ? (
              <Link
                className="btn-secondary no-underline"
                href={`/risk/financial/${financial.assessment_id}`}
              >
                Open the assessment
              </Link>
            ) : null}
            {currentAml ? (
              <Link className="btn-secondary no-underline" href={`/risk/aml/${currentAml.id}`}>
                Open the AML assessment
              </Link>
            ) : canAssessAml ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={beginAmlAssessment}
                disabled={startingAml}
              >
                {startingAml ? "Starting…" : "Start the AML assessment"}
              </button>
            ) : null}
            {!eligibility.advisory && !kyc.met && canRequestException ? (
              <button type="button" className="btn-secondary" onClick={() => setAsking(true)}>
                Ask for an override
              </button>
            ) : null}
          </div>
        }
      >
        <FormError message={error} />
        <FormSuccess message={message} />

        <div className="flex items-center gap-2 flex-wrap mb-3">
          <Pill tone={eligibility.eligible ? "green" : eligibility.advisory ? "blue" : "red"}>
            {eligibility.state.replace(/_/g, " ")}
          </Pill>
          <Pill tone={RATING_TONES[eligibility.overall_risk_rating] ?? "grey"}>
            Overall risk {eligibility.overall_risk_rating}
          </Pill>
          {eligibility.reason ? <span className="muted">{eligibility.reason}</span> : null}
        </div>

        {eligibility.advisory ? (
          <p className="muted mt-0 mb-3">
            A historical client. KYC was never a requirement for them, so these rows are shown for
            information and none of them is enforced.
          </p>
        ) : null}

        <ul className="list-none m-0 p-0 divide-y divide-line">
          <Row
            met={kyc.met}
            advisory={eligibility.advisory}
            title={`KYC ${kyc.score.toFixed(1)}% against a ${kyc.threshold}% threshold`}
            detail={
              kyc.outstanding.length
                ? `Outstanding: ${kyc.outstanding.slice(0, 5).join(", ")}${kyc.outstanding.length > 5 ? ` and ${kyc.outstanding.length - 5} more` : ""}`
                : "Nothing outstanding"
            }
          />
          <Row
            met={compliance.met}
            advisory={eligibility.advisory}
            title={`Compliance screening — ${compliance.state.replace(/_/g, " ").toLowerCase()}`}
            detail={[
              `Rating ${compliance.rating}`,
              compliance.outcome ? `outcome ${compliance.outcome}` : null,
              compliance.valid_until ? `valid to ${formatDate(compliance.valid_until)}` : null,
              compliance.stale ? "directors changed since the case was run" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
          <Row
            met={Boolean(reviewedAml)}
            advisory={eligibility.advisory}
            title={
              reviewedAml
                ? `AML/CFT/CPF assessment — ${reviewedAml.risk_level.toLowerCase()} risk`
                : openAml
                  ? `AML/CFT/CPF assessment — ${openAml.status.toLowerCase()}`
                  : "AML/CFT/CPF assessment — not started"
            }
            detail={
              reviewedAml
                ? [
                    `Score ${reviewedAml.total_score.toFixed(2)} of 12`,
                    reviewedAml.due_diligence,
                    reviewedAml.next_review_date
                      ? `review ${formatDate(reviewedAml.next_review_date)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : openAml
                  ? "Prepared and reviewed before onboarding is approved"
                  : "Run at onboarding, against the firm's weighted risk grid"
            }
          />
          <Row
            met={financial.met}
            advisory={eligibility.advisory}
            title={`Financial assessment — ${financial.state.replace(/_/g, " ").toLowerCase()}`}
            detail={
              financial.required
                ? [
                    `Rating ${financial.rating}`,
                    financial.assessed_capacity
                      ? `capacity ${formatKsh(financial.assessed_capacity)}`
                      : null,
                    financial.valid_until ? `valid to ${formatDate(financial.valid_until)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Not required at this placement size"
            }
          />
        </ul>

        {eligibility.kyc_exception ? (
          <ExceptionDecision
            exception={eligibility.kyc_exception}
            onDone={(text) => {
              setMessage(text);
              setError(null);
              router.refresh();
            }}
            onFailed={(text) => {
              setError(text);
              setMessage(null);
            }}
          />
        ) : null}
      </Card>

      {asking ? (
        <ExceptionDialog
          clientID={clientID}
          onClose={() => setAsking(false)}
          onDone={(text) => {
            setAsking(false);
            setMessage(text);
            setError(null);
            router.refresh();
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}
    </>
  );
}

function Row({
  met,
  advisory,
  title,
  detail,
}: {
  met: boolean;
  advisory: boolean;
  title: string;
  detail: string;
}) {
  return (
    <li className="py-2 flex items-start gap-2 flex-wrap">
      <Pill tone={met ? "green" : advisory ? "grey" : "red"}>{met ? "Met" : "Outstanding"}</Pill>
      <span className="font-semibold">{title}</span>
      <span className="muted ml-auto">{detail}</span>
    </li>
  );
}

/**
 * A KYC override once it has been asked for: approved or refused by Compliance,
 * then acknowledged by whoever admits the money.
 *
 * Both steps are here because an override only counts once it has had both —
 * an approval nobody acknowledged leaves the client exactly where they were,
 * which is the sort of thing that looks like the product ignoring a decision.
 */
function ExceptionDecision({
  exception,
  onDone,
  onFailed,
}: {
  exception: KycException;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const { can } = useAuth();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const pending = exception.status === "PENDING";
  const approved = exception.status === "APPROVED";
  const canDecide = can(PERMISSIONS.kycExceptionApprove);
  const canAcknowledge = can(PERMISSIONS.portfoliosActivate);
  const awaitingAcknowledgement = approved && !exception.acknowledged_at;

  async function run(action: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true);
    try {
      await action();
      onDone(done);
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 border border-line rounded-lg p-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="font-semibold text-[12px]">
          KYC override {exception.status.toLowerCase()}
          {exception.expires_at ? `, expires ${formatDate(exception.expires_at)}` : ""}
        </span>
        {awaitingAcknowledgement ? (
          <Pill tone="amber">Approved — awaiting acknowledgement</Pill>
        ) : approved && exception.acknowledged_at ? (
          <Pill tone="green">In force</Pill>
        ) : pending ? (
          <Pill tone="blue">Awaiting Compliance</Pill>
        ) : null}
      </div>

      {exception.justification ? (
        <p className="muted mt-1 mb-0">{exception.justification}</p>
      ) : null}
      {exception.rejection_reason ? (
        <p className="muted mt-1 mb-0">Refused: {exception.rejection_reason}</p>
      ) : null}

      {pending && canDecide ? (
        <div className="flex gap-2 items-center flex-wrap mt-2">
          <Input
            className="w-auto"
            placeholder="Note, or the reason for refusing"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() =>
              run(
                () => approveKycException(exception.id, note.trim() || undefined),
                "The override is approved. It takes effect once it is acknowledged.",
                "The override could not be approved",
              )
            }
          >
            Approve
          </button>
          <button
            type="button"
            className="btn-danger"
            disabled={busy || !note.trim()}
            title={note.trim() ? "" : "Give a reason for refusing"}
            onClick={() =>
              run(
                () => rejectKycException(exception.id, note.trim()),
                "The override is refused.",
                "The override could not be refused",
              )
            }
          >
            Refuse
          </button>
        </div>
      ) : null}

      {awaitingAcknowledgement ? (
        canAcknowledge ? (
          <div className="mt-2">
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() =>
                run(
                  () => acknowledgeKycException(exception.id),
                  "The override is acknowledged and now stands: this client can be approved and can hold a portfolio while it runs.",
                  "The override could not be acknowledged",
                )
              }
            >
              Acknowledge the override
            </button>
          </div>
        ) : (
          <p className="muted mt-2 mb-0">
            Approved by Compliance. It stands once someone with{" "}
            {PERMISSIONS.portfoliosActivate} acknowledges it.
          </p>
        )
      ) : null}
    </div>
  );
}

function ExceptionDialog({
  clientID,
  onClose,
  onDone,
  onFailed,
}: {
  clientID: string;
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [justification, setJustification] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const exception = await requestKycException(clientID, {
        justification: justification.trim(),
        risk_accepted: true,
      });
      onDone(
        `Override requested and awaiting Compliance${
          exception.expires_at ? `; it would run to ${formatDate(exception.expires_at)}` : ""
        }.`,
      );
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The override could not be requested");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Ask for a KYC override"
      description="A time-boxed override lets a client below the threshold be activated. Compliance approves it — never the person who asked — and whoever activates the portfolio acknowledges the risk that was accepted."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Sending…" : "Request the override"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field
          label="Why this client should be activated anyway"
          full
          hint="What is missing, why it is outstanding, and when it is expected."
        >
          <Textarea
            rows={4}
            value={justification}
            onChange={(event) => setJustification(event.target.value)}
            placeholder="Certified ID copy is in transit from the branch; everything else is on file and verified."
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
