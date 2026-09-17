"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { ClientType, OnboardingStatus, RiskTolerance } from "@/lib/types";

const RISK_LEVELS: RiskTolerance[] = ["Conservative", "Moderate", "Aggressive"];
const STATUSES: OnboardingStatus[] = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"];

/**
 * What the name and registration fields mean for each client type. An
 * individual is identified by a legal name and an ID or passport; a company by
 * its registered name and company number; a pension scheme by its registered
 * name and the number the Retirement Benefits Authority issued it. The latter
 * two travel to the API on the same `company_name` / `registration_number`
 * fields, since a scheme keeps its disclosures on the corporate detail record.
 */
const CLIENT_TYPES: Array<{
  value: ClientType;
  label: string;
  nameLabel: string;
  namePlaceholder: string;
  registrationLabel: string;
}> = [
  {
    value: "INDIVIDUAL",
    label: "Individual",
    nameLabel: "Full legal name",
    namePlaceholder: "As shown on ID or passport",
    registrationLabel: "ID / passport number",
  },
  {
    value: "CORPORATE",
    label: "Corporate",
    nameLabel: "Company name",
    namePlaceholder: "As registered",
    registrationLabel: "Registration number",
  },
  {
    value: "PENSION",
    label: "Pension scheme",
    nameLabel: "Scheme name",
    namePlaceholder: "As registered with the RBA",
    registrationLabel: "RBA registration number",
  },
];

export function AddClientModal() {
  const router = useRouter();
  const { user, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [clientType, setClientType] = useState<ClientType>("INDIVIDUAL");
  const [risk, setRisk] = useState<RiskTolerance>("Moderate");
  const [status, setStatus] = useState<OnboardingStatus>("PENDING");
  const [name, setName] = useState("");
  const [registration, setRegistration] = useState("");
  const [kraPin, setKraPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Shown disabled rather than hidden, so a read-only role can see the action
  // exists and why it is unavailable.
  if (!can(PERMISSIONS.clientsWrite)) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.clientsWrite} permission`}
      >
        ＋ Add Client
      </button>
    );
  }

  const isIndividual = clientType === "INDIVIDUAL";
  const typeFields = CLIENT_TYPES.find((type) => type.value === clientType) ?? CLIENT_TYPES[0];

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      await createClient({
        client_type: clientType,
        risk_tolerance: risk,
        onboarding_status: status,
        kra_pin: kraPin || undefined,
        ...(isIndividual
          ? { full_legal_name: name, id_passport_number: registration || undefined }
          : { company_name: name, registration_number: registration || undefined }),
      });
      setOpen(false);
      setName("");
      setRegistration("");
      setKraPin("");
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
        description="Creates the master profile and its type-specific disclosures in one transaction."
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
            <Select
              value={clientType}
              onChange={(event) => setClientType(event.target.value as ClientType)}
            >
              {CLIENT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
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

          <Field label={typeFields.nameLabel} full>
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={typeFields.namePlaceholder}
            />
          </Field>

          <Field label={typeFields.registrationLabel}>
            <Input
              value={registration}
              onChange={(event) => setRegistration(event.target.value)}
            />
          </Field>

          <Field label="KRA PIN">
            <Input value={kraPin} onChange={(event) => setKraPin(event.target.value)} />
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

          <Field label="Account officer" hint="Taken from your signed-in session.">
            <Input value={user.name} readOnly />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
