"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CalcInput } from "@/components/ui/calc-input";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  createLease,
  createProperty,
  createPropertyExpense,
  createRentInvoice,
  createTenant,
  receiveRentPayment,
  recordValuation,
  uploadPropertyDocument,
} from "@/lib/api/property";
import { useAuth } from "@/lib/auth/auth-context";
import { toAmount } from "@/lib/calc";
import { formatKsh, formatMoney } from "@/lib/format";
import {
  PROPERTY_HOLDINGS,
  PROPERTY_TYPES,
  type LeaseRow,
  type PropertyRow,
  type RentFrequency,
  type RentInvoiceRow,
  type TenantRow,
} from "@/lib/types";

/*
 * Each action here is a button and the modal it opens, so the page header and
 * a tab's contextual actions can both offer the same form without sharing
 * state. Amount fields are CalcInputs: a sum typed into them is worked out
 * the way a spreadsheet cell would.
 *
 * Register actions (property, tenant, lease, valuation, document) need
 * portfolios:write. Rent invoices, rent receipts and expenses post to the
 * ledger the moment they are saved, so they need accounting:write — the same
 * permission the invoice and bill screens demand.
 */

export const RENT_FREQUENCIES: Array<{ value: RentFrequency; label: string; perYear: number }> = [
  { value: "MONTHLY", label: "Monthly", perYear: 12 },
  { value: "QUARTERLY", label: "Quarterly", perYear: 4 },
  { value: "SEMI_ANNUAL", label: "Semi-annual", perYear: 2 },
  { value: "ANNUAL", label: "Annual", perYear: 1 },
];

export function frequencyLabel(value: string): string {
  return RENT_FREQUENCIES.find((option) => option.value === value)?.label ?? value;
}

const EXPENSE_CATEGORIES = [
  "Repairs",
  "Utilities",
  "Rates & Taxes",
  "Insurance",
  "Property Management",
  "Security",
  "Cleaning",
  "Other",
];

const DOCUMENT_TYPES = [
  "Title deed",
  "Lease agreement",
  "Tenant KYC",
  "Valuation report",
  "Insurance",
  "Rates / tax certificate",
  "Property management agreement",
  "Other",
];

const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg";
const MAX_BYTES = 20 * 1024 * 1024;

type Variant = "primary" | "secondary";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function plusDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) return "";
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/* ---- Shared scaffolding ---- */

/**
 * The button that opens a form, or — when the role lacks the permission —
 * the same button disabled with the permission named, so the action reads
 * as unavailable rather than missing.
 */
function ActionButton({
  label,
  variant,
  permission,
  onClick,
}: {
  label: string;
  variant: Variant;
  permission: string;
  onClick: () => void;
}) {
  const { can } = useAuth();
  const allowed = can(permission);
  return (
    <button
      type="button"
      className={variant === "primary" ? "btn-primary" : "btn-secondary"}
      disabled={!allowed}
      title={allowed ? undefined : `Requires the ${permission} permission`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/** Runs a save, reports its failure, and refreshes the page on success. */
function useSave(onSaved: () => void) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(action: () => Promise<unknown>) {
    setError(null);
    setPending(true);
    try {
      await action();
      onSaved();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The record could not be saved");
    } finally {
      setPending(false);
    }
  }

  return { error, setError, pending, save };
}

function Footer({
  onCancel,
  onSubmit,
  pending,
  label,
}: {
  onCancel: () => void;
  onSubmit: () => void;
  pending: boolean;
  label: string;
}) {
  return (
    <>
      <button type="button" className="btn-secondary" onClick={onCancel}>
        Cancel
      </button>
      <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
        {pending ? "Saving…" : label}
      </button>
    </>
  );
}

function PropertySelect({
  properties,
  value,
  onChange,
}: {
  properties: PropertyRow[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Select a property…</option>
      {properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
          {property.location ? ` — ${property.location}` : ""}
        </option>
      ))}
    </Select>
  );
}

/* ---- Add Property ----
   Registered in the prototype's three steps: what the building is and what
   was paid for it, what it is worth now, and a review of both before it is
   saved. The steps exist because the two halves answer to different people
   — the deal that bought it, and the valuer who prices it — and the review
   is where one desk checks the other's figures before the asset lands on
   the register. */

const PROPERTY_TYPE_ICONS: Record<string, string> = {
  "Commercial Office": "🏢",
  Retail: "🏬",
  Industrial: "🏭",
  Residential: "🏠",
  Land: "🌳",
  "Mixed-use": "🏙",
};

const PROPERTY_CURRENCIES = ["USD", "KES", "GBP", "EUR"];
const WIZARD_STEPS = ["Property & acquisition", "Valuation", "Review"];
const UNALLOCATED = "Unallocated (fund level)";

function plusMonths(date: string, months: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(value.getTime())) return "";
  value.setUTCMonth(value.getUTCMonth() + months);
  return value.toISOString().slice(0, 10);
}

export function AddPropertyAction({
  properties = [],
  portfolios = [],
  variant = "primary",
}: {
  /** The register as it stands, for the review step's before and after. */
  properties?: PropertyRow[];
  /** The mandates the asset can be allocated to; none is the fund itself. */
  portfolios?: Array<{ id: string; name: string }>;
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  // Step 1 — the building and what was paid for it.
  const [name, setName] = useState("");
  const [type, setType] = useState<string>(PROPERTY_TYPES[0]);
  const [location, setLocation] = useState("");
  const [titleNumber, setTitleNumber] = useState("");
  const [lettableArea, setLettableArea] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [acquisitionDate, setAcquisitionDate] = useState(today);
  const [currency, setCurrency] = useState(PROPERTY_CURRENCIES[0]);
  const [acquisition, setAcquisition] = useState("");
  const [heldBy, setHeldBy] = useState<string>(PROPERTY_HOLDINGS[0]);
  const [portfolioID, setPortfolioID] = useState("");

  // Step 2 — what it is worth now.
  const [current, setCurrent] = useState("");
  const [valuationDate, setValuationDate] = useState("");
  const [valuer, setValuer] = useState("");
  const [nextValuation, setNextValuation] = useState("");

  const photoInput = useRef<HTMLInputElement>(null);

  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setStep(0);
    setName("");
    setType(PROPERTY_TYPES[0]);
    setLocation("");
    setTitleNumber("");
    setLettableArea("");
    setPhoto(null);
    setAcquisitionDate(today());
    setCurrency(PROPERTY_CURRENCIES[0]);
    setAcquisition("");
    setHeldBy(PROPERTY_HOLDINGS[0]);
    setPortfolioID("");
    setCurrent("");
    setValuationDate("");
    setValuer("");
    setNextValuation("");
    if (photoInput.current) photoInput.current.value = "";
  });

  const acquisitionValue = toAmount(acquisition) ?? 0;
  const currentValue = toAmount(current) ?? 0;
  const areaValue = toAmount(lettableArea) ?? 0;
  const movement =
    acquisitionValue > 0 ? ((currentValue - acquisitionValue) / acquisitionValue) * 100 : 0;
  const cm = (value: number) => formatMoney(value, currency);

  // Only properties held in the same currency are added up: a total struck
  // across two of them would mean nothing.
  const sameCurrency = properties.filter((row) => (row.currency || "USD") === currency);
  const bookAcquisition = sameCurrency.reduce((total, row) => total + row.acquisition_value, 0);
  const bookMarket = sameCurrency.reduce((total, row) => total + row.current_value, 0);

  const checks: Array<[boolean, string]> = [
    [
      Boolean(name.trim() && location.trim() && acquisitionDate) &&
        acquisitionValue > 0 &&
        currentValue > 0,
      "Required details are complete",
    ],
    [
      acquisitionValue === 0 || Math.abs(movement) < 20,
      Math.abs(movement) < 20
        ? "Market value is within 20% of the acquisition value"
        : `Market value differs from the acquisition value by ${Math.abs(movement).toFixed(0)}%. Confirm it against the valuation report`,
    ],
    [Boolean(valuationDate), valuationDate ? `Valuation dated ${valuationDate}` : "No valuation date set"],
    [Boolean(valuer.trim()), valuer.trim() ? "Valuer recorded" : "Valuer not recorded"],
    [
      Boolean(nextValuation),
      nextValuation ? `Next valuation scheduled for ${nextValuation}` : "No next valuation date set",
    ],
  ];

  /** What still stops the named step being left, if anything. */
  function problem(at: number): string | null {
    if (at === 0) {
      if (!name.trim()) return "Enter the property name.";
      if (!location.trim()) return "Enter the location.";
      if (!acquisitionDate) return "Select the acquisition date.";
      if (acquisitionValue <= 0) return "Enter the acquisition value.";
    }
    if (at === 1 && currentValue <= 0) return "Enter the current market value.";
    return null;
  }

  /** The valuation dates follow the acquisition date and each other: a
   *  property is valued the day it is bought until a valuer says otherwise,
   *  and the next valuation falls a year after the last. */
  function chooseValuationDate(value: string) {
    setValuationDate(value);
    if (value && !nextValuation) setNextValuation(plusMonths(value, 12));
  }

  function forward() {
    const found = problem(step);
    if (found) return setError(found);
    setError(null);
    if (step === 0 && !valuationDate) chooseValuationDate(acquisitionDate);
    setStep(step + 1);
  }

  function submit() {
    const found = problem(0) ?? problem(1);
    if (found) return setError(found);
    void save(async () => {
      const property = await createProperty({
        name: name.trim(),
        type,
        location: location.trim(),
        title_number: titleNumber.trim() || undefined,
        lettable_area_sqft: areaValue,
        acquisition_date: acquisitionDate,
        currency,
        acquisition_value: acquisitionValue,
        held_by: heldBy,
        portfolio_id: portfolioID || undefined,
        current_value: currentValue,
        valuation_date: valuationDate || undefined,
        valuer: valuer.trim() || undefined,
        next_valuation: nextValuation || undefined,
      });
      // The photograph is filed against the property like any other paper,
      // so it shows up under Documents rather than living on the row.
      if (photo) {
        await uploadPropertyDocument(property.id, photo, {
          category: "Photo",
          description: `Photograph of ${property.name}`,
        });
      }
      return property;
    });
  }

  return (
    <>
      <ActionButton
        label="＋ Add Property"
        variant={variant}
        permission={PERMISSIONS.portfoliosWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title="Add Property"
        description="Register a new investment property in three quick steps."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <span className="grow" />
            {step > 0 ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setError(null);
                  setStep(step - 1);
                }}
              >
                ← Back
              </button>
            ) : null}
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={step === 2 ? submit : forward}
            >
              {step === 2 ? (pending ? "Saving…" : "Save property") : "Next →"}
            </button>
          </>
        }
      >
        <ol className="flex flex-wrap gap-2 list-none p-0 mt-0 mb-4">
          {WIZARD_STEPS.map((label, index) => (
            <li
              key={label}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold ${
                index === step
                  ? "border-gold bg-[#fdf6ec] text-text"
                  : "border-line bg-white text-muted"
              }`}
            >
              <i className="grid h-5 w-5 place-items-center rounded-full bg-nav text-[10px] not-italic text-white">
                {index < step ? "✓" : index + 1}
              </i>
              {label}
            </li>
          ))}
        </ol>

        {step === 0 ? (
          <>
            <div className="grid grid-cols-2 gap-2 mb-4 sm:grid-cols-3 lg:grid-cols-6">
              {PROPERTY_TYPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={type === option}
                  onClick={() => setType(option)}
                  className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-[11px] font-semibold cursor-pointer ${
                    type === option ? "border-gold bg-[#fdf6ec]" : "border-line bg-white"
                  }`}
                >
                  <span className="text-xl" aria-hidden>
                    {PROPERTY_TYPE_ICONS[option]}
                  </span>
                  {option}
                </button>
              ))}
            </div>

            <FormGrid>
              <Field label="Property name" full>
                <Input
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. DIB Bank HQ, Upper Hill"
                />
              </Field>
              <Field label="Location (area, city)">
                <Input
                  required
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="Upper Hill, Nairobi"
                />
              </Field>
              <Field label="LR / title number">
                <Input
                  value={titleNumber}
                  onChange={(event) => setTitleNumber(event.target.value)}
                  placeholder="LR No. 209/…"
                />
              </Field>
              <Field
                label="Lettable area (sqft)"
                hint="What occupancy % and a lease's vacant-area check are worked out against."
              >
                <CalcInput value={lettableArea} onChange={setLettableArea} placeholder="0" />
              </Field>
              <Field label="Photo (optional)" hint="Filed against the property under Documents.">
                <input
                  ref={photoInput}
                  className="input"
                  type="file"
                  accept="image/*"
                  onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
                />
              </Field>
            </FormGrid>

            <h4 className="mt-5 mb-2 pt-3 border-t border-line text-[11px] font-extrabold uppercase tracking-wide text-nav-2">
              Acquisition
            </h4>
            <FormGrid>
              <Field label="Acquisition date">
                <Input
                  type="date"
                  value={acquisitionDate}
                  onChange={(event) => setAcquisitionDate(event.target.value)}
                />
              </Field>
              <Field label="Currency" hint="Inherited by this property's leases, bills and valuations.">
                <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                  {PROPERTY_CURRENCIES.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </Select>
              </Field>
              <Field label={`Acquisition value (${currency})`} hint="A sum works too, e.g. 158683.2*129.5">
                <CalcInput value={acquisition} onChange={setAcquisition} placeholder="0.00" />
              </Field>
              <Field label="Held by">
                <Select value={heldBy} onChange={(event) => setHeldBy(event.target.value)}>
                  {PROPERTY_HOLDINGS.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Portfolio / client" full>
                <Select
                  value={portfolioID}
                  onChange={(event) => setPortfolioID(event.target.value)}
                >
                  <option value="">{UNALLOCATED}</option>
                  {portfolios.map((portfolio) => (
                    <option key={portfolio.id} value={portfolio.id}>
                      {portfolio.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </FormGrid>
          </>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <FormGrid>
              <Field label={`Current market value (${currency})`} full>
                <CalcInput value={current} onChange={setCurrent} placeholder="0.00" />
              </Field>
              <Field label="Valuation date">
                <Input
                  type="date"
                  value={valuationDate}
                  onChange={(event) => chooseValuationDate(event.target.value)}
                />
              </Field>
              <Field label="Valuer">
                <Input
                  value={valuer}
                  onChange={(event) => setValuer(event.target.value)}
                  placeholder="Valuer / firm"
                />
              </Field>
              <Field label="Next valuation" full>
                <Input
                  type="date"
                  value={nextValuation}
                  onChange={(event) => setNextValuation(event.target.value)}
                />
              </Field>
            </FormGrid>

            <div className="rounded-lg border border-line bg-[#fbfcfc] p-3">
              <h4 className="mt-0 mb-2 text-[12px] font-semibold">Live preview · valuation</h4>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <small className="label block">Value vs acquisition</small>
                  <b className={movement >= 0 ? "text-positive" : "text-negative"}>
                    {movement >= 0 ? "+" : ""}
                    {movement.toFixed(1)}%
                  </b>
                </div>
                <div className="rounded-lg border border-line bg-white p-2.5">
                  <small className="label block">Market value</small>
                  <b>{currentValue ? cm(currentValue) : "—"}</b>
                </div>
              </div>
              <div className="flex justify-between gap-2 mt-3 text-[11px]">
                <span className="muted">Acquisition value</span>
                <b>{cm(acquisitionValue)}</b>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="muted">Market value</span>
                <b>{cm(currentValue)}</b>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="muted">Valuation date</span>
                <b>{valuationDate || "Not set"}</b>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="muted">Next valuation</span>
                <b>{nextValuation || "Not set"}</b>
              </div>
              {currentValue > 0 && acquisitionValue > 0 && Math.abs(movement) >= 20 ? (
                <p className="muted mt-2">
                  Movement above 20%: confirm it against the valuation report.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <Grid cols={3}>
                <KpiCard label="Acquisition value" value={cm(acquisitionValue)} />
                <KpiCard label="Market value" value={cm(currentValue)} />
                <KpiCard
                  label="Value vs acquisition"
                  value={`${movement >= 0 ? "+" : ""}${movement.toFixed(1)}%`}
                  tone={movement >= 0 ? "positive" : "negative"}
                />
              </Grid>
              <ReviewCard
                title="Property"
                onEdit={() => setStep(0)}
                rows={[
                  ["Name", name],
                  ["Type", type],
                  ["Location", location],
                  ["LR / title no.", titleNumber || "—"],
                  ["Lettable area", areaValue ? `${areaValue.toLocaleString()} sqft` : "—"],
                ]}
              />
              <ReviewCard
                title="Acquisition"
                onEdit={() => setStep(0)}
                rows={[
                  ["Date", acquisitionDate],
                  ["Acquisition value", cm(acquisitionValue)],
                  ["Held by", heldBy],
                  [
                    "Portfolio / client",
                    portfolios.find((entry) => entry.id === portfolioID)?.name ?? UNALLOCATED,
                  ],
                ]}
              />
              <ReviewCard
                title="Valuation"
                onEdit={() => setStep(1)}
                rows={[
                  ["Market value", cm(currentValue)],
                  ["Valuation date", valuationDate || "—"],
                  ["Valuer", valuer || "—"],
                  ["Next valuation", nextValuation || "—"],
                ]}
              />
            </div>

            <div>
              <div className="rounded-lg border border-line bg-[#fbfcfc] p-3">
                <b className="text-[12px]">What happens when you save</b>
                <Impact label="Properties in register" from={sameCurrency.length} to={sameCurrency.length + 1} />
                <Impact
                  label={`Acquisition value (${currency})`}
                  from={cm(bookAcquisition)}
                  to={cm(bookAcquisition + acquisitionValue)}
                />
                <Impact
                  label={`Market value (${currency})`}
                  from={cm(bookMarket)}
                  to={cm(bookMarket + currentValue)}
                />
                <p className="muted mt-2 mb-0">
                  It joins the Properties tab and the property lists for leases, invoices and
                  expenses, its first valuation is recorded, and an audit entry is written.
                  Occupancy and rent follow from the leases you add next.
                </p>
              </div>

              <div className="rounded-lg border border-line bg-[#fbfcfc] p-3 mt-3">
                <b className="text-[12px]">Checks</b>
                {checks.map(([passed, note]) => (
                  <div key={note} className={`mt-1.5 text-[11px] ${passed ? "" : "text-warn"}`}>
                    {passed ? "✔" : "⚠"} {note}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        <FormError message={error} />
      </Modal>
    </>
  );
}

/** One block of the review step: what was captured, and a way back to it. */
function ReviewCard({
  title,
  rows,
  onEdit,
}: {
  title: string;
  rows: Array<[string, string]>;
  onEdit: () => void;
}) {
  return (
    <div className="rounded-lg border border-line bg-white p-3 mt-3">
      <div className="flex items-center justify-between gap-3 mb-1">
        <b className="text-[12px]">{title}</b>
        <button type="button" className="btn-secondary !py-1 !px-2" onClick={onEdit}>
          Edit
        </button>
      </div>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-1 text-[11px] border-b border-line last:border-0">
          <span className="muted">{label}</span>
          <b className="text-right">{value}</b>
        </div>
      ))}
    </div>
  );
}

/** A figure the save will move, shown before and after. */
function Impact({ label, from, to }: { label: string; from: string | number; to: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px]">
      <span className="muted">{label}</span>
      <span className="whitespace-nowrap">
        <b>{from}</b> <i className="not-italic muted">→</i> <b className="text-positive">{to}</b>
      </span>
    </div>
  );
}

/* ---- Add Tenant ---- */

export function AddTenantAction({ variant = "secondary" }: { variant?: Variant }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [notes, setNotes] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setName("");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setNotes("");
  });

  function submit() {
    if (!name.trim()) return setError("Tenant name is required");
    void save(() =>
      createTenant({
        name: name.trim(),
        contact_name: contactName.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Add Tenant"
        variant={variant}
        permission={PERMISSIONS.portfoliosWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Tenant"
        description="Puts the tenant on the register so a lease can name it."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Save tenant" />}
      >
        <FormGrid>
          <Field label="Tenant name" full>
            <Input required value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Ulesson Education Limited" />
          </Field>
          <Field label="Contact name">
            <Input value={contactName} onChange={(event) => setContactName(event.target.value)} />
          </Field>
          <Field label="Contact phone">
            <Input value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
          </Field>
          <Field label="Contact email" full>
            <Input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} />
          </Field>
          <Field label="Notes" full>
            <Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Add Lease ---- */

export function AddLeaseAction({
  properties,
  tenants,
  variant = "secondary",
}: {
  properties: PropertyRow[];
  tenants: TenantRow[];
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [propertyID, setPropertyID] = useState("");
  const [tenantID, setTenantID] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [termMonths, setTermMonths] = useState("");
  const [annualRent, setAnnualRent] = useState("");
  const [frequency, setFrequency] = useState<RentFrequency>("QUARTERLY");
  // The rent-schedule terms. Optional: left blank the lease simply bills
  // its flat annual rent, which is how every lease was captured before the
  // schedule existed. Filled in, the lease gets a quarterly schedule that
  // escalates and divides — see components/property/rent-schedule.tsx.
  const [area, setArea] = useState("");
  const [rentRate, setRentRate] = useState("");
  const [serviceRate, setServiceRate] = useState("");
  const [rateBasis, setRateBasis] = useState("MONTHLY");
  const [escalation, setEscalation] = useState("");
  const [escalateService, setEscalateService] = useState(false);
  const [clientShare, setClientShare] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setStart("");
    setEnd("");
    setTermMonths("");
    setAnnualRent("");
    setArea("");
    setRentRate("");
    setServiceRate("");
    setEscalation("");
    setClientShare("");
  });

  const rent = toAmount(annualRent);
  const perYear = RENT_FREQUENCIES.find((option) => option.value === frequency)?.perYear ?? 1;
  const areaValue = toAmount(area) ?? 0;
  const rentRateValue = toAmount(rentRate) ?? 0;
  const serviceRateValue = toAmount(serviceRate) ?? 0;
  const shareValue = toAmount(clientShare);
  const termMonthsValue = termMonths.trim() ? Math.round(toAmount(termMonths) ?? 0) : 0;
  // What the first bill would come to, shown as you type so the terms can
  // be checked against the lease before saving. The rate is normalised to
  // monthly (per year ÷ 12, per quarter ÷ 3) and then struck by however
  // many months the billing frequency puts on one bill.
  const monthlyDivisor = rateBasis === "ANNUAL" ? 12 : rateBasis === "QUARTERLY" ? 3 : 1;
  const monthsPerInvoice = Math.round(12 / perYear);
  const previewRent =
    Math.round(((areaValue * rentRateValue) / monthlyDivisor) * monthsPerInvoice * 100) / 100;
  const previewService =
    Math.round(((areaValue * serviceRateValue) / monthlyDivisor) * monthsPerInvoice * 100) / 100;

  function submit() {
    if (!propertyID) return setError("Choose the property");
    if (!tenantID) return setError("Choose the tenant");
    if (!start) return setError("The lease start date is required");
    if (!end && termMonthsValue <= 0) {
      return setError("Either the lease's end date or its term in months is required");
    }
    if (end && termMonthsValue <= 0 && end < start) {
      return setError("The lease cannot end before it starts");
    }
    if (rent === null || rent <= 0) return setError("Annual rent must be a positive amount");
    if (shareValue !== null && (shareValue < 0 || shareValue > 100)) {
      return setError("The client's share of rent must be between 0 and 100 per cent");
    }
    if (areaValue > 0 && rentRateValue <= 0) {
      return setError("A lease with a lettable area needs a rent rate per square foot");
    }
    void save(() =>
      createLease({
        property_id: propertyID,
        tenant_id: tenantID,
        start_date: start,
        end_date: termMonthsValue > 0 ? undefined : end,
        term_months: termMonthsValue > 0 ? termMonthsValue : undefined,
        annual_rent: rent,
        frequency,
        area_sqft: areaValue,
        rent_rate_per_sqft: rentRateValue,
        service_rate_per_sqft: serviceRateValue,
        rate_basis: rateBasis,
        escalation_pct: toAmount(escalation) ?? 0,
        escalate_service: escalateService,
        client_share_pct: shareValue ?? 0,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Add Lease"
        variant={variant}
        permission={PERMISSIONS.portfoliosWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Tenant / Lease"
        description="Links a tenant to a property for a term. Rent is then invoiced per period under Rent Collection."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Save lease" />}
      >
        <FormGrid>
          <Field label="Property" hint={properties.length === 0 ? "Add a property first." : undefined}>
            <PropertySelect properties={properties} value={propertyID} onChange={setPropertyID} />
          </Field>
          <Field
            label="Tenant"
            hint={tenants.length === 0 ? "No tenants on the register yet — use Add Tenant first." : undefined}
          >
            <Select value={tenantID} onChange={(event) => setTenantID(event.target.value)}>
              <option value="">Select a tenant…</option>
              {tenants.map((tenant) => (
                <option key={tenant.id} value={tenant.id}>
                  {tenant.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Lease start">
            <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label="Lease end" hint={termMonthsValue > 0 ? "Computed from the term below." : undefined}>
            <Input
              type="date"
              value={end}
              disabled={termMonthsValue > 0}
              onChange={(event) => setEnd(event.target.value)}
              min={start || undefined}
            />
          </Field>
          <Field label="Term (months)" hint="Either this or the end date — they are kept in step.">
            <CalcInput value={termMonths} onChange={setTermMonths} placeholder="e.g. 60" />
          </Field>
          <Field
            label="Annual rent (KES)"
            hint={rent !== null && rent > 0 ? `${formatKsh(rent / perYear)} per ${frequencyLabel(frequency).toLowerCase()} bill` : "A sum works too, e.g. 13223.6*4"}
          >
            <CalcInput value={annualRent} onChange={setAnnualRent} placeholder="0.00" />
          </Field>
          <Field label="Rent frequency">
            <Select value={frequency} onChange={(event) => setFrequency(event.target.value as RentFrequency)}>
              {RENT_FREQUENCIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </FormGrid>

        <p className="muted mt-3.5 mb-2">
          <b>Rent schedule (optional).</b> Capture the area and rates and the lease gets a
          schedule billed in advance at the frequency above, escalating each anniversary, with
          the rent divided between the client and SIBK. Leave them blank and the lease simply
          bills the flat annual rent above. The service charge is billed to the tenant and never
          shared.
        </p>
        <FormGrid>
          <Field label="Lettable area (sqft)">
            <CalcInput value={area} onChange={setArea} placeholder="0" />
          </Field>
          <Field label="Rate basis">
            <Select value={rateBasis} onChange={(event) => setRateBasis(event.target.value)}>
              <option value="MONTHLY">Per month</option>
              <option value="ANNUAL">Per year — divided by 12</option>
              <option value="QUARTERLY">Per quarter — divided by 3</option>
            </Select>
          </Field>
          <Field
            label="Rent & parking rate (per sqft)"
            hint={previewRent > 0 ? `${formatKsh(previewRent)} per ${frequencyLabel(frequency).toLowerCase()} bill` : undefined}
          >
            <CalcInput value={rentRate} onChange={setRentRate} placeholder="0.00" />
          </Field>
          <Field
            label="Service charge rate (per sqft)"
            hint={previewService > 0 ? `${formatKsh(previewService)} per ${frequencyLabel(frequency).toLowerCase()} bill — not shared` : undefined}
          >
            <CalcInput value={serviceRate} onChange={setServiceRate} placeholder="0.00" />
          </Field>
          <Field label="Annual escalation %" hint="Applied on each lease anniversary.">
            <CalcInput value={escalation} onChange={setEscalation} placeholder="0" />
          </Field>
          <Field
            label="Client share of rent %"
            hint={shareValue !== null ? `SIBK takes ${100 - shareValue}%` : "Blank uses the standard 30%."}
          >
            <CalcInput value={clientShare} onChange={setClientShare} placeholder="30" />
          </Field>
          <Field label="Escalate the service charge too?">
            <Select
              value={escalateService ? "yes" : "no"}
              onChange={(event) => setEscalateService(event.target.value === "yes")}
            >
              <option value="no">No — rent and parking only</option>
              <option value="yes">Yes — both escalate</option>
            </Select>
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Create Rent Invoice ---- */

export function CreateRentInvoiceAction({
  leases,
  variant = "secondary",
}: {
  leases: LeaseRow[];
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [leaseID, setLeaseID] = useState("");
  const [period, setPeriod] = useState(() => today().slice(0, 7));
  const [amount, setAmount] = useState("");
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(() => plusDays(today(), 30));
  const [description, setDescription] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setAmount("");
    setDescription("");
  });

  // Active leases are what gets billed; the rest stay available for a
  // late or early invoice but sit below.
  const ordered = [...leases].sort((a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE"));
  const lease = leases.find((row) => row.id === leaseID);

  function chooseLease(id: string) {
    setLeaseID(id);
    const chosen = leases.find((row) => row.id === id);
    if (chosen) setAmount(String(chosen.rent_per_period));
  }

  function submit() {
    if (!leaseID) return setError("Choose the lease being billed");
    if (!period) return setError("The period is required");
    const value = toAmount(amount);
    if (value === null || value <= 0) return setError("The rent amount must be a positive amount");
    void save(() =>
      createRentInvoice({
        lease_id: leaseID,
        period,
        amount: value,
        issue_date: issueDate || undefined,
        due_date: dueDate || undefined,
        description: description.trim() || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Create Rent Invoice"
        variant={variant}
        permission={PERMISSIONS.accountingWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create Rent Invoice"
        description="Raises the receivable for one rent period: Dr 1150 Accounts Receivable, Cr 4000 Rental Income. Both accounts must exist in the chart of accounts."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Raise invoice" />}
      >
        <FormGrid>
          <Field label="Lease" full hint={leases.length === 0 ? "No leases yet — add one under Tenants & Leases." : undefined}>
            <Select value={leaseID} onChange={(event) => chooseLease(event.target.value)}>
              <option value="">Select a lease…</option>
              {ordered.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.tenant_name} — {row.property_name} · {frequencyLabel(row.frequency)} · {row.status.toLowerCase()}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Period">
            <Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
          </Field>
          <Field
            label="Rent amount (KES)"
            hint={lease ? `Lease rent per ${frequencyLabel(lease.frequency).toLowerCase()} bill: ${formatKsh(lease.rent_per_period)}` : undefined}
          >
            <CalcInput value={amount} onChange={setAmount} placeholder="0.00" />
          </Field>
          <Field label="Issue date">
            <Input type="date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          </Field>
          <Field label="Due date">
            <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </Field>
          <Field label="Description" full>
            <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Defaults to “Rent for <period> — <property>”" />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Record Rent Payment ---- */

export function RecordRentPaymentAction({
  invoices,
  variant = "primary",
}: {
  invoices: RentInvoiceRow[];
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [invoiceID, setInvoiceID] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setInvoiceID("");
    setAmount("");
    setReference("");
  });

  const owing = invoices.filter((invoice) => invoice.outstanding > 0);
  const invoice = owing.find((row) => row.id === invoiceID);

  function chooseInvoice(id: string) {
    setInvoiceID(id);
    const chosen = owing.find((row) => row.id === id);
    if (chosen) setAmount(String(chosen.outstanding));
  }

  function submit() {
    if (!invoiceID) return setError("Choose the invoice being paid");
    const value = toAmount(amount);
    if (value === null || value <= 0) return setError("The amount collected must be a positive amount");
    if (invoice && value > invoice.outstanding + 0.005) {
      return setError(`Only ${formatKsh(invoice.outstanding)} is outstanding on ${invoice.number}`);
    }
    void save(() =>
      receiveRentPayment(invoiceID, {
        amount: value,
        payment_date: paymentDate || undefined,
        reference: reference.trim() || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Record Rent Payment"
        variant={variant}
        permission={PERMISSIONS.accountingWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Rent Payment"
        description="Applies money received to a rent invoice: Dr 1000 Cash, Cr 1150 Accounts Receivable."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Record payment" />}
      >
        <FormGrid>
          <Field label="Invoice" full hint={owing.length === 0 ? "Every rent invoice is settled." : undefined}>
            <Select value={invoiceID} onChange={(event) => chooseInvoice(event.target.value)}>
              <option value="">Select an invoice…</option>
              {owing.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.number} · {row.tenant_name} · {row.property_name} · owing {formatKsh(row.outstanding)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Payment date">
            <Input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
          </Field>
          <Field
            label="Amount collected (KES)"
            hint={invoice ? `Outstanding on ${invoice.number}: ${formatKsh(invoice.outstanding)}` : undefined}
          >
            <CalcInput value={amount} onChange={setAmount} placeholder="0.00" />
          </Field>
          <Field label="Reference" full>
            <Input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Bank reference or receipt number" />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Add Expense ---- */

export function AddExpenseAction({
  properties,
  variant = "primary",
}: {
  properties: PropertyRow[];
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [propertyID, setPropertyID] = useState("");
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [supplier, setSupplier] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setSupplier("");
    setDescription("");
    setAmount("");
    setDueDate("");
  });

  function submit() {
    if (!propertyID) return setError("Choose the property the cost belongs to");
    if (!supplier.trim()) return setError("The supplier or payee is required");
    const value = toAmount(amount);
    if (value === null || value <= 0) return setError("The amount must be a positive amount");
    void save(() =>
      createPropertyExpense({
        property_id: propertyID,
        date: date || undefined,
        category,
        supplier: supplier.trim(),
        description: description.trim() || undefined,
        amount: value,
        due_date: dueDate || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Add Expense"
        variant={variant}
        permission={PERMISSIONS.accountingWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Property Expense"
        description="Enters the cost as a bill against the property: Dr 5100 Property Expenses, Cr 2200 Payables. It is paid under Accounting → Payables."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Enter expense" />}
      >
        <FormGrid>
          <Field label="Expense date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="Property">
            <PropertySelect properties={properties} value={propertyID} onChange={setPropertyID} />
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {EXPENSE_CATEGORIES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>
          <Field label="Supplier / payee">
            <Input value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder="e.g. Security Services Ltd" />
          </Field>
          <Field label="Description" full>
            <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. HVAC maintenance, September" />
          </Field>
          <Field label="Amount (KES)" hint="A sum works too, e.g. 35000*12">
            <CalcInput value={amount} onChange={setAmount} placeholder="0.00" />
          </Field>
          <Field label="Due date">
            <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Add Valuation ---- */

export function AddValuationAction({
  properties,
  variant = "primary",
}: {
  properties: PropertyRow[];
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const [propertyID, setPropertyID] = useState("");
  const [valuationDate, setValuationDate] = useState(today);
  const [valuer, setValuer] = useState("");
  const [current, setCurrent] = useState("");
  const [nextValuation, setNextValuation] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setCurrent("");
    setValuer("");
    setNextValuation("");
  });

  const property = properties.find((row) => row.id === propertyID);
  const value = toAmount(current);
  const variance =
    property && value !== null && property.current_value > 0
      ? ((value - property.current_value) / property.current_value) * 100
      : null;

  function submit() {
    if (!propertyID) return setError("Choose the property valued");
    if (value === null || value <= 0) return setError("The valuation must be a positive amount");
    void save(() =>
      recordValuation({
        property_id: propertyID,
        valuation_date: valuationDate || undefined,
        valuer: valuer.trim() || undefined,
        current_value: value,
        next_valuation: nextValuation || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Add Valuation"
        variant={variant}
        permission={PERMISSIONS.portfoliosWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Property Valuation"
        description="Records the valuation and moves the property to the new value; the previous value stays on the history."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Record valuation" />}
      >
        <FormGrid>
          <Field label="Property" full>
            <PropertySelect properties={properties} value={propertyID} onChange={setPropertyID} />
          </Field>
          <Field label="Valuation date">
            <Input type="date" value={valuationDate} onChange={(event) => setValuationDate(event.target.value)} />
          </Field>
          <Field label="Valuer">
            <Input value={valuer} onChange={(event) => setValuer(event.target.value)} placeholder="e.g. Knight Frank" />
          </Field>
          <Field label="Previous value (KES)" hint="Taken from the register.">
            <Input readOnly value={property ? formatKsh(property.current_value) : "—"} />
          </Field>
          <Field
            label="Current value (KES)"
            hint={variance !== null ? `${variance >= 0 ? "+" : ""}${variance.toFixed(1)}% on the previous value` : "A sum works too, e.g. 230m*1.043"}
          >
            <CalcInput value={current} onChange={setCurrent} placeholder="0.00" />
          </Field>
          <Field label="Next valuation">
            <Input type="date" value={nextValuation} onChange={(event) => setNextValuation(event.target.value)} />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

/* ---- Add Document ---- */

export function AddDocumentAction({
  properties,
  variant = "primary",
}: {
  properties: PropertyRow[];
  variant?: Variant;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [propertyID, setPropertyID] = useState("");
  const [category, setCategory] = useState(DOCUMENT_TYPES[0]);
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [description, setDescription] = useState("");
  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setFile(null);
    setVersion("");
    setExpiresAt("");
    setDescription("");
    if (fileInput.current) fileInput.current.value = "";
  });

  function submit() {
    if (!propertyID) return setError("Choose the property the document belongs to");
    if (!file) return setError("Choose a file to upload");
    if (file.size > MAX_BYTES) return setError("Files must be 20 MB or smaller");
    void save(() =>
      uploadPropertyDocument(propertyID, file, {
        category,
        description: description.trim() || undefined,
        version: version.trim() || undefined,
        expires_at: expiresAt || undefined,
      }),
    );
  }

  return (
    <>
      <ActionButton
        label="＋ Add Document"
        variant={variant}
        permission={PERMISSIONS.portfoliosWrite}
        onClick={() => setOpen(true)}
      />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Property Document"
        description="Files the paper in the document store against the property. Downloads are served as attachments with their original name."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Upload" />}
      >
        <FormGrid>
          <Field label="Property">
            <PropertySelect properties={properties} value={propertyID} onChange={setPropertyID} />
          </Field>
          <Field label="Document type">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {DOCUMENT_TYPES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>
          <Field label="File" full hint="PDF, Word, Excel, PNG or JPEG, up to 20 MB.">
            <input
              ref={fileInput}
              className="input"
              type="file"
              accept={ACCEPT}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Field>
          <Field label="Version">
            <Input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="e.g. v1" />
          </Field>
          <Field label="Expiry">
            <Input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
          </Field>
          <Field label="Description" full>
            <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. Registered title, LR No. 209/1234" />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}
