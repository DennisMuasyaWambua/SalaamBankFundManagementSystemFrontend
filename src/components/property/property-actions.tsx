"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { CalcInput } from "@/components/ui/calc-input";
import { Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  addLeaseShareChange,
  createLease,
  createProperty,
  createPropertyExpense,
  createRentInvoice,
  createTenant,
  receiveRentPayment,
  recordValuation,
  updateProperty,
  uploadPropertyDocument,
} from "@/lib/api/property";
import { useAuth } from "@/lib/auth/auth-context";
import { toAmount } from "@/lib/calc";
import { formatKsh, formatMoney, formatPercent } from "@/lib/format";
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

/** Money and percentages are carried to two places, as the books are. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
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
const WIZARD_STEPS = ["Property & acquisition", "Other Costs", "Valuation", "Review"];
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
  const [otherExpenses, setOtherExpenses] = useState("");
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
    setOtherExpenses("");
    setHeldBy(PROPERTY_HOLDINGS[0]);
    setPortfolioID("");
    setCurrent("");
    setValuationDate("");
    setValuer("");
    setNextValuation("");
    if (photoInput.current) photoInput.current.value = "";
  });

  const acquisitionValue = toAmount(acquisition) ?? 0;
  const otherExpensesValue = toAmount(otherExpenses) ?? 0;
  // Other costs are capital spent getting the asset onto the register
  // (legal fees, stamp duty, agency fees) — tracked for the AUM a reader
  // sees, but the valuation comparison below is struck against the
  // acquisition value alone, net of those costs.
  const totalAum = round2(acquisitionValue + otherExpensesValue);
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
    if (at === 2 && currentValue <= 0) return "Enter the current market value.";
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
    if (step === 1 && !valuationDate) chooseValuationDate(acquisitionDate);
    setStep(step + 1);
  }

  function submit() {
    const found = problem(0) ?? problem(2);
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
        description="Register a new investment property in four quick steps."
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
              onClick={step === 3 ? submit : forward}
            >
              {step === 3 ? (pending ? "Saving…" : "Save property") : "Next →"}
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
              <Field
                label={`Other expenses (${currency})`}
                full
                hint="Legal fees, stamp duty, agency fees — whatever else it cost to get the property onto the register."
              >
                <CalcInput value={otherExpenses} onChange={setOtherExpenses} placeholder="0.00" />
              </Field>
              <Field label={`Total AUM (${currency})`} full hint="Acquisition value plus other expenses — the cost basis carried on the register.">
                <Input readOnly tabIndex={-1} value={totalAum ? totalAum.toFixed(2) : ""} />
              </Field>
            </FormGrid>

            <div className="rounded-lg border border-line bg-[#fbfcfc] p-3">
              <h4 className="mt-0 mb-2 text-[12px] font-semibold">Live preview · other costs</h4>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="muted">Acquisition value</span>
                <b>{cm(acquisitionValue)}</b>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="muted">Other expenses</span>
                <b>{cm(otherExpensesValue)}</b>
              </div>
              <div className="flex justify-between gap-2 mt-1.5 pt-1.5 border-t border-line text-[11px]">
                <span className="muted">Total AUM</span>
                <b>{cm(totalAum)}</b>
              </div>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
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
                <span className="muted">Total AUM</span>
                <b>{cm(totalAum)}</b>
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

        {step === 3 ? (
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
                title="Other Costs"
                onEdit={() => setStep(1)}
                rows={[
                  ["Other expenses", cm(otherExpensesValue)],
                  ["Total AUM", cm(totalAum)],
                ]}
              />
              <ReviewCard
                title="Valuation"
                onEdit={() => setStep(2)}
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

/* ---- Edit Property ----
   Corrects the register's own details on a property already on file — name,
   location, type, title number, lettable area, acquisition date/value/
   currency, who holds it and which portfolio it is allocated to. What the
   property is currently worth stays out of reach here: that moves only
   through Add Valuation, which keeps its own history of why. */

export function EditPropertyAction({
  property,
  portfolios = [],
}: {
  property: PropertyRow;
  portfolios?: Array<{ id: string; name: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(property.name);
  const [type, setType] = useState<string>(property.type || PROPERTY_TYPES[0]);
  const [location, setLocation] = useState(property.location);
  const [titleNumber, setTitleNumber] = useState(property.title_number || "");
  const [lettableArea, setLettableArea] = useState(String(property.lettable_area_sqft || ""));
  const [acquisitionDate, setAcquisitionDate] = useState(property.acquisition_date || today());
  const [currency, setCurrency] = useState(property.currency || PROPERTY_CURRENCIES[0]);
  const [acquisition, setAcquisition] = useState(String(property.acquisition_value || ""));
  const [heldBy, setHeldBy] = useState<string>(property.held_by || PROPERTY_HOLDINGS[0]);
  const [portfolioID, setPortfolioID] = useState(property.portfolio_id || "");

  const { error, setError, pending, save } = useSave(() => setOpen(false));

  const acquisitionValue = toAmount(acquisition) ?? 0;
  const areaValue = toAmount(lettableArea) ?? 0;

  function reset() {
    setName(property.name);
    setType(property.type || PROPERTY_TYPES[0]);
    setLocation(property.location);
    setTitleNumber(property.title_number || "");
    setLettableArea(String(property.lettable_area_sqft || ""));
    setAcquisitionDate(property.acquisition_date || today());
    setCurrency(property.currency || PROPERTY_CURRENCIES[0]);
    setAcquisition(String(property.acquisition_value || ""));
    setHeldBy(property.held_by || PROPERTY_HOLDINGS[0]);
    setPortfolioID(property.portfolio_id || "");
    setError(null);
  }

  function submit() {
    if (!name.trim()) return setError("Enter the property name.");
    if (!location.trim()) return setError("Enter the location.");
    if (!acquisitionDate) return setError("Select the acquisition date.");
    if (acquisitionValue <= 0) return setError("Enter the acquisition value.");
    void save(() =>
      updateProperty(property.id, {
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
      }),
    );
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary !py-1 !px-2"
        onClick={(event) => {
          event.stopPropagation();
          reset();
          setOpen(true);
        }}
      >
        Edit
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title={`Edit Property — ${property.name}`}
        description="Corrects the register's own details. What the property is currently worth is changed only through Add Valuation."
        footer={<Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Save changes" />}
      >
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
            <Input required value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Location (area, city)">
            <Input required value={location} onChange={(event) => setLocation(event.target.value)} />
          </Field>
          <Field label="LR / title number">
            <Input value={titleNumber} onChange={(event) => setTitleNumber(event.target.value)} />
          </Field>
          <Field
            label="Lettable area (sqft)"
            hint="What occupancy % and a lease's vacant-area check are worked out against."
          >
            <CalcInput value={lettableArea} onChange={setLettableArea} placeholder="0" />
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
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">{UNALLOCATED}</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
        </FormGrid>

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

/* ---- Add Lease ----
   The tenant, the space, the rates and the dates — everything the rent
   schedule is generated from, on one form with a running summary of what
   the lease will bill beside it. The summary is there because the figures
   that matter are none of the ones typed: a reader checks the monthly rent,
   the invoice and the share against the signed lease, and each is a
   product of three or four fields that are easy to key wrongly. */

const RATE_BASES = [
  { value: "MONTHLY", label: "Per month" },
  { value: "ANNUAL", label: "Per year" },
];

// A lease is quoted on these terms until the desk says otherwise — the
// same defaults a fresh form opens on, so a standard lease needs only the
// space, the rate and the tenant typed in.
const DEFAULT_ESCALATION = "5";
const DEFAULT_TERM_MONTHS = 36;

/** Lease end = start + term − 1 day, the spec's own formula. */
function leaseEndFromTerm(start: string, months: number): string {
  const value = new Date(`${start}T00:00:00Z`);
  if (Number.isNaN(value.getTime()) || months <= 0) return "";
  value.setUTCMonth(value.getUTCMonth() + months);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

/** The whole months between the two dates, rounded down — the same reading
 *  back, so a term and an end date never drift apart. */
function leaseTermFromDates(start: string, end: string): number {
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  // The day after the end is where the next term would start, which is
  // what makes a term of exactly N months land on N rather than N − 1.
  to.setUTCDate(to.getUTCDate() + 1);
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function AddLeaseAction({
  properties,
  tenants,
  custodians = [],
  variant = "secondary",
}: {
  properties: PropertyRow[];
  tenants: TenantRow[];
  /** The custodian register — where the rent is received. */
  custodians?: Array<{ id: string; name: string }>;
  variant?: Variant;
}) {
  const tenantListID = useId();
  const [open, setOpen] = useState(false);

  const [propertyID, setPropertyID] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [area, setArea] = useState("");
  const [areaTouched, setAreaTouched] = useState(false);
  const [rateBasis, setRateBasis] = useState("MONTHLY");
  const [rentRate, setRentRate] = useState("");
  const [serviceRate, setServiceRate] = useState("");
  const [frequency, setFrequency] = useState<RentFrequency>("QUARTERLY");
  const [escalation, setEscalation] = useState(DEFAULT_ESCALATION);
  const [escalateService, setEscalateService] = useState(false);
  const [clientShare, setClientShare] = useState("30");

  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(() => leaseEndFromTerm(today(), DEFAULT_TERM_MONTHS));
  const [termYears, setTermYears] = useState(String(Math.floor(DEFAULT_TERM_MONTHS / 12)));
  const [termMonths, setTermMonths] = useState(String(DEFAULT_TERM_MONTHS % 12));

  const [custodianID, setCustodianID] = useState("");
  const [rentAccount, setRentAccount] = useState("");

  const { error, setError, pending, save } = useSave(() => {
    setOpen(false);
    setPropertyID("");
    setTenantName("");
    setArea("");
    setAreaTouched(false);
    setRateBasis("MONTHLY");
    setRentRate("");
    setServiceRate("");
    setFrequency("QUARTERLY");
    setEscalation(DEFAULT_ESCALATION);
    setEscalateService(false);
    setClientShare("30");
    setStart(today());
    setEnd(leaseEndFromTerm(today(), DEFAULT_TERM_MONTHS));
    setTermYears(String(Math.floor(DEFAULT_TERM_MONTHS / 12)));
    setTermMonths(String(DEFAULT_TERM_MONTHS % 12));
    setCustodianID("");
    setRentAccount("");
  });

  const property = properties.find((row) => row.id === propertyID);
  const currency = property?.currency || "USD";
  const cm = (value: number) => formatMoney(value, currency);

  const areaValue = toAmount(area) ?? 0;
  const rentRateValue = toAmount(rentRate) ?? 0;
  const serviceRateValue = toAmount(serviceRate) ?? 0;
  const shareValue = toAmount(clientShare);
  const perYear = RENT_FREQUENCIES.find((option) => option.value === frequency)?.perYear ?? 4;
  const monthsPerInvoice = Math.round(12 / perYear);

  // A rate quoted per year is divided by 12 before anything is struck off
  // it, so every figure below is monthly whatever the lease was quoted in.
  const monthlyDivisor = rateBasis === "ANNUAL" ? 12 : 1;
  const monthlyRent = round2((areaValue * rentRateValue) / monthlyDivisor);
  const monthlyService = round2((areaValue * serviceRateValue) / monthlyDivisor);
  const invoiceBeforeTax = round2((monthlyRent + monthlyService) * monthsPerInvoice);
  const annualRent = round2(monthlyRent * 12);
  const totalPerSqft = round2(rentRateValue + serviceRateValue);

  const wholeTerm = (toAmount(termYears) ?? 0) * 12 + (toAmount(termMonths) ?? 0);
  // What the building is let at once this lease is signed — the figure the
  // register will show against the property tomorrow.
  const lettable = property?.lettable_area_sqft ?? 0;
  const leasedBefore = property?.leased_area_sqft ?? 0;
  const letAfterPct =
    lettable > 0 ? Math.min(100, round2(((leasedBefore + areaValue) / lettable) * 100)) : null;

  /** Choosing a property fills the leasable area with whatever is left
   *  vacant on it, the way a desk would start from the space available —
   *  but only while the area hasn't been typed into by hand. */
  function chooseProperty(id: string) {
    setPropertyID(id);
    if (areaTouched) return;
    const chosen = properties.find((row) => row.id === id);
    if (chosen && chosen.vacant_area_sqft > 0) setArea(String(chosen.vacant_area_sqft));
  }

  /** Start, term and end are three readings of one fact: setting any of
   *  them moves whichever of the other two it decides. */
  function chooseStart(value: string) {
    setStart(value);
    if (value && wholeTerm > 0) setEnd(leaseEndFromTerm(value, wholeTerm));
    else if (value && end) applyTerm(leaseTermFromDates(value, end));
  }

  function applyTerm(months: number) {
    setTermYears(String(Math.floor(months / 12)));
    setTermMonths(String(months % 12));
  }

  function chooseTerm(years: string, months: string) {
    setTermYears(years);
    setTermMonths(months);
    const whole = (toAmount(years) ?? 0) * 12 + (toAmount(months) ?? 0);
    if (start && whole > 0) setEnd(leaseEndFromTerm(start, whole));
  }

  function chooseEnd(value: string) {
    setEnd(value);
    if (start && value) applyTerm(leaseTermFromDates(start, value));
  }

  function submit() {
    if (!propertyID) return setError("Choose the property");
    if (!tenantName.trim()) return setError("Enter the tenant");
    if (areaValue <= 0) return setError("Enter the leasable area");
    if (rentRateValue <= 0) return setError("Enter the rent and parking price per square foot");
    if (!start) return setError("Select the lease start date");
    if (!end && wholeTerm <= 0) return setError("Enter the lease end date or its term");
    if (end && wholeTerm <= 0 && end < start) {
      return setError("The lease cannot end before it starts");
    }
    if (shareValue !== null && (shareValue < 0 || shareValue > 100)) {
      return setError("The client's share of rent must be between 0 and 100 per cent");
    }

    // A name already on the register is matched to it rather than entered
    // twice; anything else is added as the lease is saved.
    const existing = tenants.find(
      (row) => row.name.trim().toLowerCase() === tenantName.trim().toLowerCase(),
    );
    void save(() =>
      createLease({
        property_id: propertyID,
        tenant_id: existing?.id,
        tenant_name: existing ? undefined : tenantName.trim(),
        start_date: start,
        end_date: wholeTerm > 0 ? undefined : end,
        term_months: wholeTerm > 0 ? wholeTerm : undefined,
        frequency,
        area_sqft: areaValue,
        rent_rate_per_sqft: rentRateValue,
        service_rate_per_sqft: serviceRateValue,
        rate_basis: rateBasis,
        escalation_pct: toAmount(escalation) ?? 0,
        escalate_service: escalateService,
        client_share_pct: shareValue ?? 0,
        rent_custodian_id: custodianID || undefined,
        rent_account: rentAccount.trim() || undefined,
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
        size="wide"
        title="Add Lease"
        description="Capture the tenant, space, rates and lease dates. Rent billing and rent sharing are generated from this lease."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <span className="grow" />
            <button type="button" className="btn-primary" disabled={pending} onClick={submit}>
              {pending ? "Saving…" : "Save lease"}
            </button>
          </>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <FormGrid>
              <Field
                label="Property *"
                full
                hint={properties.length === 0 ? "Add a property first." : undefined}
              >
                <PropertySelect properties={properties} value={propertyID} onChange={chooseProperty} />
              </Field>
              <Field
                label="Tenant *"
                full
                hint="A name not already on the register is added to it as the lease is saved."
              >
                <Input
                  required
                  list={tenantListID}
                  value={tenantName}
                  onChange={(event) => setTenantName(event.target.value)}
                  placeholder="e.g. Ulesson Education Limited"
                />
                <datalist id={tenantListID}>
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.name} />
                  ))}
                </datalist>
              </Field>

              <Field label="Leasable area (sqft) *">
                <CalcInput
                  value={area}
                  onChange={(value) => {
                    setAreaTouched(true);
                    setArea(value);
                  }}
                  placeholder="0"
                />
              </Field>
              <Field label="Rate basis">
                <Select value={rateBasis} onChange={(event) => setRateBasis(event.target.value)}>
                  {RATE_BASES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label={`Rent & parking price per sqft (${currency}) *`}>
                <CalcInput value={rentRate} onChange={setRentRate} placeholder="0.00" />
              </Field>
              <Field label={`Service charge per sqft (${currency})`}>
                <CalcInput value={serviceRate} onChange={setServiceRate} placeholder="0.00" />
              </Field>

              <Field label={`Total price per sqft (${currency})`} hint="Rent and parking plus service charge.">
                <Input readOnly tabIndex={-1} value={totalPerSqft ? totalPerSqft.toFixed(2) : ""} />
              </Field>
              <Field label="Rent frequency (billing)">
                <Select
                  value={frequency}
                  onChange={(event) => setFrequency(event.target.value as RentFrequency)}
                >
                  {RENT_FREQUENCIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Annual escalation (%)" hint="Applied on each lease anniversary.">
                <CalcInput value={escalation} onChange={setEscalation} placeholder="0" />
              </Field>
              <Field label="Escalate service charge too?">
                <Select
                  value={escalateService ? "yes" : "no"}
                  onChange={(event) => setEscalateService(event.target.value === "yes")}
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </Select>
              </Field>

              <Field label="Client share of rent & parking (%)">
                <CalcInput value={clientShare} onChange={setClientShare} placeholder="30" />
              </Field>
              <Field label="SIBK share (%)" hint="Always the rest of the client's share.">
                <Input
                  readOnly
                  tabIndex={-1}
                  value={shareValue === null ? "" : String(round2(100 - shareValue))}
                />
              </Field>
            </FormGrid>

            <h4 className="mt-5 mb-2 pt-3 border-t border-line text-[11px] font-extrabold uppercase tracking-wide text-nav-2">
              Lease period
            </h4>
            <FormGrid>
              <Field label="Lease start *">
                <Input type="date" value={start} onChange={(event) => chooseStart(event.target.value)} />
              </Field>
              <Field label="Lease end">
                <Input
                  type="date"
                  value={end}
                  min={start || undefined}
                  onChange={(event) => chooseEnd(event.target.value)}
                />
              </Field>
              <Field label="Term (years)">
                <CalcInput
                  value={termYears}
                  onChange={(value) => chooseTerm(value, termMonths)}
                  placeholder="0"
                />
              </Field>
              <Field label="Term (months)">
                <CalcInput
                  value={termMonths}
                  onChange={(value) => chooseTerm(termYears, value)}
                  placeholder="0"
                />
              </Field>
            </FormGrid>

            <h4 className="mt-5 mb-2 pt-3 border-t border-line text-[11px] font-extrabold uppercase tracking-wide text-nav-2">
              Rent receipt
            </h4>
            <FormGrid>
              <Field
                label="Rent receiving custodian"
                hint={custodians.length === 0 ? "None on the register yet." : undefined}
              >
                <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
                  <option value="">Not set</option>
                  {custodians.map((custodian) => (
                    <option key={custodian.id} value={custodian.id}>
                      {custodian.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Rent receiving account">
                <Input
                  value={rentAccount}
                  onChange={(event) => setRentAccount(event.target.value)}
                  placeholder="e.g. Absa Custody - Collection A/C"
                />
              </Field>
            </FormGrid>
          </div>

          <div className="rounded-lg border border-line bg-[#fbfcfc] p-3 self-start">
            <h4 className="mt-0 mb-2 text-[12px] font-semibold">Live preview · lease summary</h4>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-line bg-white p-2.5">
                <small className="label block">Rent &amp; parking / month</small>
                <b>{cm(monthlyRent)}</b>
              </div>
              <div className="rounded-lg border border-line bg-white p-2.5">
                <small className="label block">Service charge / month</small>
                <b>{cm(monthlyService)}</b>
              </div>
            </div>

            <PreviewRow
              label={`${frequencyLabel(frequency)} invoice (before tax)`}
              value={cm(invoiceBeforeTax)}
            />
            <PreviewRow label="Annual rent & parking" value={cm(annualRent)} />
            <PreviewRow
              label="Rent & parking share (client / SIBK)"
              value={shareValue === null ? "—" : `${shareValue} / ${round2(100 - shareValue)}`}
            />
            <PreviewRow
              label="Lease term"
              value={
                wholeTerm > 0
                  ? `${Math.floor(wholeTerm / 12)} yr ${wholeTerm % 12} mo (${wholeTerm} months)`
                  : "—"
              }
            />
            <PreviewRow label="Lease period" value={start && end ? `${start} to ${end}` : "—"} />

            {letAfterPct === null ? (
              <p className="muted mt-2 mb-0">
                {property
                  ? "This property carries no lettable area, so the share let cannot be worked out."
                  : "Choose a property to see how much of it this lease lets."}
              </p>
            ) : (
              <>
                <PreviewRow
                  label="Share of the building let after this lease"
                  value={formatPercent(letAfterPct, 0)}
                />
                <div className="progress mt-1">
                  <i style={{ width: `${letAfterPct}%` }} />
                </div>
                <p className="muted mt-1 mb-0">
                  {(property?.vacant_area_sqft ?? 0).toLocaleString()} sqft available before this
                  lease
                  {areaValue > (property?.vacant_area_sqft ?? 0) ? (
                    <b className="text-negative"> · this lease exceeds it</b>
                  ) : null}
                </p>
              </>
            )}

            <p className="muted mt-2 mb-0">
              Only rent &amp; parking is shared. Service charge is billed but not shared.
              Rent-share and price changes are set on the Expenses (rent billing) tab.
            </p>
          </div>
        </div>

        <FormError message={error} />
      </Modal>
    </>
  );
}

/** One line of the lease summary: what it is, and what it comes to. */
function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mt-1.5 text-[11px]">
      <span className="muted">{label}</span>
      <b className="whitespace-nowrap">{value}</b>
    </div>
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

/* ---- Change Profit Split (a lease's own rent share) ---- */

function thisMonth(): string {
  return today().slice(0, 7);
}

/**
 * Renegotiates one lease's rent split between the client and SIBK, dated
 * from the month it takes effect — the same dated-change pattern a private
 * credit facility's own split uses. Only the rent divides; the service
 * charge reimburses a cost and is never shared, whatever this is set to.
 */
export function ChangeLeaseSplitAction({ lease }: { lease: LeaseRow }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(lease.client_share_pct));
  const [from, setFrom] = useState(thisMonth);
  const { error, setError, pending, save } = useSave(() => setOpen(false));

  const next = Number(value);
  const valid =
    value.trim() !== "" &&
    Number.isFinite(next) &&
    next >= 0 &&
    next <= 100 &&
    /^\d{4}-\d{2}$/.test(from);

  function submit() {
    if (!valid) {
      return setError("Give a client share between 0 and 100, and a month to apply it from.");
    }
    void save(() => addLeaseShareChange(lease.id, { effective_from: from, client_share_pct: next }));
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary !py-1 !px-2"
        onClick={(event) => {
          event.stopPropagation();
          setValue(String(lease.client_share_pct));
          setFrom(thisMonth());
          setError(null);
          setOpen(true);
        }}
      >
        Change profit split
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Change profit split — ${lease.tenant_name}`}
        description="Renegotiates how the rent divides between the client and SIBK, from the month named onward. Earlier months keep the split they were divided on; the service charge is never shared."
        footer={
          <Footer onCancel={() => setOpen(false)} onSubmit={submit} pending={pending} label="Change split" />
        }
      >
        <FormGrid>
          <Field
            label="Client share %"
            hint={`Currently ${formatPercent(lease.client_share_pct, 0)} client / ${formatPercent(100 - lease.client_share_pct, 0)} SIBK`}
          >
            <Input
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
          <Field label="Effective from" hint="The month the new split starts applying.">
            <Input type="month" value={from} onChange={(event) => setFrom(event.target.value)} />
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
