"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { FileDropZone, queueFile, type QueuedFile } from "@/components/ui/file-drop";
import {
  Field,
  FormError,
  FormGrid,
  FormSuccess,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { createClient, updateClient, uploadKycDocument } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type {
  BeneficialOwnerPayload,
  ClientFormPayload,
  ClientType,
  InvestmentHorizon,
  InvestmentObjectiveName,
  KycDocumentType,
  OnboardingSource,
  OnboardingStatus,
  RiskTolerance,
} from "@/lib/types";
import { KYC_APPROVAL_THRESHOLD } from "@/lib/types";

/*
 * The CLIENT ONBOARDING FORM, section by section. Section 1 picks the client
 * type, which decides whether Section 2 (individual) or Section 3 (corporate
 * or pension scheme) is shown; Section 4 and Parts B to D apply to everyone.
 * Only the client's name is mandatory — a form can be captured before every
 * blank is known and completed later — but approval (Part D) needs the Part B
 * and Part C signatures, which the API enforces as well.
 *
 * The Part D documents checklist is a drop zone per document: the client's
 * KRA PIN certificate and ID, or a company's KRA PIN certificate, CR12 and
 * one ID per director listed in Section 3. The profile is created first and
 * the copies are then uploaded one by one, so a failed upload leaves the
 * client saved and the file marked for a retry rather than losing the form.
 *
 * Approval is gated: a new client is only approved once the file scores 98%
 * on the KYC checklist, which the documents are part of. So when "Approved"
 * is chosen the profile is saved pending, the copies uploaded, and the
 * approval sent last; if the file falls short the client stays pending and
 * the message says what is outstanding. A pre-existing client captured from
 * a hard-copy file was approved on paper already and is not gated.
 */

const RISK_LEVELS: Array<{ value: RiskTolerance; label: string }> = [
  {
    value: "Conservative",
    label: "Conservative — low risk, stable returns, minimal fluctuation",
  },
  {
    value: "Moderate",
    label: "Moderate — balanced; some risk for potentially higher returns",
  },
  {
    value: "Aggressive",
    label: "Aggressive — significant risk for substantial returns",
  },
];

const HORIZONS: Array<{ value: InvestmentHorizon; label: string }> = [
  { value: "SHORT_TERM", label: "Short-term (less than 1 year)" },
  { value: "MEDIUM_TERM", label: "Medium-term (1–5 years)" },
  { value: "LONG_TERM", label: "Long-term (more than 5 years)" },
];

const OBJECTIVES: Array<{ value: InvestmentObjectiveName; label: string }> = [
  { value: "Capital Growth", label: "Capital growth" },
  {
    value: "Income Generation",
    label: "Income generation (dividends, interest)",
  },
  { value: "Capital Preservation", label: "Capital preservation" },
  { value: "Diversification", label: "Diversification" },
  { value: "Short-term Speculation", label: "Short-term speculation" },
  { value: "Other", label: "Other (please specify)" },
];

const STATUSES: Array<{ value: OnboardingStatus; label: string }> = [
  { value: "PENDING", label: "Pending — not yet decided" },
  { value: "ACTIVE", label: "Approved" },
  { value: "REJECTED", label: "Declined" },
  { value: "SUSPENDED", label: "Suspended" },
];

const SOURCES: Array<{ value: OnboardingSource; label: string; hint: string }> = [
  {
    value: "NEW",
    label: "New client",
    hint: `Approved only once the file scores ${KYC_APPROVAL_THRESHOLD}% on the KYC checklist.`,
  },
  {
    value: "HARD_COPY",
    label: "Pre-existing client — from hard-copy file",
    hint: "Already a client on paper. Not gated on KYC; monitoring flags what the file lacks.",
  },
];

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
    label: "Individual client",
    nameLabel: "Full legal name",
    namePlaceholder: "As shown on ID or passport",
    registrationLabel: "National ID / passport number",
  },
  {
    value: "CORPORATE",
    label: "Corporate client",
    nameLabel: "Full legal name of company",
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

type Owner = {
  /** Client-side only: keeps the director's ID-upload slot with the director. */
  uid: string;
  full_legal_name: string;
  nationality: string;
  kra_pin: string;
  id_passport_number: string;
  residential_address: string;
  ownership_percentage: string;
};

let ownerSeq = 0;
const newOwner = (): Owner => ({
  uid: `o${++ownerSeq}`,
  full_legal_name: "",
  nationality: "",
  kra_pin: "",
  id_passport_number: "",
  residential_address: "",
  ownership_percentage: "",
});

/**
 * One drop zone of the documents checklist. Directors' ID slots are derived
 * from the Section 3 rows, so adding a director adds a slot for their ID.
 */
type DocumentSlot = {
  key: string;
  type: KycDocumentType;
  label: string;
  hint?: string;
  /** Sent as the item's description — the director's name for their ID. */
  description?: string;
  /** "Other" documents each carry their own description, typed per file. */
  describeEach?: boolean;
  /** The document runs out — an ID, a CR12 — so each file takes an expiry date. */
  expires?: boolean;
};

function documentSlots(clientType: ClientType, owners: Owner[]): DocumentSlot[] {
  if (clientType === "INDIVIDUAL") {
    return [
      { key: "kra", type: "KRA PIN Certificate", label: "KRA PIN certificate" },
      {
        key: "id",
        type: "National ID / Passport",
        label: "Copy of national ID / passport",
        hint: "Front and back of the ID, or the passport's bio page. Enter the expiry so monitoring can watch it.",
        expires: true,
      },
      {
        key: "other",
        type: "Other",
        label: "Other supporting documents",
        describeEach: true,
      },
    ];
  }
  return [
    { key: "kra", type: "KRA PIN Certificate", label: "KRA PIN certificate" },
    {
      key: "cr12",
      type: "CR12",
      label: "CR12",
      hint: "Enter the date the CR12 is treated as stale so monitoring can flag it.",
      expires: true,
    },
    ...owners.map((owner, index) => ({
      key: `director:${owner.uid}`,
      type: "Director / Beneficial Owner ID" as const,
      label: `ID / passport — ${owner.full_legal_name.trim() || `director / owner ${index + 1}`}`,
      description: owner.full_legal_name.trim() || `Director / owner ${index + 1}`,
      expires: true,
    })),
    {
      key: "other",
      type: "Other",
      label: "Other supporting documents",
      describeEach: true,
    },
  ];
}

const EMPTY_BANK = {
  bank_name: "",
  account_name: "",
  account_number: "",
  swift_bic_code: "",
};

/** Every text blank on the form, keyed by the API field it lands on. */
type TextFields = Omit<
  ClientFormPayload,
  | "client_type"
  | "onboarding_source"
  | "beneficial_owners"
  | "bank_account"
  | "objectives"
  | "investment_horizon"
  | "risk_tolerance"
  | "has_prior_investment_experience"
  | "declaration_accepted"
  | "authorised_signatory_confirmed"
  | "company_seal_affixed"
  | "terms_accepted"
  | "onboarding_status"
>;
type TextField = keyof TextFields;

const today = () => new Date().toISOString().slice(0, 10);

function initialText(): Record<TextField, string> {
  return {
    full_legal_name: "",
    date_of_birth: "",
    nationality: "",
    id_passport_number: "",
    issuing_authority_and_date: "",
    residential_address: "",
    city: "",
    county: "",
    mailing_address: "",
    mailing_city: "",
    mailing_postal_code: "",
    mobile_number: "",
    email_address: "",
    occupation: "",
    employer_name: "",
    company_name: "",
    registration_number: "",
    date_of_incorporation: "",
    place_of_incorporation: "",
    registered_office_address: "",
    registered_office_city: "",
    registered_office_county: "",
    business_address: "",
    business_city: "",
    business_postal_code: "",
    primary_contact_name: "",
    primary_contact_designation: "",
    primary_contact_mobile: "",
    primary_contact_email: "",
    nature_of_business: "",
    kra_pin: "",
    source_of_funds: "",
    other_objective: "",
    prior_investment_experience: "",
    declaration_signatory_name: "",
    declaration_signed_on: "",
    terms_signatory_name: "",
    terms_signed_on: "",
    date_received: today(),
    remarks: "",
    legacy_file_reference: "",
    original_onboarding_date: "",
  };
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="card-title !mb-1">{title}</h3>
      {note ? <p className="muted mt-0 mb-3">{note}</p> : null}
      {children}
    </section>
  );
}

function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 py-1 text-[11px] cursor-pointer">
      <input
        type="checkbox"
        className="accent-gold mt-0.5"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

export function AddClientModal() {
  const router = useRouter();
  const { user, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Section 1
  const [clientType, setClientType] = useState<ClientType>("INDIVIDUAL");
  const [source, setSource] = useState<OnboardingSource>("NEW");
  // Every text blank of Sections 2–3 and Parts B–D
  const [text, setText] = useState<Record<TextField, string>>(initialText);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [bank, setBank] = useState(EMPTY_BANK);
  // Section 4
  const [objectives, setObjectives] = useState<Set<InvestmentObjectiveName>>(new Set());
  const [horizon, setHorizon] = useState<InvestmentHorizon | "">("");
  const [risk, setRisk] = useState<RiskTolerance>("Moderate");
  const [hasExperience, setHasExperience] = useState(false);
  // Parts B and C
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [authorisedConfirmed, setAuthorisedConfirmed] = useState(false);
  const [sealAffixed, setSealAffixed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  // Part D
  const [status, setStatus] = useState<OnboardingStatus>("PENDING");
  // Part D documents checklist: queued copies per slot, and the description
  // typed for each "Other" file.
  const [queued, setQueued] = useState<Record<string, QueuedFile[]>>({});
  const [descriptions, setDescriptions] = useState<Record<string, string>>({});
  const [expiries, setExpiries] = useState<Record<string, string>>({});
  // A new client chosen as "Approved" is saved pending, has its copies
  // uploaded, and is approved last — so the approval is what remains once
  // every copy is up.
  const [approvalPending, setApprovalPending] = useState(false);
  // Set once the profile is saved. From then on the form is read-only and
  // the button retries whatever copies are still to upload.
  const [createdId, setCreatedId] = useState<string | null>(null);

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
  const field = (name: TextField) => ({
    value: text[name],
    onChange: (event: { target: { value: string } }) =>
      setText((current) => ({ ...current, [name]: event.target.value })),
  });

  function reset() {
    setClientType("INDIVIDUAL");
    setText(initialText());
    setOwners([]);
    setBank(EMPTY_BANK);
    setObjectives(new Set());
    setHorizon("");
    setRisk("Moderate");
    setHasExperience(false);
    setDeclarationAccepted(false);
    setAuthorisedConfirmed(false);
    setSealAffixed(false);
    setTermsAccepted(false);
    setStatus("PENDING");
    setQueued({});
    setDescriptions({});
    setExpiries({});
    setSource("NEW");
    setApprovalPending(false);
    setCreatedId(null);
    setError(null);
  }

  function close() {
    setOpen(false);
    if (createdId) {
      // The profile exists whatever happened to the copies; show it.
      reset();
      router.refresh();
    }
  }

  function addFiles(slotKey: string, files: File[]) {
    setQueued((current) => ({
      ...current,
      [slotKey]: [...(current[slotKey] ?? []), ...files.map(queueFile)],
    }));
  }

  function removeFile(slotKey: string, id: string) {
    setQueued((current) => ({
      ...current,
      [slotKey]: (current[slotKey] ?? []).filter((item) => item.id !== id),
    }));
  }

  function markFile(slotKey: string, id: string, patch: Partial<QueuedFile>) {
    setQueued((current) => ({
      ...current,
      [slotKey]: (current[slotKey] ?? []).map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    }));
  }

  /** Sends every copy not yet uploaded, one at a time; returns how many failed. */
  async function uploadQueued(clientId: string): Promise<number> {
    let failures = 0;
    for (const slot of documentSlots(clientType, owners)) {
      for (const item of queued[slot.key] ?? []) {
        if (item.status === "uploaded") continue;
        const description = slot.describeEach ? descriptions[item.id]?.trim() : slot.description;
        if (slot.describeEach && !description) {
          failures += 1;
          markFile(slot.key, item.id, {
            status: "failed",
            error: "Say what the document is",
          });
          continue;
        }
        markFile(slot.key, item.id, { status: "uploading", error: undefined });
        try {
          await uploadKycDocument(clientId, item.file, {
            document_type: slot.type,
            description,
            expires_at: slot.expires ? expiries[item.id] || undefined : undefined,
          });
          markFile(slot.key, item.id, { status: "uploaded" });
        } catch (cause) {
          failures += 1;
          markFile(slot.key, item.id, {
            status: "failed",
            error: cause instanceof ApiError ? cause.message : "Upload failed",
          });
        }
      }
    }
    return failures;
  }

  const pendingUploads = Object.values(queued)
    .flat()
    .filter((item) => item.status !== "uploaded").length;

  function toggleObjective(name: InvestmentObjectiveName, on: boolean) {
    setObjectives((current) => {
      const next = new Set(current);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  }

  /** Drops the director and whatever was queued for their ID slot. */
  function removeOwner(uid: string) {
    setOwners((current) => current.filter((owner) => owner.uid !== uid));
    setQueued((current) => {
      const next = { ...current };
      delete next[`director:${uid}`];
      return next;
    });
  }

  function updateOwner(index: number, patch: Partial<Owner>) {
    setOwners((current) =>
      current.map((owner, i) => (i === index ? { ...owner, ...patch } : owner)),
    );
  }

  /** Blank strings are left out so the API stores nothing rather than "". */
  function payload(): ClientFormPayload & { client_type: ClientType } {
    const filled: Partial<Record<TextField, string>> = {};
    for (const [key, value] of Object.entries(text) as Array<[TextField, string]>) {
      if (value.trim()) filled[key] = value.trim();
    }

    const bankFilled = Object.values(bank).some((value) => value.trim());
    const ownersFilled = owners.filter((owner) =>
      Object.values(owner).some((value) => value.trim()),
    );

    // A new client cannot be approved before the copies are filed, so the
    // approval is held back and sent after the uploads.
    const holdApproval = source === "NEW" && status === "ACTIVE";

    return {
      client_type: clientType,
      onboarding_source: source,
      ...filled,
      ...(isIndividual
        ? {}
        : {
            beneficial_owners: ownersFilled.map<BeneficialOwnerPayload>((owner) => ({
              full_legal_name: owner.full_legal_name.trim(),
              nationality: owner.nationality.trim() || undefined,
              kra_pin: owner.kra_pin.trim() || undefined,
              id_passport_number: owner.id_passport_number.trim() || undefined,
              residential_address: owner.residential_address.trim() || undefined,
              ownership_percentage: owner.ownership_percentage.trim()
                ? Number(owner.ownership_percentage)
                : 0,
            })),
            authorised_signatory_confirmed: authorisedConfirmed,
            company_seal_affixed: sealAffixed,
          }),
      ...(bankFilled ? { bank_account: bank } : {}),
      objectives: [...objectives],
      ...(horizon ? { investment_horizon: horizon } : {}),
      risk_tolerance: risk,
      has_prior_investment_experience: hasExperience,
      declaration_accepted: declarationAccepted,
      terms_accepted: termsAccepted,
      onboarding_status: holdApproval ? "PENDING" : status,
    };
  }

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      let clientId = createdId;
      let approveAfter = approvalPending;
      if (!clientId) {
        const body = payload();
        const client = await createClient(body);
        clientId = client.client_id;
        setCreatedId(clientId);
        approveAfter = source === "NEW" && status === "ACTIVE";
        setApprovalPending(approveAfter);
      }
      const failures = await uploadQueued(clientId);
      if (failures > 0) {
        setError(
          `The client profile is saved, but ${failures} ${failures === 1 ? "copy" : "copies"} could not be uploaded. Fix the files marked Failed and retry, or close and file them later.`,
        );
        return;
      }
      if (approveAfter) {
        try {
          await updateClient(clientId, { onboarding_status: "ACTIVE" });
          setApprovalPending(false);
        } catch (cause) {
          // The file scores below the threshold: the client stays pending
          // and the message says what is outstanding.
          setError(
            `${cause instanceof ApiError ? cause.message : "Approval was refused"}. The client is saved as pending — file what is outstanding from the client's page, then approve.`,
          );
          setApprovalPending(false);
          return;
        }
      }
      setOpen(false);
      reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the client profile");
    } finally {
      setPending(false);
    }
  }

  const buttonLabel = pending
    ? createdId
      ? "Uploading…"
      : "Saving…"
    : createdId
      ? pendingUploads > 0
        ? `Retry ${pendingUploads} upload${pendingUploads === 1 ? "" : "s"}`
        : "Approve"
      : pendingUploads > 0
        ? `Save and upload ${pendingUploads} ${pendingUploads === 1 ? "copy" : "copies"}`
        : "Save onboarding form";

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Add Client
      </button>

      <Modal
        open={open}
        onClose={close}
        title="Client Onboarding Form"
        description="Captured in one transaction. Only the client's name is required now; the rest can be completed as documents arrive."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={close} disabled={pending}>
              {createdId ? "Close" : "Cancel"}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onSubmit}
              disabled={pending || (createdId !== null && pendingUploads === 0 && !approvalPending)}
            >
              {buttonLabel}
            </button>
          </>
        }
      >
        {createdId ? (
          <FormSuccess message="Client profile saved. Only the documents checklist below can still change." />
        ) : null}

        {/* The profile cannot be edited here once saved; only the copies can
            still be uploaded. A disabled fieldset greys every input in one go. */}
        <fieldset disabled={createdId !== null} className="block border-0 p-0 m-0 min-w-0">
          {/* ---- PART A: CLIENT INFORMATION ---- */}
          <Section title="Section 1 · Client type">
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
              <Field
                label="Onboarding"
                hint={SOURCES.find((option) => option.value === source)?.hint}
              >
                <Select
                  value={source}
                  onChange={(event) => setSource(event.target.value as OnboardingSource)}
                >
                  {SOURCES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              {source === "HARD_COPY" ? (
                <>
                  <Field label="Hard-copy file reference">
                    <Input placeholder="e.g. HC-0042" {...field("legacy_file_reference")} />
                  </Field>
                  <Field
                    label="Original onboarding date"
                    hint="When the client was first onboarded on paper."
                  >
                    <Input type="date" {...field("original_onboarding_date")} />
                  </Field>
                </>
              ) : null}
            </FormGrid>
          </Section>

          {isIndividual ? (
            <Section title="Section 2 · Individual client details">
              <FormGrid>
                <Field label={typeFields.nameLabel} full>
                  <Input
                    required
                    placeholder={typeFields.namePlaceholder}
                    {...field("full_legal_name")}
                  />
                </Field>
                <Field label="Date of birth">
                  <Input type="date" {...field("date_of_birth")} />
                </Field>
                <Field label="Nationality">
                  <Input {...field("nationality")} />
                </Field>
                <Field label="KRA PIN">
                  <Input {...field("kra_pin")} />
                </Field>
                <Field label={typeFields.registrationLabel}>
                  <Input {...field("id_passport_number")} />
                </Field>
                <Field label="Issuing authority & date" full>
                  <Input
                    placeholder="e.g. Registrar of Persons, 2010-03-01"
                    {...field("issuing_authority_and_date")}
                  />
                </Field>
                <Field label="Residential physical address" full>
                  <Input {...field("residential_address")} />
                </Field>
                <Field label="City">
                  <Input {...field("city")} />
                </Field>
                <Field label="County">
                  <Input {...field("county")} />
                </Field>
                <Field label="Mailing address (if different)" full>
                  <Input {...field("mailing_address")} />
                </Field>
                <Field label="Mailing city">
                  <Input {...field("mailing_city")} />
                </Field>
                <Field label="Postal code">
                  <Input {...field("mailing_postal_code")} />
                </Field>
                <Field label="Mobile number">
                  <Input type="tel" {...field("mobile_number")} />
                </Field>
                <Field label="Email address">
                  <Input type="email" {...field("email_address")} />
                </Field>
                <Field label="Occupation / profession">
                  <Input {...field("occupation")} />
                </Field>
                <Field label="Employer name (if applicable)">
                  <Input {...field("employer_name")} />
                </Field>
                <Field
                  label="Source of funds"
                  full
                  hint="e.g. Salary, Business Income, Inheritance"
                >
                  <Input {...field("source_of_funds")} />
                </Field>
              </FormGrid>
            </Section>
          ) : (
            <Section title="Section 3 · Corporate client details">
              <FormGrid>
                <Field label={typeFields.nameLabel} full>
                  <Input
                    required
                    placeholder={typeFields.namePlaceholder}
                    {...field("company_name")}
                  />
                </Field>
                <Field label={typeFields.registrationLabel}>
                  <Input {...field("registration_number")} />
                </Field>
                <Field label="KRA PIN">
                  <Input {...field("kra_pin")} />
                </Field>
                <Field label="Date of incorporation">
                  <Input type="date" {...field("date_of_incorporation")} />
                </Field>
                <Field label="Place of incorporation">
                  <Input {...field("place_of_incorporation")} />
                </Field>
                <Field label="Registered office address" full>
                  <Input {...field("registered_office_address")} />
                </Field>
                <Field label="City">
                  <Input {...field("registered_office_city")} />
                </Field>
                <Field label="County">
                  <Input {...field("registered_office_county")} />
                </Field>
                <Field label="Business physical address (if different)" full>
                  <Input {...field("business_address")} />
                </Field>
                <Field label="Business city">
                  <Input {...field("business_city")} />
                </Field>
                <Field label="Postal code">
                  <Input {...field("business_postal_code")} />
                </Field>
                <Field label="Primary contact person name">
                  <Input {...field("primary_contact_name")} />
                </Field>
                <Field label="Primary contact designation">
                  <Input
                    placeholder="e.g. Finance Director"
                    {...field("primary_contact_designation")}
                  />
                </Field>
                <Field label="Primary contact mobile number">
                  <Input type="tel" {...field("primary_contact_mobile")} />
                </Field>
                <Field label="Primary contact email address">
                  <Input type="email" {...field("primary_contact_email")} />
                </Field>
                <Field label="Nature of business / industry">
                  <Input {...field("nature_of_business")} />
                </Field>
                <Field label="Source of funds">
                  <Input {...field("source_of_funds")} />
                </Field>
              </FormGrid>

              <div className="mt-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="field-label !mb-0">Directors / beneficial owners</span>
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-2 text-[11px]"
                    onClick={() => setOwners((current) => [...current, newOwner()])}
                  >
                    ＋ Add director / owner
                  </button>
                </div>
                {owners.length === 0 ? <p className="muted mt-1 mb-0">None listed yet.</p> : null}
                {owners.map((owner, index) => (
                  <div
                    key={owner.uid}
                    className="border border-[var(--color-line)] rounded-md p-3 mt-2"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="label">Director / owner {index + 1}</span>
                      <button
                        type="button"
                        className="border-0 bg-transparent text-muted cursor-pointer text-[11px]"
                        onClick={() => removeOwner(owner.uid)}
                      >
                        Remove
                      </button>
                    </div>
                    <FormGrid>
                      <Field label="Full legal name" full>
                        <Input
                          value={owner.full_legal_name}
                          onChange={(event) =>
                            updateOwner(index, {
                              full_legal_name: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Nationality">
                        <Input
                          value={owner.nationality}
                          onChange={(event) =>
                            updateOwner(index, {
                              nationality: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="KRA PIN">
                        <Input
                          value={owner.kra_pin}
                          onChange={(event) => updateOwner(index, { kra_pin: event.target.value })}
                        />
                      </Field>
                      <Field label="National ID / passport number">
                        <Input
                          value={owner.id_passport_number}
                          onChange={(event) =>
                            updateOwner(index, {
                              id_passport_number: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field
                        label="Percentage of ownership"
                        hint="0 for a director who holds no shares."
                      >
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={owner.ownership_percentage}
                          onChange={(event) =>
                            updateOwner(index, {
                              ownership_percentage: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Residential address" full>
                        <Input
                          value={owner.residential_address}
                          onChange={(event) =>
                            updateOwner(index, {
                              residential_address: event.target.value,
                            })
                          }
                        />
                      </Field>
                    </FormGrid>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Bank account details for fund transfers"
            note="For disbursements and withdrawals. Recorded as the client's primary account."
          >
            <FormGrid>
              <Field label="Bank name">
                <Input
                  value={bank.bank_name}
                  onChange={(event) => setBank({ ...bank, bank_name: event.target.value })}
                />
              </Field>
              <Field label="Account name">
                <Input
                  value={bank.account_name}
                  onChange={(event) => setBank({ ...bank, account_name: event.target.value })}
                />
              </Field>
              <Field label="Account number">
                <Input
                  value={bank.account_number}
                  onChange={(event) => setBank({ ...bank, account_number: event.target.value })}
                />
              </Field>
              <Field label="SWIFT / BIC code" hint="For international transfers.">
                <Input
                  value={bank.swift_bic_code}
                  onChange={(event) => setBank({ ...bank, swift_bic_code: event.target.value })}
                />
              </Field>
            </FormGrid>
          </Section>

          <Section title="Section 4 · Investment objectives and risk profile">
            <span className="field-label">Primary investment objectives (tick all that apply)</span>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              {OBJECTIVES.map((objective) => (
                <Checkbox
                  key={objective.value}
                  checked={objectives.has(objective.value)}
                  onChange={(on) => toggleObjective(objective.value, on)}
                >
                  {objective.label}
                </Checkbox>
              ))}
            </div>
            {objectives.has("Other") ? (
              <div className="mt-1 mb-3">
                <Field label="Other objective — please specify">
                  <Input {...field("other_objective")} />
                </Field>
              </div>
            ) : null}

            <FormGrid>
              <Field label="Investment horizon">
                <Select
                  value={horizon}
                  onChange={(event) => setHorizon(event.target.value as InvestmentHorizon | "")}
                >
                  <option value="">Not stated</option>
                  {HORIZONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Risk tolerance">
                <Select
                  value={risk}
                  onChange={(event) => setRisk(event.target.value as RiskTolerance)}
                >
                  {RISK_LEVELS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Prior investment experience?" full>
                <Select
                  value={hasExperience ? "yes" : "no"}
                  onChange={(event) => setHasExperience(event.target.value === "yes")}
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </Select>
              </Field>
              {hasExperience ? (
                <Field label="If yes, please briefly describe" full>
                  <Textarea rows={2} {...field("prior_investment_experience")} />
                </Field>
              ) : null}
            </FormGrid>
          </Section>

          {/* ---- PART B: DECLARATIONS AND AUTHORIZATIONS ---- */}
          <Section
            title={`Part B · Declaration by ${isIndividual ? "the individual client" : "the authorised signatory"}`}
            note="The client declares the information given is true, accurate and complete, and undertakes to inform the Bank promptly of any change."
          >
            <Checkbox checked={declarationAccepted} onChange={setDeclarationAccepted}>
              The declaration has been signed.
            </Checkbox>
            {!isIndividual ? (
              <>
                <Checkbox checked={authorisedConfirmed} onChange={setAuthorisedConfirmed}>
                  The signatory confirms they are duly authorised by the company to open this
                  account and has provided the corporate resolutions and supporting documents
                  required.
                </Checkbox>
                <Checkbox checked={sealAffixed} onChange={setSealAffixed}>
                  Company seal / stamp affixed.
                </Checkbox>
              </>
            ) : null}
            <FormGrid>
              <Field label="Name (print)">
                <Input {...field("declaration_signatory_name")} />
              </Field>
              <Field label="Date signed">
                <Input type="date" {...field("declaration_signed_on")} />
              </Field>
            </FormGrid>
          </Section>

          {/* ---- PART C: TERMS AND CONDITIONS OF SERVICE ---- */}
          <Section
            title="Part C · Terms and conditions of service"
            note="By signing, the client acknowledges having read, understood and agreed to be bound by the Bank's terms and conditions."
          >
            <Checkbox checked={termsAccepted} onChange={setTermsAccepted}>
              The terms and conditions have been signed.
            </Checkbox>
            <FormGrid>
              <Field label="Name">
                <Input {...field("terms_signatory_name")} />
              </Field>
              <Field label="Date signed">
                <Input type="date" {...field("terms_signed_on")} />
              </Field>
            </FormGrid>
          </Section>

          {/* ---- PART D: BANK USE ONLY ---- */}
          <Section title="Part D · Bank use only">
            <FormGrid>
              <Field label="Account officer" hint="Taken from your signed-in session.">
                <Input value={user.name} readOnly />
              </Field>
              <Field label="Date received">
                <Input type="date" {...field("date_received")} />
              </Field>
              <Field label="Remarks" full>
                <Textarea rows={2} {...field("remarks")} />
              </Field>
              <Field
                label="Decision"
                full
                hint={
                  source === "HARD_COPY"
                    ? "Approval needs the Part B and Part C signatures recorded above. A hard-copy client is not gated on KYC."
                    : `Approval needs the Part B and Part C signatures and a file scoring ${KYC_APPROVAL_THRESHOLD}% on the KYC checklist — it is sent once the copies below are uploaded.`
                }
              >
                <Select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as OnboardingStatus)}
                >
                  {STATUSES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </FormGrid>
          </Section>
        </fieldset>

        <Section
          title="Part D · Documents checklist"
          note={
            isIndividual
              ? "Drop a scanned copy of each document. They are filed against the client once the form is saved."
              : "Drop a scanned copy of each document. Add a director or beneficial owner in Section 3 and a slot for their ID appears here."
          }
        >
          <div className="grid grid-cols-1 gap-3">
            {documentSlots(clientType, owners).map((slot) => (
              <FileDropZone
                key={slot.key}
                label={slot.label}
                hint={slot.hint}
                files={queued[slot.key] ?? []}
                onFiles={(files) => addFiles(slot.key, files)}
                onRemove={(id) => removeFile(slot.key, id)}
                descriptions={slot.describeEach ? descriptions : undefined}
                onDescribe={
                  slot.describeEach
                    ? (id, text) =>
                        setDescriptions((current) => ({
                          ...current,
                          [id]: text,
                        }))
                    : undefined
                }
                expiries={slot.expires ? expiries : undefined}
                onExpire={
                  slot.expires
                    ? (id, date) => setExpiries((current) => ({ ...current, [id]: date }))
                    : undefined
                }
                disabled={pending}
              />
            ))}
          </div>
        </Section>

        <FormError message={error} />
      </Modal>
    </>
  );
}
