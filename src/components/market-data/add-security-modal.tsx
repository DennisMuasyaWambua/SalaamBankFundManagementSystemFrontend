"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { createSecurity } from "@/lib/api/market-data";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { AssetClass, Issuer } from "@/lib/types";

const INSTRUMENT_TYPES = [
  ["SK", "Sukuk"],
  ["FD", "Fixed deposit"],
  ["UT", "Unit trust"],
  ["CA", "Cash"],
  ["PR", "Property"],
  ["EQ", "Equity"],
] as const;

const FREQUENCIES = [
  [0, "Pays nothing on a schedule"],
  [1, "Annually"],
  [2, "Semi-annually"],
  [4, "Quarterly"],
  [12, "Monthly"],
] as const;

/**
 * Adds an instrument to the master. It opens awaiting approval however
 * complete the submission is: the guide's rule is that an instrument is not
 * tradeable until the firm has approved it, and one that arrived approved
 * because its paperwork was tidy would make that rule decorative.
 *
 * The terms section appears only once the instrument is said to pay
 * something, because a cash line has no day-count convention and asking for
 * one is how a master fills up with invented data.
 */
export function AddSecurityModal({
  issuers,
  assetClasses,
}: {
  issuers: Issuer[];
  assetClasses: AssetClass[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.securitiesWrite);

  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [isin, setIsin] = useState("");
  const [issuerId, setIssuerId] = useState("");
  const [assetClassCode, setAssetClassCode] = useState("");
  const [instrumentType, setInstrumentType] = useState<string>("SK");
  const [marketCode, setMarketCode] = useState("OTC");
  const [currency, setCurrency] = useState("KES");
  const [quotation, setQuotation] = useState("UNIT");
  const [ifrs, setIfrs] = useState("FVTPL");
  const [frequency, setFrequency] = useState(0);
  const [faceValue, setFaceValue] = useState("");
  const [profitRate, setProfitRate] = useState("");
  const [dayCount, setDayCount] = useState("ACT_365");
  const [withholding, setWithholding] = useState("");
  const [maturityDate, setMaturityDate] = useState("");
  const [firstDistribution, setFirstDistribution] = useState("");
  const [shariahNote, setShariahNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const pays = frequency > 0;
  const needsFaceValue = pays || quotation === "PCT_PAR";

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.securitiesWrite} permission`}
      >
        ＋ Add security
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!code.trim()) return setError("The security's code is required");
    if (!name.trim()) return setError("The security's name is required");
    if (!issuerId) return setError("Pick the issuer");
    if (!assetClassCode) return setError("Pick the asset class");
    if (isin.trim() && isin.trim().length !== 12) return setError("An ISIN is 12 characters");
    if (needsFaceValue && !faceValue.trim()) {
      return setError(
        pays
          ? "An instrument that pays distributions needs a face value"
          : "An instrument quoted as a percentage of par needs a face value",
      );
    }
    if (pays && !profitRate.trim()) {
      return setError("An instrument that pays distributions needs a profit rate");
    }

    setPending(true);
    try {
      await createSecurity({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        isin: isin.trim() ? isin.trim().toUpperCase() : undefined,
        issuer_id: issuerId,
        asset_class_code: assetClassCode,
        instrument_type: instrumentType,
        market_code: marketCode,
        currency: currency.trim().toUpperCase(),
        price_quotation: quotation,
        ifrs_classification: ifrs,
        distribution_frequency: frequency,
        face_value: faceValue.trim() ? Number(faceValue) : null,
        profit_rate_pct: profitRate.trim() ? Number(profitRate) : null,
        day_count_convention: pays ? dayCount : undefined,
        withholding_rate_pct: withholding.trim() ? Number(withholding) : 0,
        maturity_date: maturityDate || undefined,
        first_distribution_date: firstDistribution || undefined,
        shariah_note: shariahNote.trim() || undefined,
      });
      setOpen(false);
      setCode("");
      setName("");
      setIsin("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not add the security");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn-primary"
        onClick={() => setOpen(true)}
        disabled={issuers.length === 0}
        title={issuers.length === 0 ? "Add an issuer first — every security needs one" : undefined}
      >
        ＋ Add security
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add a security"
        description="It goes on the master awaiting approval, and cannot be traded until a different desk approves it into the universe and the Shariah screen has cleared it."
        size="wide"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Adding…" : "Add to master"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Code" hint="What a holdings report prints and a custodian file is matched on.">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="SK-SIBK-01"
            />
          </Field>
          <Field label="Name">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Issuer">
            <Select value={issuerId} onChange={(event) => setIssuerId(event.target.value)}>
              <option value="">Pick an issuer…</option>
              {issuers
                .filter((issuer) => issuer.active)
                .map((issuer) => (
                  <option key={issuer.id} value={issuer.id}>
                    {issuer.name}
                    {issuer.is_related_party ? " (related party)" : ""}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Asset class" hint="From the firm's own investment universe.">
            <Select
              value={assetClassCode}
              onChange={(event) => setAssetClassCode(event.target.value)}
            >
              <option value="">Pick a class…</option>
              {assetClasses.map((assetClass) => (
                <option key={assetClass.id} value={assetClass.code}>
                  {assetClass.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Instrument type">
            <Select
              value={instrumentType}
              onChange={(event) => setInstrumentType(event.target.value)}
            >
              {INSTRUMENT_TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Market" hint="OTC for anything placed bilaterally.">
            <Select value={marketCode} onChange={(event) => setMarketCode(event.target.value)}>
              <option value="OTC">OTC — bilateral</option>
              <option value="XNAI">Nairobi Securities Exchange</option>
              <option value="CBK">Central Bank of Kenya</option>
            </Select>
          </Field>
          <Field label="Currency">
            <Input
              value={currency}
              maxLength={3}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="ISIN" hint="Optional; 12 characters where there is one.">
            <Input
              value={isin}
              maxLength={12}
              onChange={(event) => setIsin(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="Priced as">
            <Select value={quotation} onChange={(event) => setQuotation(event.target.value)}>
              <option value="UNIT">Per unit</option>
              <option value="PCT_PAR">Percent of par</option>
              <option value="YIELD">Yield</option>
            </Select>
          </Field>
          <Field
            label="IFRS classification"
            hint="Decides whether transaction costs are expensed or capitalised."
          >
            <Select value={ifrs} onChange={(event) => setIfrs(event.target.value)}>
              <option value="FVTPL">Fair value through profit or loss</option>
              <option value="FVOCI">Fair value through OCI</option>
              <option value="AMORTISED_COST">Amortised cost</option>
            </Select>
          </Field>
          <Field label="Distributions">
            <Select
              value={String(frequency)}
              onChange={(event) => setFrequency(Number(event.target.value))}
            >
              {FREQUENCIES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {needsFaceValue ? (
            <Field label="Face value">
              <Input
                type="number"
                value={faceValue}
                onChange={(event) => setFaceValue(event.target.value)}
              />
            </Field>
          ) : null}
        </FormGrid>

        {pays ? (
          <FormGrid>
            <Field label="Profit rate (% a year)" hint="Never called interest.">
              <Input
                type="number"
                step="0.0001"
                value={profitRate}
                onChange={(event) => setProfitRate(event.target.value)}
              />
            </Field>
            <Field
              label="Day-count convention"
              hint="Required before approval: an accrual without one is a guess."
            >
              <Select value={dayCount} onChange={(event) => setDayCount(event.target.value)}>
                <option value="ACT_365">Actual / 365</option>
                <option value="ACT_360">Actual / 360</option>
                <option value="D30_360">30 / 360</option>
                <option value="ACT_ACT">Actual / actual</option>
              </Select>
            </Field>
            <Field
              label="Withholding (%)"
              hint="What the bank or registrar deducts at source, which is why a payout arrives net."
            >
              <Input
                type="number"
                step="0.0001"
                value={withholding}
                onChange={(event) => setWithholding(event.target.value)}
              />
            </Field>
            <Field label="First distribution">
              <Input
                type="date"
                value={firstDistribution}
                onChange={(event) => setFirstDistribution(event.target.value)}
              />
            </Field>
          </FormGrid>
        ) : null}

        <FormGrid>
          <Field label="Maturity" hint="Only dated instruments redeem on a date.">
            <Input
              type="date"
              value={maturityDate}
              onChange={(event) => setMaturityDate(event.target.value)}
            />
          </Field>
        </FormGrid>

        <Field label="Shariah note" hint="The screen itself is recorded by the Shariah desk.">
          <Textarea
            rows={2}
            value={shariahNote}
            onChange={(event) => setShariahNote(event.target.value)}
          />
        </Field>

        <FormError message={error} />
      </Modal>
    </>
  );
}
