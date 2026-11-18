"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { AmlQuestions } from "@/components/clients/aml-questions";
import { AmlScorePanel } from "@/components/clients/aml-score-panel";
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
import { addBankAccount, createClient, updateClient, uploadKycDocument } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { countryOptions } from "@/lib/countries";
import type {
  AmlAnswers,
  BeneficialOwnerPayload,
  ClientFormPayload,
  ClientOrigin,
  ClientProfile,
  ClientType,
  ExpectedProduct,
  InvestmentHorizon,
  InvestmentObjectiveName,
  KycDocumentType,
  OnboardingSource,
  OnboardingStatus,
  RiskTolerance,
  SourceOfFundsCategory,
  TransactionPattern,
} from "@/lib/types";
import {
  EXPECTED_PRODUCTS,
  KYC_APPROVAL_THRESHOLD,
  SOURCE_OF_FUNDS_CATEGORIES,
  TRANSACTION_PATTERNS,
} from "@/lib/types";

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
 *
 * The same form edits a client after onboarding (ClientFormModal in "edit"
 * mode): it opens prefilled and saves only what changed, so a KYC field found
 * missing — a mobile number, a source of funds, a signature — is added by
 * opening the form at that field.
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
    label: "Income generation (dividends, profit)",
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
  /** Feeds Political Exposure: any one owner being a PEP is enough. */
  is_pep: boolean;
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
  is_pep: false,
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

/**
 * The copies a client of this type and origin is asked for. It mirrors the
 * service's own checklist: a KRA PIN certificate is a Kenyan tax registration
 * and a CR12 comes from the Kenyan registry, so a foreign client is offered
 * neither slot — an upload against one would be refused anyway, and a slot
 * that cannot be filled reads as a file that can never be completed.
 */
function documentSlots(
  clientType: ClientType,
  origin: ClientOrigin,
  owners: Owner[],
): DocumentSlot[] {
  const foreign = origin === "FOREIGN";
  const kraSlot: DocumentSlot[] = foreign
    ? []
    : [{ key: "kra", type: "KRA PIN Certificate", label: "KRA PIN certificate" }];

  if (clientType === "INDIVIDUAL") {
    return [
      ...kraSlot,
      {
        key: "id",
        type: "National ID / Passport",
        label: foreign ? "Copy of passport" : "Copy of national ID / passport",
        hint: foreign
          ? "The passport's bio page. Enter the expiry so monitoring can watch it."
          : "Front and back of the ID, or the passport's bio page. Enter the expiry so monitoring can watch it.",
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
    ...kraSlot,
    foreign
      ? {
          key: "coi",
          type: "Certificate of Incorporation",
          label: "Certificate of incorporation",
          hint: "From the registrar of the country the company is incorporated in, in place of a CR12.",
        }
      : {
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
  // Picked in Section 1 and kept in its own state, since the residency
  // answer in Section 2 sets it too.
  | "client_origin"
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
  // AML/CFT/CPF inputs kept in their own state: is_pep is a checkbox,
  // expected_activity_amount a number, same reason as the fields above.
  | "is_pep"
  | "expected_activity_amount"
  // Answers to the senior risk desk's questions: a map keyed by factor code,
  // rendered from the risk model rather than written out on the form.
  | "aml_answers"
  // Not a field on the form but the list of fields an edit emptied, worked
  // out from what the form held when it opened.
  | "clear"
>;
type TextField = keyof TextFields;

const today = () => new Date().toISOString().slice(0, 10);

function initialText(): Record<TextField, string> {
  return {
    full_legal_name: "",
    date_of_birth: "",
    nationality: "",
    residency_status: "",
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
    source_of_funds_category: "",
    expected_product: "",
    transaction_countries: "",
    transaction_pattern: "",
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

/** Renders a classification code ("BUSINESS_INCOME") the way a reader would say it. */
function titleCaseOption(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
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
  id,
  checked,
  onChange,
  children,
}: {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 py-1 text-[11px] cursor-pointer">
      <input
        id={id}
        type="checkbox"
        className="accent-gold mt-0.5"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

/** What the form starts from: blank for a new client, the file for an existing one. */
type FormState = {
  clientType: ClientType;
  origin: ClientOrigin;
  source: OnboardingSource;
  text: Record<TextField, string>;
  owners: Owner[];
  objectives: Set<InvestmentObjectiveName>;
  horizon: InvestmentHorizon | "";
  risk: RiskTolerance;
  hasExperience: boolean;
  declarationAccepted: boolean;
  authorisedConfirmed: boolean;
  sealAffixed: boolean;
  termsAccepted: boolean;
  status: OnboardingStatus;
  isPEP: boolean;
  expectedActivityAmount: string;
  /** Answers to the senior risk desk's questions, keyed by factor code. */
  amlAnswers: AmlAnswers;
};

function blankState(): FormState {
  return {
    clientType: "INDIVIDUAL",
    origin: "LOCAL",
    source: "NEW",
    text: initialText(),
    owners: [],
    objectives: new Set(),
    horizon: "",
    risk: "Moderate",
    hasExperience: false,
    declarationAccepted: false,
    authorisedConfirmed: false,
    sealAffixed: false,
    termsAccepted: false,
    status: "PENDING",
    isPEP: false,
    expectedActivityAmount: "",
    amlAnswers: {},
  };
}

/** The form as the client's file has it, so an edit shows what is on record. */
function stateFrom(client: ClientProfile): FormState {
  const individual = client.individual_details;
  const corporate = client.corporate_details;
  const text = initialText();
  const put = (key: TextField, value: string | null | undefined) => {
    text[key] = value ?? "";
  };
  put("full_legal_name", individual?.full_legal_name);
  put("date_of_birth", individual?.date_of_birth);
  put("nationality", individual?.nationality);
  put("residency_status", individual?.residency_status);
  put("id_passport_number", individual?.id_passport_number);
  put("issuing_authority_and_date", individual?.issuing_authority_and_date);
  put("residential_address", individual?.residential_address);
  put("city", individual?.city);
  put("county", individual?.county);
  put("mailing_address", individual?.mailing_address);
  put("mailing_city", individual?.mailing_city);
  put("mailing_postal_code", individual?.mailing_postal_code);
  put("mobile_number", individual?.mobile_number);
  put("email_address", individual?.email_address);
  put("occupation", individual?.occupation);
  put("employer_name", individual?.employer_name);
  put("company_name", corporate?.company_name);
  put("registration_number", corporate?.registration_number);
  put("date_of_incorporation", corporate?.date_of_incorporation);
  put("place_of_incorporation", corporate?.place_of_incorporation);
  put("registered_office_address", corporate?.registered_office_address);
  put("registered_office_city", corporate?.registered_office_city);
  put("registered_office_county", corporate?.registered_office_county);
  put("business_address", corporate?.business_address);
  put("business_city", corporate?.business_city);
  put("business_postal_code", corporate?.business_postal_code);
  put("primary_contact_name", corporate?.primary_contact_name);
  put("primary_contact_designation", corporate?.primary_contact_designation);
  put("primary_contact_mobile", corporate?.primary_contact_mobile);
  put("primary_contact_email", corporate?.primary_contact_email);
  put("nature_of_business", corporate?.nature_of_business);
  put("kra_pin", individual?.kra_pin ?? corporate?.kra_pin);
  put("source_of_funds", individual?.source_of_funds ?? corporate?.source_of_funds);
  put("source_of_funds_category", client.aml_profile?.source_of_funds_category);
  put("expected_product", client.aml_profile?.expected_product);
  put("transaction_countries", client.aml_profile?.transaction_countries);
  put("transaction_pattern", client.aml_profile?.transaction_pattern);
  put(
    "other_objective",
    client.investment_goals?.find((goal) => goal.objective_name === "Other")?.details,
  );
  put("prior_investment_experience", client.prior_investment_experience);
  put("declaration_signatory_name", client.declaration_signatory_name);
  put("declaration_signed_on", client.declaration_signed_on);
  put("terms_signatory_name", client.terms_signatory_name);
  put("terms_signed_on", client.terms_signed_on);
  put("date_received", client.date_received);
  put("remarks", client.remarks);
  put("legacy_file_reference", client.legacy_file_reference);
  put("original_onboarding_date", client.original_onboarding_date);

  const knownHorizons: string[] = HORIZONS.map((option) => option.value);
  const knownRisks: string[] = RISK_LEVELS.map((option) => option.value);
  return {
    clientType: (client.client_type as ClientType) || "INDIVIDUAL",
    origin: (client.client_origin as ClientOrigin) || "LOCAL",
    source: client.onboarding_source === "HARD_COPY" ? "HARD_COPY" : "NEW",
    text,
    owners: (corporate?.beneficial_owners ?? []).map((owner) => ({
      uid: owner.owner_id,
      full_legal_name: owner.full_legal_name ?? "",
      nationality: owner.nationality ?? "",
      kra_pin: owner.kra_pin ?? "",
      id_passport_number: owner.id_passport_number ?? "",
      residential_address: owner.residential_address ?? "",
      ownership_percentage:
        owner.ownership_percentage === undefined || owner.ownership_percentage === null
          ? ""
          : String(owner.ownership_percentage),
      is_pep: owner.is_pep ?? false,
    })),
    objectives: new Set(
      (client.investment_goals ?? []).map((goal) => goal.objective_name as InvestmentObjectiveName),
    ),
    horizon: knownHorizons.includes(client.investment_horizon ?? "")
      ? (client.investment_horizon as InvestmentHorizon)
      : "",
    risk: knownRisks.includes(client.risk_tolerance)
      ? (client.risk_tolerance as RiskTolerance)
      : "Moderate",
    hasExperience: client.has_prior_investment_experience ?? false,
    declarationAccepted: client.declaration_accepted ?? false,
    authorisedConfirmed: client.authorised_signatory_confirmed ?? false,
    sealAffixed: client.company_seal_affixed ?? false,
    termsAccepted: client.terms_accepted ?? false,
    status: (client.onboarding_status as OnboardingStatus) || "PENDING",
    isPEP: client.aml_profile?.is_pep ?? false,
    amlAnswers: Object.fromEntries(
      (client.aml_answers ?? []).map((answer) => [answer.factor_code, answer.value]),
    ) as AmlAnswers,
    expectedActivityAmount:
      client.aml_profile?.expected_activity_amount === undefined ||
      client.aml_profile?.expected_activity_amount === null ||
      client.aml_profile?.expected_activity_amount === 0
        ? ""
        : String(client.aml_profile.expected_activity_amount),
  };
}

/**
 * The element id a KYC requirement key opens the form at. Text fields are
 * `field:<name>`; the few requirements that are not one blank map onto the
 * control that satisfies them.
 */
export function focusTargetId(requirementKey: string): string {
  const [, name = ""] = requirementKey.split(":");
  const aliases: Record<string, string> = {
    bank_account: "bank_name",
    beneficial_owners: "owners",
    declaration: "declaration_accepted",
    terms: "terms_accepted",
    authorised_signatory: "authorised_signatory_confirmed",
  };
  return `onboarding-${aliases[name] ?? name}`;
}

export function AddClientModal() {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);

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

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Add Client
      </button>
      {/* Mounted only while open, so each onboarding starts from a blank form. */}
      {open ? <ClientFormModal mode="create" onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * The onboarding form in a modal. In "create" mode it onboards a client;
 * in "edit" mode it opens prefilled from `client` and saves what changed —
 * optionally scrolled to the control named by a KYC requirement key.
 */
export function ClientFormModal({
  mode,
  client,
  focus,
  onClose,
}: {
  mode: "create" | "edit";
  client?: ClientProfile;
  focus?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const editing = mode === "edit";
  const [initial] = useState<FormState>(() =>
    editing && client ? stateFrom(client) : blankState(),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Section 1
  const [clientType, setClientType] = useState<ClientType>(initial.clientType);
  const [origin, setOrigin] = useState<ClientOrigin>(initial.origin);
  const [source, setSource] = useState<OnboardingSource>(initial.source);
  // Every text blank of Sections 2–3 and Parts B–D
  const [text, setText] = useState<Record<TextField, string>>(initial.text);
  const [owners, setOwners] = useState<Owner[]>(initial.owners);
  // Whether the directors list was touched: on an edit it is only replaced
  // when it was, so untouched directors keep their ids (and their alerts).
  const [ownersDirty, setOwnersDirty] = useState(false);
  const [bank, setBank] = useState(EMPTY_BANK);
  // Section 4
  const [objectives, setObjectives] = useState<Set<InvestmentObjectiveName>>(initial.objectives);
  const [horizon, setHorizon] = useState<InvestmentHorizon | "">(initial.horizon);
  const [risk, setRisk] = useState<RiskTolerance>(initial.risk);
  const [hasExperience, setHasExperience] = useState(initial.hasExperience);
  // Parts B and C
  const [declarationAccepted, setDeclarationAccepted] = useState(initial.declarationAccepted);
  const [authorisedConfirmed, setAuthorisedConfirmed] = useState(initial.authorisedConfirmed);
  const [sealAffixed, setSealAffixed] = useState(initial.sealAffixed);
  const [termsAccepted, setTermsAccepted] = useState(initial.termsAccepted);
  // AML/CFT/CPF inputs: fixed classification buckets, not risk judgements —
  // saving the form recomputes the customer's AML/CFT/CPF assessment from
  // whichever of these, and the text ones above, are filled in.
  const [isPEP, setIsPEP] = useState(initial.isPEP);
  // Answers to the questions the senior risk officer added, keyed by factor
  // code. An empty string is "not stated", which the API reads as clearing
  // the answer — so an edit that blanks one puts the factor back to its
  // default rating rather than leaving the old answer behind.
  const [amlAnswers, setAmlAnswers] = useState<AmlAnswers>(initial.amlAnswers);
  const [expectedActivityAmount, setExpectedActivityAmount] = useState(
    initial.expectedActivityAmount,
  );
  // Part D
  const [status, setStatus] = useState<OnboardingStatus>(initial.status);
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

  // Opened at a particular field — the one a KYC requirement found missing.
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(focusTargetId(focus));
      if (!target) return;
      target.scrollIntoView({ block: "center" });
      if (target instanceof HTMLElement) target.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const isIndividual = clientType === "INDIVIDUAL";
  const typeFields = CLIENT_TYPES.find((type) => type.value === clientType) ?? CLIENT_TYPES[0];
  const existingBank = editing ? client?.bank_accounts?.[0] : undefined;
  const field = (name: TextField) => ({
    id: `onboarding-${name}`,
    value: text[name],
    onChange: (event: { target: { value: string } }) =>
      setText((current) => ({ ...current, [name]: event.target.value })),
  });

  function close() {
    onClose();
    if (createdId) {
      // The profile exists whatever happened to the copies; show it.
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
    for (const slot of documentSlots(clientType, origin, owners)) {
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
    setOwnersDirty(true);
    setOwners((current) => current.filter((owner) => owner.uid !== uid));
    setQueued((current) => {
      const next = { ...current };
      delete next[`director:${uid}`];
      return next;
    });
  }

  function updateOwner(index: number, patch: Partial<Owner>) {
    setOwnersDirty(true);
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
      Object.values(owner).some((value) => (typeof value === "string" ? value.trim() : value)),
    );

    // A client onboarded here has their decision made by the process, so this
    // form never sends one: it would be refused, and the form has no business
    // overwriting where the file has got to. A pre-existing client is still
    // recorded directly, decision and all.
    const recordsDecision = source === "HARD_COPY";

    return {
      client_type: clientType,
      client_origin: origin,
      onboarding_source: source,
      ...(filled as Partial<ClientFormPayload>),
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
              is_pep: owner.is_pep,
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
      ...(recordsDecision ? { onboarding_status: status } : {}),
      is_pep: isPEP,
      ...(expectedActivityAmount.trim()
        ? { expected_activity_amount: Number(expectedActivityAmount) }
        : {}),
      ...(Object.keys(amlAnswers).length > 0 ? { aml_answers: amlAnswers } : {}),
    };
  }

  /**
   * What an edit sends: the blanks as they stand (the API keeps what is on
   * file for any left empty), the lists that were touched, and the decision
   * only if it changed — re-sending "approved" would re-run the KYC gate on
   * a client who was approved before a document lapsed.
   */
  function editPayload(): ClientFormPayload {
    const body = payload();
    delete body.bank_account;
    if (!ownersDirty) delete body.beneficial_owners;
    if (status === initial.status) {
      delete body.onboarding_status;
    } else {
      body.onboarding_status = status;
    }
    // A field the operator emptied is named, because a blank on its own only
    // means "leave this alone". Only fields that held something and now hold
    // nothing count: the rest were already empty.
    const cleared = (Object.keys(text) as TextField[]).filter(
      (field) => initial.text[field].trim() !== "" && text[field].trim() === "",
    );
    if (cleared.length) body.clear = cleared;
    return body;
  }

  async function saveEdit(clientId: string) {
    await updateClient(clientId, editPayload());
    if (!existingBank && Object.values(bank).some((value) => value.trim())) {
      await addBankAccount(clientId, {
        bank_name: bank.bank_name.trim(),
        account_name: bank.account_name.trim(),
        account_number: bank.account_number.trim(),
        swift_bic_code: bank.swift_bic_code.trim() || undefined,
        is_primary: true,
      });
    }
  }

  async function onSubmit() {
    setError(null);
    setPending(true);
    if (editing && client) {
      try {
        await saveEdit(client.client_id);
        onClose();
        router.refresh();
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : "Could not save the changes");
      } finally {
        setPending(false);
      }
      return;
    }
    try {
      let clientId = createdId;
      let approveAfter = approvalPending;
      if (!clientId) {
        const body = payload();
        const client = await createClient(body);
        clientId = client.client_id;
        setCreatedId(clientId);
        // Only a pre-existing client is approved from this form; one
        // onboarded here is approved by the process, from their own page.
        approveAfter = source === "HARD_COPY" && status === "ACTIVE";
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
          // The file scores below the threshold, or the client has not been
          // screened and cleared: either way they stay pending and the
          // message says which.
          setError(
            `${cause instanceof ApiError ? cause.message : "Approval was refused"} The client is saved as pending — clear what is outstanding from their page, then approve.`,
          );
          setApprovalPending(false);
          return;
        }
      }
      onClose();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the client profile");
    } finally {
      setPending(false);
    }
  }

  const buttonLabel = editing
    ? pending
      ? "Saving…"
      : "Save changes"
    : pending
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

  const clientName =
    client?.individual_details?.full_legal_name || client?.corporate_details?.company_name || "";

  return (
    <>
      <Modal
        open
        onClose={close}
        title={editing ? `Edit onboarding form — ${clientName}` : "Client Onboarding Form"}
        description={
          editing
            ? "Fill in what the file is missing or correct what is on record. A blank left blank keeps its value; documents are filed from the client's page."
            : "Captured in one transaction. Only the client's name is required now; the rest can be completed as documents arrive."
        }
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={close} disabled={pending}>
              {createdId ? "Close" : "Cancel"}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onSubmit}
              disabled={
                pending ||
                (!editing && createdId !== null && pendingUploads === 0 && !approvalPending)
              }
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
              <Field label="Client type" hint={editing ? "Fixed once onboarded." : undefined}>
                <Select
                  id="onboarding-client_type"
                  value={clientType}
                  disabled={editing}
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
                label="Local or foreign"
                hint={
                  origin === "FOREIGN"
                    ? "A foreign client is not asked for a KRA PIN. A foreign company files its own registrar's certificate of incorporation in place of a CR12."
                    : clientType === "INDIVIDUAL"
                      ? "Follows the residency recorded in Section 2; change it there or here."
                      : "A company incorporated in Kenya. Its file is held to a KRA PIN and a CR12."
                }
              >
                <Select
                  id="onboarding-client_origin"
                  value={origin}
                  onChange={(event) => setOrigin(event.target.value as ClientOrigin)}
                >
                  <option value="LOCAL">
                    {clientType === "INDIVIDUAL" ? "Local — resident" : "Local — incorporated in Kenya"}
                  </option>
                  <option value="FOREIGN">
                    {clientType === "INDIVIDUAL"
                      ? "Foreign — non-resident"
                      : "Foreign — incorporated outside Kenya"}
                  </option>
                </Select>
              </Field>
              <Field
                label="Onboarding"
                hint={SOURCES.find((option) => option.value === source)?.hint}
              >
                <Select
                  id="onboarding-onboarding_source"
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
                  <Select {...field("nationality")}>
                    <option value="">Not stated</option>
                    {countryOptions(text.nationality).map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Residency"
                  hint="Sets local or foreign in Section 1, which decides the documents asked for."
                >
                  <Select
                    {...field("residency_status")}
                    onChange={(event) => {
                      field("residency_status").onChange(event);
                      // The same question, asked where the form already asks
                      // it: a foreign national is a foreign client, and the
                      // Section 1 answer follows rather than being typed
                      // twice. It stays editable there for the foreign
                      // national resident in Kenya, who does hold a KRA PIN.
                      if (event.target.value === "FOREIGN_NATIONAL") setOrigin("FOREIGN");
                      if (event.target.value === "RESIDENT") setOrigin("LOCAL");
                    }}
                  >
                    <option value="">Select…</option>
                    <option value="RESIDENT">Resident</option>
                    <option value="FOREIGN_NATIONAL">Foreign national</option>
                  </Select>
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
                  <Select {...field("place_of_incorporation")}>
                    <option value="">Not stated</option>
                    {countryOptions(text.place_of_incorporation).map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </Select>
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

              <div className="mt-4" id="onboarding-owners" tabIndex={-1}>
                <div className="flex items-center justify-between mb-1">
                  <span className="field-label !mb-0">Directors / beneficial owners</span>
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-2 text-[11px]"
                    onClick={() => {
                      setOwnersDirty(true);
                      setOwners((current) => [...current, newOwner()]);
                    }}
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
                        <Select
                          value={owner.nationality}
                          onChange={(event) =>
                            updateOwner(index, {
                              nationality: event.target.value,
                            })
                          }
                        >
                          <option value="">Not stated</option>
                          {countryOptions(owner.nationality).map((country) => (
                            <option key={country} value={country}>
                              {country}
                            </option>
                          ))}
                        </Select>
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
                    <Checkbox
                      checked={owner.is_pep}
                      onChange={(checked) => updateOwner(index, { is_pep: checked })}
                    >
                      This director / beneficial owner is a politically exposed person.
                    </Checkbox>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Bank account details for fund transfers"
            note={
              existingBank
                ? "On file. Bank accounts are amended through the bank-accounts route rather than this form."
                : "For disbursements and withdrawals. Recorded as the client's primary account."
            }
          >
            {existingBank ? (
              <p className="m-0 text-[12px]" id="onboarding-bank_name" tabIndex={-1}>
                <strong>{existingBank.bank_name}</strong> · {existingBank.account_name || "—"} ·{" "}
                {existingBank.account_number}
                {existingBank.swift_bic_code ? ` · ${existingBank.swift_bic_code}` : ""}
              </p>
            ) : (
              <FormGrid>
                <Field label="Bank name">
                  <Input
                    id="onboarding-bank_name"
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
            )}
          </Section>

          <Section title="Section 4 · Investment objectives and risk profile">
            <span className="field-label">Primary investment objectives (tick all that apply)</span>
            <div
              className="grid grid-cols-1 sm:grid-cols-2"
              id="onboarding-objectives"
              tabIndex={-1}
            >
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
                  id="onboarding-investment_horizon"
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
                  id="onboarding-risk_tolerance"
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

          <Section
            title="AML / CFT / CPF risk inputs"
            note="Fixed classification buckets, not risk judgements — the risk desk sets what each one counts for on the AML Risk Model screen. Saving this form computes the customer's AML/CFT/CPF assessment from whichever of these are filled in."
          >
            <Checkbox id="onboarding-is_pep" checked={isPEP} onChange={setIsPEP}>
              {isIndividual
                ? "The client is a politically exposed person."
                : "The primary contact is a politically exposed person."}
              {!isIndividual
                ? " Each director/beneficial owner has their own flag below."
                : ""}
            </Checkbox>
            <FormGrid>
              <Field label="Source of funds category">
                <Select
                  value={text.source_of_funds_category}
                  onChange={(event) =>
                    setText((current) => ({
                      ...current,
                      source_of_funds_category: event.target.value as SourceOfFundsCategory | "",
                    }))
                  }
                >
                  <option value="">Not classified</option>
                  {SOURCE_OF_FUNDS_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {titleCaseOption(value)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Product expected at onboarding">
                <Select
                  value={text.expected_product}
                  onChange={(event) =>
                    setText((current) => ({
                      ...current,
                      expected_product: event.target.value as ExpectedProduct | "",
                    }))
                  }
                >
                  <option value="">Not stated</option>
                  {EXPECTED_PRODUCTS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Expected annual activity (KES)"
                hint="What the client expects to place or move through the firm in a year."
              >
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={expectedActivityAmount}
                  onChange={(event) => setExpectedActivityAmount(event.target.value)}
                />
              </Field>
              <Field label="How the client expects to transact">
                <Select
                  value={text.transaction_pattern}
                  onChange={(event) =>
                    setText((current) => ({
                      ...current,
                      transaction_pattern: event.target.value as TransactionPattern | "",
                    }))
                  }
                >
                  <option value="">Not stated</option>
                  {TRANSACTION_PATTERNS.map((value) => (
                    <option key={value} value={value}>
                      {titleCaseOption(value)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Other countries funds will move through"
                full
                hint="Besides the country of residence/incorporation above. Comma-separated."
              >
                <Input {...field("transaction_countries")} placeholder="e.g. Uganda, Tanzania" />
              </Field>
            </FormGrid>

            <AmlQuestions
              answers={amlAnswers}
              onChange={(factorCode, value) =>
                setAmlAnswers((current) => ({ ...current, [factorCode]: value }))
              }
            />

            <AmlScorePanel
              input={{
                client_type: clientType,
                // The factor reads one country: whichever of the two this
                // client type's section is showing.
                country: isIndividual
                  ? text.nationality
                  : text.place_of_incorporation,
                is_pep: isPEP,
                beneficial_owner_is_pep: !isIndividual && owners.some((owner) => owner.is_pep),
                source_of_funds_category: text.source_of_funds_category,
                expected_product: text.expected_product,
                transaction_countries: text.transaction_countries,
                expected_activity_amount: expectedActivityAmount.trim()
                  ? Number(expectedActivityAmount)
                  : 0,
                transaction_pattern: text.transaction_pattern,
                aml_answers: amlAnswers,
              }}
            />
          </Section>

          {/* ---- PART B: DECLARATIONS AND AUTHORIZATIONS ---- */}
          <Section
            title={`Part B · Declaration by ${isIndividual ? "the individual client" : "the authorised signatory"}`}
            note="The client declares the information given is true, accurate and complete, and undertakes to inform the Bank promptly of any change."
          >
            <Checkbox
              id="onboarding-declaration_accepted"
              checked={declarationAccepted}
              onChange={setDeclarationAccepted}
            >
              The declaration has been signed.
            </Checkbox>
            {!isIndividual ? (
              <>
                <Checkbox
                  id="onboarding-authorised_signatory_confirmed"
                  checked={authorisedConfirmed}
                  onChange={setAuthorisedConfirmed}
                >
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
            <Checkbox
              id="onboarding-terms_accepted"
              checked={termsAccepted}
              onChange={setTermsAccepted}
            >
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
              <Field
                label="Account officer"
                hint={
                  editing
                    ? "The officer who captured the form."
                    : "Taken from your signed-in session."
                }
              >
                <Input
                  value={editing ? client?.account_officer?.name || "—" : user.name}
                  readOnly
                />
              </Field>
              <Field label="Date received">
                <Input type="date" {...field("date_received")} />
              </Field>
              <Field label="Remarks" full>
                <Textarea rows={2} {...field("remarks")} />
              </Field>
              {source === "HARD_COPY" ? (
                <Field
                  label="Decision"
                  full
                  hint="Approval needs the Part B and Part C signatures recorded above. A pre-existing client is recorded rather than onboarded, so it is gated on neither KYC nor screening."
                >
                  <Select
                    id="onboarding-onboarding_status"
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
              ) : (
                // A client onboarded here is approved by the process, not on
                // this form: the officer submits the file, compliance screens
                // and assesses it, legal approves and finance activates.
                // Offering a decision to pick here would promise something the
                // service refuses.
                <Field label="Decision" full>
                  <p className="muted mt-0 mb-0">
                    Saved as pending. Once the file is complete, submit it for screening from the
                    client&rsquo;s page — compliance screens and assesses them, legal approves, and
                    finance executes the agreement and activates the client.
                  </p>
                </Field>
              )}
            </FormGrid>
          </Section>
        </fieldset>

        {editing ? (
          <p className="muted mt-5 mb-0">
            Documents are filed, previewed and verified from the client&apos;s page, under Part D ·
            Documents checklist.
          </p>
        ) : (
          <Section
            title="Part D · Documents checklist"
            note={
              isIndividual
                ? "Drop a scanned copy of each document. They are filed against the client once the form is saved."
                : "Drop a scanned copy of each document. Add a director or beneficial owner in Section 3 and a slot for their ID appears here."
            }
          >
            <div className="grid grid-cols-1 gap-3">
              {documentSlots(clientType, origin, owners).map((slot) => (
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
        )}

        <FormError message={error} />
      </Modal>
    </>
  );
}
