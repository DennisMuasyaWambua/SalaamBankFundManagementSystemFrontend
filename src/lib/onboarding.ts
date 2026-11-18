import type { OnboardingStage } from "@/lib/types";

/**
 * "1.1 Client Onboarding Process" as the screens read it: the stages in
 * order, what happens at each, and the desk the file is waiting on.
 *
 * Stated once here so the progress strip, the action panel and the register
 * cannot drift apart or disagree with the service, which enforces the same
 * order and the same ownership.
 */

export interface OnboardingStep {
  stage: OnboardingStage;
  label: string;
  /** What is done at this stage, in a few words. */
  blurb: string;
  /** The desk holding the file, as the role is named in the system. */
  owner: string;
}

/**
 * The happy path, in order. ON_HOLD and REJECTED sit off it.
 *
 * Three desks: the clerk captures, the risk officer decides on the AML score,
 * legal approves — and legal's approval is what puts the client on the books,
 * which is why there is no separate activation step to wait on.
 */
export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    stage: "CAPTURE",
    label: "Capture",
    blurb: "Build the file and collect KYC documents",
    owner: "Onboarding clerk",
  },
  {
    stage: "RISK_REVIEW",
    label: "Risk review",
    blurb: "Approve or reject on the AML/CFT/CPF score",
    owner: "Risk officer",
  },
  {
    stage: "LEGAL_APPROVAL",
    label: "Legal approval",
    blurb: "Approve, send back, or decline",
    owner: "Legal",
  },
  {
    stage: "ACTIVE",
    label: "Active",
    blurb: "On the books",
    owner: "—",
  },
];

/**
 * Stages of the older five-step process. The backend moves a file off them at
 * boot, but one read before that migration has run still has to say something
 * truthful rather than "Not started".
 */
const RETIRED_STAGES: Record<string, { label: string; owner: string }> = {
  SCREENING: { label: "Screening (retired)", owner: "Risk officer" },
  RISK_ASSESSMENT: { label: "Risk assessment (retired)", owner: "Risk officer" },
  ACTIVATION: { label: "Activation (retired)", owner: "Legal" },
};

/** Where a stage sits on the happy path, or -1 for one that is off it. */
export function stageIndex(stage: string | undefined): number {
  return ONBOARDING_STEPS.findIndex((step) => step.stage === stage);
}

export function stageLabel(stage: string | undefined): string {
  if (stage === "ON_HOLD") return "On hold";
  if (stage === "REJECTED") return "Declined";
  if (stage && RETIRED_STAGES[stage]) return RETIRED_STAGES[stage].label;
  return ONBOARDING_STEPS.find((step) => step.stage === stage)?.label ?? "Not started";
}

/**
 * The desk a file is waiting on. A held file is the risk desk's to look at
 * again, which the happy-path list has no row for.
 */
export function stageOwner(stage: string | undefined): string {
  if (stage === "ON_HOLD") return "Risk officer";
  if (stage === "REJECTED" || stage === "ACTIVE") return "—";
  if (stage && RETIRED_STAGES[stage]) return RETIRED_STAGES[stage].owner;
  return ONBOARDING_STEPS.find((step) => step.stage === stage)?.owner ?? "Onboarding clerk";
}

/** A file that has finished, one way or the other, moves no further. */
export function stageIsFinal(stage: string | undefined): boolean {
  return stage === "ACTIVE" || stage === "REJECTED";
}
