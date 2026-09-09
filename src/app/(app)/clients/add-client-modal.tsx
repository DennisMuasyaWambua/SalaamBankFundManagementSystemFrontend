"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/api/clients";
import { ApiError } from "@/lib/api/http";
import { useCurrentUser } from "@/lib/auth/auth-context";
import type { ClientType, OnboardingStatus, RiskTolerance } from "@/lib/types";

const CLIENT_TYPES: ClientType[] = ["INDIVIDUAL", "CORPORATE"];
const RISK_LEVELS: RiskTolerance[] = ["Conservative", "Moderate", "Aggressive"];
const STATUSES: OnboardingStatus[] = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"];

export function AddClientModal() {
  const router = useRouter();
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ClientType>("INDIVIDUAL");
  const [risk, setRisk] = useState<RiskTolerance>("Moderate");
  const [status, setStatus] = useState<OnboardingStatus>("PENDING");
  const [aum, setAum] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      await createClient({ type, risk, status, aum: Number(aum) || 0 });
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the client profile");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Add Client
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New Client Profile"
        description="Creates the master profile. KYC disclosures and bank details are captured against it afterwards."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Creating…" : "Create profile"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Client type">
            <Select value={type} onChange={(event) => setType(event.target.value as ClientType)}>
              {CLIENT_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option === "INDIVIDUAL" ? "Individual" : "Corporate"}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Risk tolerance">
            <Select value={risk} onChange={(event) => setRisk(event.target.value as RiskTolerance)}>
              {RISK_LEVELS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label="Onboarding status">
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value as OnboardingStatus)}
            >
              {STATUSES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label="Opening AUM (KSh)">
            <Input
              inputMode="numeric"
              value={aum}
              onChange={(event) => setAum(event.target.value)}
            />
          </Field>

          <Field label="Account officer" full hint="Taken from your signed-in session.">
            <Input value={user.name} readOnly />
          </Field>
        </FormGrid>

        <FormError message={error} />

        <p className="muted mt-3 mb-0">
          {type === "INDIVIDUAL"
            ? "Individual disclosures (legal name, KRA PIN, ID, address) attach to the profile once the details endpoint is available."
            : "Corporate disclosures (company name, registration, beneficial owners) attach to the profile once the details endpoint is available."}
        </p>
      </Modal>
    </>
  );
}
