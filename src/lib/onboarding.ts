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

/** The happy path, in order. ON_HOLD and REJECTED sit off it. */
export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    stage: "CAPTURE",
    label: "KYC verification",
    blurb: "Build the file and collect identity documents",
    owner: "Onboarding officer",
  },
  {
    stage: "SCREENING",
    label: "Screening",
    blurb: "Screen for adverse findings",
    owner: "Compliance",
  },
  {
    stage: "RISK_ASSESSMENT",
    label: "Risk assessment",
    blurb: "AML, sanctions/PEP, source of funds",
    owner: "Compliance",
  },
  {
    stage: "LEGAL_APPROVAL",
    label: "Approval",
    blurb: "Approve, send back, or decline",
    owner: "Legal",
  },
  {
    stage: "ACTIVATION",
    label: "Activation",
    blurb: "Execute the agreement and mandate",
    owner: "Finance",
  },
  {
    stage: "ACTIVE",
    label: "Active",
    blurb: "On the books",
    owner: "—",
  },
];

/** Where a stage sits on the happy path, or -1 for one that is off it. */
export function stageIndex(stage: string | undefined): number {
  return ONBOARDING_STEPS.findIndex((step) => step.stage === stage);
}

export function stageLabel(stage: string | undefined): string {
  if (stage === "ON_HOLD") return "On hold";
  if (stage === "REJECTED") return "Declined";
  return ONBOARDING_STEPS.find((step) => step.stage === stage)?.label ?? "Not started";
}

/**
 * The desk a file is waiting on. A held file is compliance's to review, which
 * the happy-path list has no row for.
 */
export function stageOwner(stage: string | undefined): string {
  if (stage === "ON_HOLD") return "Compliance";
  if (stage === "REJECTED" || stage === "ACTIVE") return "—";
  return ONBOARDING_STEPS.find((step) => step.stage === stage)?.owner ?? "Onboarding officer";
}

/** A file that has finished, one way or the other, moves no further. */
export function stageIsFinal(stage: string | undefined): boolean {
  return stage === "ACTIVE" || stage === "REJECTED";
}
