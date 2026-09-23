"use client";

import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { addHolding } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { listCustodians } from "@/lib/api/operations";
import { formatMoney } from "@/lib/format";
import type { AssetClass, Custodian, FundClient, FundValuation } from "@/lib/types";

/**
 * One line of a custodian statement, keyed in.
 *
 * Three of the money columns are arithmetic rather than judgement, so they
 * are worked out as the figures are typed: the market value from the price,
 * the book value from what was put in, and the difference between them, which
 * for an instrument that earns a rate is the profit it has accrued and not yet
 * been paid. Each stays editable, because a custodian statement that rounds
 * differently is the statement of record.
 *
 * The two percentage columns are not here at all: a line's share of the fund
 * and of its class is only known once the whole valuation is in, so the report
 * computes them.
 */

/** How a holding is quoted decides how its price and cost apply. */
const INSTRUMENTS: Array<{
  code: string;
  label: string;
  /** Quoted per 100 of nominal, earns a profit rate, and accrues profit. */
  perHundred: boolean;
  rateRequired: boolean;
}> = [
  { code: "CA", label: "Cash and call", perHundred: true, rateRequired: false },
  { code: "FD", label: "Wakala fixed deposit", perHundred: true, rateRequired: true },
  { code: "SK", label: "Sukuk", perHundred: true, rateRequired: true },
  { code: "UT", label: "Unit trust", perHundred: false, rateRequired: false },
  { code: "EQ", label: "Equity", perHundred: false, rateRequired: false },
  { code: "PR", label: "Property", perHundred: false, rateRequired: false },
];

const CURRENCIES = ["KES", "USD", "GBP", "EUR"];

function amount(value: string): number {
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function HoldingDialog({
  fundID,
  fundName,
  valuation,
  classes,
  participants,
  currency,
  onClose,
  onDone,
}: {
  fundID: string;
  fundName: string;
  valuation: FundValuation;
  classes: AssetClass[];
  participants: FundClient[];
  currency: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [clientID, setClientID] = useState("");
  const [securityCode, setSecurityCode] = useState("");
  const [securityName, setSecurityName] = useState("");
  const [instrument, setInstrument] = useState("FD");
  const [assetClassCode, setAssetClassCode] = useState(classes[0]?.code ?? "");
  const [counterparty, setCounterparty] = useState("");
  const [region, setRegion] = useState("DOMESTIC");
  const [maturity, setMaturity] = useState("");
  const [profitRate, setProfitRate] = useState("");
  const [holding, setHolding] = useState("");
  const [marketPrice, setMarketPrice] = useState("");
  const [averageCost, setAverageCost] = useState("");
  const [holdingCurrency, setHoldingCurrency] = useState(currency);
  const [exchangeRate, setExchangeRate] = useState("1");

  // The three computed columns. Empty means "follow the figures"; anything
  // typed is an override and is sent as given.
  const [marketValue, setMarketValue] = useState("");
  const [bookValue, setBookValue] = useState("");
  const [accruedProfit, setAccruedProfit] = useState("");

  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
      .catch(() => undefined);
  }, []);

  const rule = INSTRUMENTS.find((row) => row.code === instrument);
  const perHundred = rule?.perHundred ?? true;
  const active = participants.filter((row) => !row.exited_on);

  // What the figures imply, before any override.
  const units = amount(holding);
  const price = amount(marketPrice);
  const cost = amount(averageCost);
  const impliedMarket =
    units !== 0 && price !== 0 ? round2(perHundred ? (units * price) / 100 : units * price) : 0;
  const impliedBook = perHundred ? round2(units) : cost !== 0 ? round2(units * cost) : 0;
  const impliedAccrued = perHundred && impliedMarket !== 0 ? round2(impliedMarket - impliedBook) : 0;

  const shownMarket = marketValue === "" ? impliedMarket : amount(marketValue);
  const shownBook = bookValue === "" ? impliedBook : amount(bookValue);
  const shownAccrued = accruedProfit === "" ? impliedAccrued : amount(accruedProfit);

  async function submit() {
    setError(null);
    if (!securityCode.trim() || !securityName.trim()) {
      return setError("A holding needs a security code and name");
    }
    if (rule?.rateRequired && amount(profitRate) === 0) {
      return setError(`A ${rule.label.toLowerCase()} must carry the profit rate it earns`);
    }

    setSaving(true);
    try {
      await addHolding(fundID, valuation.id, {
        security_code: securityCode.trim(),
        security_name: securityName.trim(),
        instrument_type: instrument,
        asset_class_code: assetClassCode,
        client_id: clientID || undefined,
        region,
        maturity_date: maturity || undefined,
        profit_rate_pct: perHundred ? amount(profitRate) : 0,
        holding: units,
        market_price: price,
        market_value: shownMarket,
        book_value: shownBook,
        accrued_profit: perHundred ? shownAccrued : 0,
        average_cost: cost,
        currency: holdingCurrency,
        exchange_rate: amount(exchangeRate) || undefined,
        counterparty: counterparty.trim() || undefined,
      });
      onDone(`${securityCode.trim()} recorded against the valuation.`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The holding could not be recorded");
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Add a holding — ${fundName}`}
      description={`Valued as at ${valuation.valuation_date}. A deposit or sukuk is quoted per 100 of nominal and must carry the profit rate it earns; a unit trust, equity or property holding is quoted per unit and earns a return rather than a rate.`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Recording…" : "Record the holding"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field
          label="Client"
          hint={
            active.length
              ? "Leave blank where the fund pools its holdings across every participant."
              : "No clients admitted yet — the holding will be pooled."
          }
        >
          <Select value={clientID} onChange={(event) => setClientID(event.target.value)}>
            <option value="">Pooled across the fund</option>
            {active.map((row) => (
              <option key={row.id} value={row.client_id}>
                {row.client_name || row.client_id}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Instrument type">
          <Select value={instrument} onChange={(event) => setInstrument(event.target.value)}>
            {INSTRUMENTS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Security code">
          <Input
            value={securityCode}
            onChange={(event) => setSecurityCode(event.target.value)}
            placeholder="FDGA215B"
          />
        </Field>

        <Field label="Security name">
          <Input
            value={securityName}
            onChange={(event) => setSecurityName(event.target.value)}
            placeholder="Gulf African wakala deposit"
          />
        </Field>

        <Field
          label="Asset class"
          hint="From the investment universe; the fund must be permitted to hold it."
        >
          <Select
            value={assetClassCode}
            onChange={(event) => setAssetClassCode(event.target.value)}
          >
            {classes.map((assetClass) => (
              <option key={assetClass.id} value={assetClass.code}>
                {assetClass.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Custodian bank"
          hint="Feeds the single-counterparty concentration limit in the risk appetite register."
        >
          <Input
            list="custodian-register"
            value={counterparty}
            onChange={(event) => setCounterparty(event.target.value)}
            placeholder="Gulf African Bank"
          />
          <datalist id="custodian-register">
            {custodians.map((custodian) => (
              <option key={custodian.id} value={custodian.name} />
            ))}
          </datalist>
        </Field>

        <Field label="Region">
          <Select value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="DOMESTIC">Domestic</option>
            <option value="GLOBAL">Global</option>
          </Select>
        </Field>

        <Field label="Maturity date" hint="On or after the valuation date.">
          <Input type="date" value={maturity} onChange={(event) => setMaturity(event.target.value)} />
        </Field>

        <Field
          label="Profit rate %"
          hint={
            rule?.rateRequired
              ? "Required for this instrument."
              : perHundred
                ? "Optional."
                : "Not applicable — this instrument earns a return, not a rate."
          }
        >
          <Input
            inputMode="decimal"
            value={profitRate}
            disabled={!perHundred}
            onChange={(event) => setProfitRate(event.target.value)}
          />
        </Field>

        <Field
          label="Holding"
          hint={perHundred ? "The nominal amount placed." : "The number of units held."}
        >
          <Input
            inputMode="decimal"
            value={holding}
            onChange={(event) => setHolding(event.target.value)}
          />
        </Field>

        <Field
          label="Market price"
          hint={perHundred ? "Quoted per 100 of nominal." : "Per unit."}
        >
          <Input
            inputMode="decimal"
            value={marketPrice}
            onChange={(event) => setMarketPrice(event.target.value)}
          />
        </Field>

        <Field label="Average cost" hint={perHundred ? "Optional." : "Per unit; sets the book value."}>
          <Input
            inputMode="decimal"
            value={averageCost}
            onChange={(event) => setAverageCost(event.target.value)}
          />
        </Field>

        <Field label="Currency">
          <Select
            value={holdingCurrency}
            onChange={(event) => setHoldingCurrency(event.target.value)}
          >
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field
          label="Exchange rate"
          hint={
            holdingCurrency === currency
              ? `Same as the fund's ${currency}.`
              : `Shillings per ${holdingCurrency}; the published rate is used when left at 1.`
          }
        >
          <Input
            inputMode="decimal"
            value={exchangeRate}
            onChange={(event) => setExchangeRate(event.target.value)}
          />
        </Field>
      </FormGrid>

      <h4 className="font-semibold mt-4 mb-1">Worked out from the figures</h4>
      <p className="muted mt-0 mb-2">
        {perHundred
          ? "Market value is the nominal at the quoted price per 100; book value is the nominal itself; accrued profit is the difference. Type over any of them to match the statement."
          : "Market value is the units at the price and book value is the units at average cost. An instrument that earns no rate accrues no profit."}
      </p>

      <FormGrid>
        <Computed
          label="Market value"
          value={marketValue}
          implied={impliedMarket}
          shown={shownMarket}
          currency={holdingCurrency}
          onChange={setMarketValue}
        />
        <Computed
          label="Book value"
          value={bookValue}
          implied={impliedBook}
          shown={shownBook}
          currency={holdingCurrency}
          onChange={setBookValue}
        />
        <Computed
          label="Accrued profit"
          value={accruedProfit}
          implied={impliedAccrued}
          shown={shownAccrued}
          currency={holdingCurrency}
          disabled={!perHundred}
          onChange={setAccruedProfit}
        />
        <Field label="Share of the fund and of its class">
          <p className="muted m-0">
            Worked out when the valuation is finalised — a line&apos;s share is only known once
            every holding is in.
          </p>
        </Field>
      </FormGrid>
    </Modal>
  );
}

/** A column that follows the figures until someone types over it. */
function Computed({
  label,
  value,
  implied,
  shown,
  currency,
  disabled = false,
  onChange,
}: {
  label: string;
  value: string;
  implied: number;
  shown: number;
  currency: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const overridden = value !== "" && Math.abs(amount(value) - implied) > 0.005;

  return (
    <Field
      label={label}
      hint={disabled ? "Not applicable to this instrument." : formatMoney(shown, currency)}
    >
      <div className="flex gap-2 items-center">
        <Input
          inputMode="decimal"
          disabled={disabled}
          value={value === "" ? (implied === 0 ? "" : String(implied)) : value}
          onChange={(event) => onChange(event.target.value)}
        />
        {overridden ? (
          <button
            type="button"
            className="btn-secondary whitespace-nowrap"
            onClick={() => onChange("")}
            title="Go back to the figure the arithmetic gives"
          >
            Reset
          </button>
        ) : null}
      </div>
      {overridden ? (
        <Pill tone="amber">{`Overridden — the figures give ${formatMoney(implied, currency)}`}</Pill>
      ) : null}
    </Field>
  );
}
