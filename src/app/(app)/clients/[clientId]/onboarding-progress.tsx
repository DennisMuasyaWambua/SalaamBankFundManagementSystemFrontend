import { Fragment } from "react";
import { Pill } from "@/components/ui/pill";
import {
  ONBOARDING_STEPS,
  stageIndex,
  stageLabel,
  stageOwner,
} from "@/lib/onboarding";
import type { ClientProfile } from "@/lib/types";

/**
 * Where the file has got to, and whose move it is now.
 *
 * A client onboarded here is handed between three desks in turn — clerk, risk
 * officer, legal — and nothing else on screen says which one is holding the
 * file. The strip reads left to right: steps behind the file are done, the one
 * it is on is marked, and the line underneath names the desk everyone else is
 * waiting on.
 *
 * A pre-existing hard-copy client is left out entirely — they were taken on
 * before the system existed, so there is no process to show.
 */
export function OnboardingProgress({ client }: { client: ClientProfile }) {
  if (client.onboarding_source === "HARD_COPY") return null;

  const stage = client.onboarding_stage ?? "CAPTURE";
  const current = stageIndex(stage);
  const held = stage === "ON_HOLD";
  const declined = stage === "REJECTED";
  const owner = stageOwner(stage);

  return (
    <div className="lifecycle-nav">
      <div className="lifecycle-title">
        <div>
          <b>Onboarding</b>
          <span>
            {declined
              ? "This file was declined and the process ended."
              : held
                ? "Something came back against this client. The risk desk looks at it again before the file goes any further."
                : stage === "ACTIVE"
                  ? "The client is on the books."
                  : `Waiting on ${owner}.`}
          </span>
        </div>
        <div className="lifecycle-current">
          {declined ? <Pill tone="red">Declined</Pill> : held ? <Pill tone="amber">On hold</Pill> : stageLabel(stage)}
        </div>
      </div>

      <div className="lifecycle-steps">
        {ONBOARDING_STEPS.map((step, index) => {
          // Off the happy path, nothing reads as done: a declined file stopped
          // and a held one is back with the risk desk, so marking steps
          // complete would overstate where either has got to.
          const done = current >= 0 && index < current;
          const active = step.stage === stage;
          return (
            <Fragment key={step.stage}>
              {index > 0 ? <i className="lifecycle-arrow">›</i> : null}
              <div className="lifecycle-step" data-active={active}>
                <span>
                  {done ? "✓ done" : String(index + 1).padStart(2, "0")} · {step.owner}
                </span>
                <b>{step.label}</b>
                <small>{step.blurb}</small>
              </div>
            </Fragment>
          );
        })}
      </div>

      {client.onboarding_stage_note ? (
        <p className="muted mt-3 mb-0">
          <b>Note:</b> {client.onboarding_stage_note}
        </p>
      ) : null}
    </div>
  );
}
