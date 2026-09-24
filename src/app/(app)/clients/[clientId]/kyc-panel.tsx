"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Field, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import { addBankAccount, updateClient } from "@/lib/api/clients";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type {
  BeneficialOwnerPayload,
  ClientFormPayload,
  ClientProfile,
  InvestmentHorizon,
  InvestmentObjectiveName,
  KycAssessment,
  KycRequirement,
  RiskTolerance,
} from "@/lib/types";
import { ClientFormModal } from "../add-client-modal";

/**
 * The KYC assessment on a client's page, with each finding fixable in place:
 * a missing field, signature, bank account or director opens an editor in
 * its own row and saves straight to the file; a missing or expired document
 * scrolls to the "File a copy" form below. The whole form is still there
 * behind "Edit onboarding form" for anything else.
 */

const TONES: Record<string, PillTone> = {
  MET: "green",
  EXPIRING: "amber",
  MISSING: "amber",
  EXPIRED: "red",
};

const GROUPS: Array<{ kind: KycRequirement["kind"]; label: string }> = [
  { kind: "DOCUMENT", label: "Documents" },
  { kind: "SIGNATURE", label: "Signatures" },
  { kind: "FIELD", label: "Form fields" },
];

/** The id of the "File a copy" form on the client's page. */
export const FILE_A_COPY_ANCHOR = "file-a-copy";

/** How each one-blank requirement is typed. Keys are the API field names. */
const TEXT_FIELDS: Record<
  string,
  { type: "text" | "date" | "tel" | "email"; placeholder?: string }
> = {
  full_legal_name: { type: "text", placeholder: "As shown on ID or passport" },
  date_of_birth: { type: "date" },
  nationality: { type: "text", placeholder: "e.g. Kenyan" },
  kra_pin: { type: "text", placeholder: "e.g. A012345678Z" },
  id_passport_number: { type: "text" },
  residential_address: { type: "text" },
  mobile_number: { type: "tel", placeholder: "+254…" },
  email_address: { type: "email" },
  occupation: { type: "text" },
  source_of_funds: { type: "text", placeholder: "e.g. Salary, Business Income, Inheritance" },
  company_name: { type: "text", placeholder: "As registered" },
  registration_number: { type: "text" },
  date_of_incorporation: { type: "date" },
  registered_office_address: { type: "text" },
  primary_contact_name: { type: "text" },
  primary_contact_mobile: { type: "tel", placeholder: "+254…" },
  primary_contact_email: { type: "email" },
  nature_of_business: { type: "text" },
};

const RISK_LEVELS: RiskTolerance[] = ["Conservative", "Moderate", "Aggressive"];
const HORIZONS: Array<{ value: InvestmentHorizon; label: string }> = [
  { value: "SHORT_TERM", label: "Short-term (less than 1 year)" },
  { value: "MEDIUM_TERM", label: "Medium-term (1–5 years)" },
  { value: "LONG_TERM", label: "Long-term (more than 5 years)" },
];
const OBJECTIVES: InvestmentObjectiveName[] = [
  "Capital Growth",
  "Income Generation",
  "Capital Preservation",
  "Diversification",
  "Short-term Speculation",
  "Other",
];

export function KycPanel({
  client,
  assessment,
}: {
  client: ClientProfile;
  assessment: KycAssessment;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const canEdit = can(PERMISSIONS.clientsWrite);
  const [editing, setEditing] = useState<string | null>(null);
  const hardCopy = client.onboarding_source === "HARD_COPY";
  const unmet = (requirement: KycRequirement) =>
    requirement.status !== "MET" && requirement.status !== "EXPIRING";

  function fileACopy() {
    const target = document.getElementById(FILE_A_COPY_ANCHOR);
    target?.scrollIntoView({ block: "start", behavior: "smooth" });
    target?.querySelector<HTMLElement>("select, input, [role=button]")?.focus();
  }

  return (
    <>
      <p className="muted mt-0 mb-3">
        Scored {formatDate(assessment.assessed_on)}: {assessment.met} of {assessment.total}{" "}
        requirements met ({assessment.score}%), {assessment.missing} missing, {assessment.expiring}{" "}
        expiring, {assessment.expired} expired.{" "}
        {hardCopy
          ? "A hard-copy client is not gated on this score."
          : `Approval needs ${assessment.threshold}%.`}
        {canEdit && assessment.outstanding.length > 0
          ? " Use Add beside a finding to fill it in here."
          : null}
      </p>

      {GROUPS.map((group) => (
        <div key={group.kind} className="mb-3">
          <div className="label mb-1">{group.label}</div>
          <ul className="list-none m-0 p-0">
            {assessment.requirements
              .filter((requirement) => requirement.kind === group.kind)
              .map((requirement) => {
                const open = editing === requirement.key;
                return (
                  <li key={requirement.key} className="mb-2">
                    <div className="check-line !mb-0">
                      <span aria-hidden>{unmet(requirement) ? "⚠" : "✓"}</span>
                      <span>
                        {requirement.label}
                        {requirement.detail ? (
                          <span className="muted"> · {requirement.detail}</span>
                        ) : null}
                        {requirement.expires_at ? (
                          <span className="muted">
                            {" "}
                            · expires {formatDate(requirement.expires_at)}
                          </span>
                        ) : null}
                      </span>
                      <span className="ml-auto flex items-center gap-1.5">
                        <Pill tone={TONES[requirement.status] ?? "grey"}>
                          {titleCase(requirement.status)}
                        </Pill>
                        {canEdit && unmet(requirement) ? (
                          requirement.kind === "DOCUMENT" ? (
                            <button
                              type="button"
                              className="btn-secondary !py-0.5 !px-2 text-[11px]"
                              onClick={fileACopy}
                              title="Scroll to the File a copy form"
                            >
                              File a copy
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`${open ? "btn-secondary" : "btn-primary"} !py-0.5 !px-2 text-[11px]`}
                              onClick={() => setEditing(open ? null : requirement.key)}
                            >
                              {open ? "Cancel" : "Add"}
                            </button>
                          )
                        ) : null}
                      </span>
                    </div>
                    {open ? (
                      <RequirementEditor
                        client={client}
                        requirement={requirement}
                        onSaved={() => {
                          setEditing(null);
                          router.refresh();
                        }}
                      />
                    ) : null}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </>
  );
}

/**
 * The in-place editor for one requirement: the control that satisfies it,
 * a Save button, and the API call that writes just that part of the file.
 */
function RequirementEditor({
  client,
  requirement,
  onSaved,
}: {
  client: ClientProfile;
  requirement: KycRequirement;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [, name = ""] = requirement.key.split(":");

  async function save(action: () => Promise<unknown>) {
    setError(null);
    setPending(true);
    try {
      await action();
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save");
      setPending(false);
    }
  }
  const patch = (body: ClientFormPayload) => save(() => updateClient(client.client_id, body));

  let editor: ReactNode;
  if (requirement.kind === "SIGNATURE") {
    editor = <SignatureEditor name={name} pending={pending} onSave={patch} />;
  } else if (TEXT_FIELDS[name]) {
    editor = (
      <TextEditor
        name={name}
        label={requirement.label}
        spec={TEXT_FIELDS[name]}
        pending={pending}
        onSave={patch}
      />
    );
  } else if (name === "risk_tolerance") {
    editor = (
      <ChoiceEditor
        label="Risk tolerance"
        options={RISK_LEVELS.map((level) => ({ value: level, label: level }))}
        pending={pending}
        onSave={(value) => patch({ risk_tolerance: value as RiskTolerance })}
      />
    );
  } else if (name === "investment_horizon") {
    editor = (
      <ChoiceEditor
        label="Investment horizon"
        options={HORIZONS}
        pending={pending}
        onSave={(value) => patch({ investment_horizon: value as InvestmentHorizon })}
      />
    );
  } else if (name === "objectives") {
    editor = <ObjectivesEditor pending={pending} onSave={patch} />;
  } else if (name === "bank_account") {
    editor = (
      <BankAccountEditor
        pending={pending}
        onSave={(account) => save(() => addBankAccount(client.client_id, account))}
      />
    );
  } else if (name === "beneficial_owners") {
    editor = (
      <DirectorEditor
        pending={pending}
        onSave={(owner) =>
          patch({
            beneficial_owners: [
              ...(client.corporate_details?.beneficial_owners ?? []).map<BeneficialOwnerPayload>(
                (existing) => ({
                  full_legal_name: existing.full_legal_name,
                  nationality: existing.nationality || undefined,
                  kra_pin: existing.kra_pin || undefined,
                  id_passport_number: existing.id_passport_number || undefined,
                  residential_address: existing.residential_address || undefined,
                  ownership_percentage: existing.ownership_percentage ?? 0,
                }),
              ),
              owner,
            ],
          })
        }
      />
    );
  } else {
    editor = <p className="muted m-0">Use Edit onboarding form for this one.</p>;
  }

  return (
    <div className="border border-line border-t-0 rounded-b-md px-3 py-2.5 bg-white">
      {editor}
      {error ? <p className="text-[11px] text-negative mt-2 mb-0">{error}</p> : null}
    </div>
  );
}

function SaveButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn-primary" disabled={pending} onClick={onClick}>
      {pending ? "Saving…" : "Save"}
    </button>
  );
}

function TextEditor({
  name,
  label,
  spec,
  pending,
  onSave,
}: {
  name: string;
  label: string;
  spec: { type: "text" | "date" | "tel" | "email"; placeholder?: string };
  pending: boolean;
  onSave: (body: ClientFormPayload) => void;
}) {
  const [value, setValue] = useState("");
  const submit = () => {
    if (value.trim()) onSave({ [name]: value.trim() } as ClientFormPayload);
  };
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Field label={label}>
          <Input
            autoFocus
            type={spec.type}
            placeholder={spec.placeholder}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") submit();
            }}
          />
        </Field>
      </div>
      <SaveButton pending={pending || !value.trim()} onClick={submit} />
    </div>
  );
}

function ChoiceEditor({
  label,
  options,
  pending,
  onSave,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  pending: boolean;
  onSave: (value: string) => void;
}) {
  const [value, setValue] = useState(options[0]?.value ?? "");
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Field label={label}>
          <Select autoFocus value={value} onChange={(event) => setValue(event.target.value)}>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <SaveButton pending={pending} onClick={() => onSave(value)} />
    </div>
  );
}

function ObjectivesEditor({
  pending,
  onSave,
}: {
  pending: boolean;
  onSave: (body: ClientFormPayload) => void;
}) {
  const [ticked, setTicked] = useState<Set<InvestmentObjectiveName>>(new Set());
  const [other, setOther] = useState("");
  const toggle = (objective: InvestmentObjectiveName, on: boolean) =>
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(objective);
      else next.delete(objective);
      return next;
    });
  const ready = ticked.size > 0 && (!ticked.has("Other") || other.trim() !== "");
  return (
    <div>
      <span className="field-label">Primary investment objectives (tick all that apply)</span>
      <div className="grid grid-cols-1 sm:grid-cols-2">
        {OBJECTIVES.map((objective) => (
          <label
            key={objective}
            className="flex items-center gap-2 py-1 text-[11px] cursor-pointer"
          >
            <input
              type="checkbox"
              className="accent-gold"
              checked={ticked.has(objective)}
              onChange={(event) => toggle(objective, event.target.checked)}
            />
            {objective}
          </label>
        ))}
      </div>
      {ticked.has("Other") ? (
        <Field label="Other objective — please specify">
          <Input value={other} onChange={(event) => setOther(event.target.value)} />
        </Field>
      ) : null}
      <div className="flex justify-end mt-2">
        <SaveButton
          pending={pending || !ready}
          onClick={() =>
            onSave({ objectives: [...ticked], other_objective: other.trim() || undefined })
          }
        />
      </div>
    </div>
  );
}

function BankAccountEditor({
  pending,
  onSave,
}: {
  pending: boolean;
  onSave: (account: {
    bank_name: string;
    account_name: string;
    account_number: string;
    swift_bic_code?: string;
    is_primary?: boolean;
  }) => void;
}) {
  const [bank, setBank] = useState({
    bank_name: "",
    account_name: "",
    account_number: "",
    swift_bic_code: "",
  });
  const set = (key: keyof typeof bank) => (event: { target: { value: string } }) =>
    setBank((current) => ({ ...current, [key]: event.target.value }));
  const ready = bank.bank_name.trim() !== "" && bank.account_number.trim() !== "";
  return (
    <div>
      <FormGrid>
        <Field label="Bank name">
          <Input autoFocus value={bank.bank_name} onChange={set("bank_name")} />
        </Field>
        <Field label="Account name">
          <Input value={bank.account_name} onChange={set("account_name")} />
        </Field>
        <Field label="Account number">
          <Input value={bank.account_number} onChange={set("account_number")} />
        </Field>
        <Field label="SWIFT / BIC code" hint="For international transfers.">
          <Input value={bank.swift_bic_code} onChange={set("swift_bic_code")} />
        </Field>
      </FormGrid>
      <div className="flex justify-end mt-2">
        <SaveButton
          pending={pending || !ready}
          onClick={() =>
            onSave({
              bank_name: bank.bank_name.trim(),
              account_name: bank.account_name.trim(),
              account_number: bank.account_number.trim(),
              swift_bic_code: bank.swift_bic_code.trim() || undefined,
              is_primary: true,
            })
          }
        />
      </div>
    </div>
  );
}

function DirectorEditor({
  pending,
  onSave,
}: {
  pending: boolean;
  onSave: (owner: BeneficialOwnerPayload) => void;
}) {
  const [owner, setOwner] = useState({
    full_legal_name: "",
    nationality: "",
    kra_pin: "",
    id_passport_number: "",
    residential_address: "",
    ownership_percentage: "",
  });
  const set = (key: keyof typeof owner) => (event: { target: { value: string } }) =>
    setOwner((current) => ({ ...current, [key]: event.target.value }));
  return (
    <div>
      <span className="field-label">Director / beneficial owner</span>
      <FormGrid>
        <Field label="Full legal name" full>
          <Input autoFocus value={owner.full_legal_name} onChange={set("full_legal_name")} />
        </Field>
        <Field label="Nationality">
          <Input value={owner.nationality} onChange={set("nationality")} />
        </Field>
        <Field label="KRA PIN">
          <Input value={owner.kra_pin} onChange={set("kra_pin")} />
        </Field>
        <Field label="National ID / passport number">
          <Input value={owner.id_passport_number} onChange={set("id_passport_number")} />
        </Field>
        <Field label="Percentage of ownership" hint="0 for a director who holds no shares.">
          <Input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={owner.ownership_percentage}
            onChange={set("ownership_percentage")}
          />
        </Field>
        <Field label="Residential address" full>
          <Input value={owner.residential_address} onChange={set("residential_address")} />
        </Field>
      </FormGrid>
      <div className="flex justify-end mt-2">
        <SaveButton
          pending={pending || !owner.full_legal_name.trim()}
          onClick={() =>
            onSave({
              full_legal_name: owner.full_legal_name.trim(),
              nationality: owner.nationality.trim() || undefined,
              kra_pin: owner.kra_pin.trim() || undefined,
              id_passport_number: owner.id_passport_number.trim() || undefined,
              residential_address: owner.residential_address.trim() || undefined,
              ownership_percentage: owner.ownership_percentage.trim()
                ? Number(owner.ownership_percentage)
                : 0,
            })
          }
        />
      </div>
    </div>
  );
}

/** Declaration, terms, or the corporate signatory's authorisation. */
function SignatureEditor({
  name,
  pending,
  onSave,
}: {
  name: string;
  pending: boolean;
  onSave: (body: ClientFormPayload) => void;
}) {
  const [signed, setSigned] = useState(false);
  const [signatory, setSignatory] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  if (name === "authorised_signatory") {
    return (
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="flex items-start gap-2 text-[11px] cursor-pointer">
          <input
            type="checkbox"
            className="accent-gold mt-0.5"
            checked={signed}
            onChange={(event) => setSigned(event.target.checked)}
          />
          <span>
            The signatory confirms they are duly authorised by the company to open this account and
            has provided the corporate resolutions and supporting documents required.
          </span>
        </label>
        <SaveButton
          pending={pending || !signed}
          onClick={() => onSave({ authorised_signatory_confirmed: true })}
        />
      </div>
    );
  }

  const declaration = name === "declaration";
  const ready = signed && signatory.trim() !== "";
  return (
    <div>
      <label className="flex items-start gap-2 text-[11px] cursor-pointer mb-2">
        <input
          type="checkbox"
          className="accent-gold mt-0.5"
          checked={signed}
          onChange={(event) => setSigned(event.target.checked)}
        />
        <span>
          {declaration
            ? "The Part B declaration has been signed."
            : "The Part C terms and conditions have been signed."}
        </span>
      </label>
      <div className="flex items-end gap-2 flex-wrap">
        <div className="flex-1 min-w-[160px]">
          <Field label="Name (print)">
            <Input value={signatory} onChange={(event) => setSignatory(event.target.value)} />
          </Field>
        </div>
        <Field label="Date signed">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <SaveButton
          pending={pending || !ready}
          onClick={() =>
            onSave(
              declaration
                ? {
                    declaration_accepted: true,
                    declaration_signatory_name: signatory.trim(),
                    declaration_signed_on: date || undefined,
                  }
                : {
                    terms_accepted: true,
                    terms_signatory_name: signatory.trim(),
                    terms_signed_on: date || undefined,
                  },
            )
          }
        />
      </div>
    </div>
  );
}

/**
 * Opens the whole onboarding form for editing — every section of the client's
 * file, saving only what changed.
 *
 * Where the reader may not write, the button is shown disabled and says why
 * rather than being left out: a control that is simply absent reads as a
 * capability the product does not have.
 */
export function EditClientButton({ client }: { client: ClientProfile }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);

  if (!can(PERMISSIONS.clientsWrite)) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.clientsWrite} permission`}
      >
        Edit client details
      </button>
    );
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        Edit client details
      </button>
      {open ? <ClientFormModal mode="edit" client={client} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}
