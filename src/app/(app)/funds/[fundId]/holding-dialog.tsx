"use client";

import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { addHolding } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { listCustodians } from "@/lib/api/operations";
import { formatDate, formatMoney } from "@/lib/format";
import {
  CURRENCIES,
  INSTRUMENTS,
  amount,
  figuresFor,
  instrumentRule,
  emptyLine,
  type HoldingLine,
} from "@/lib/funds/holding-maths";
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
  const [line, setLine] = useState<HoldingLine>(() =>
    emptyLine("single", { assetClassCode: classes[0]?.code ?? "", currency }),
  );
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function patch(changes: Partial<HoldingLine>) {
    setLine((current) => ({ ...current, ...changes }));
  }

  useEffect(() => {
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
      .catch(() => undefined);
  }, []);

  const rule = instrumentRule(line.instrument);
  const perHundred = rule.perHundred;
  const active = participants.filter((row) => !row.exited_on);
  const figures = figuresFor(line);

  async function submit() {
    setError(null);
    if (!line.securityCode.trim() || !line.securityName.trim()) {
      return setError("A holding needs a security code and name");
    }
    if (rule.rateRequired && amount(line.profitRate) === 0) {
      return setError(`A ${rule.label.toLowerCase()} must carry the profit rate it earns`);
    }

    setSaving(true);
    try {
      await addHolding(fundID, valuation.id, {
        security_code: line.securityCode.trim(),
        security_name: line.securityName.trim(),
        instrument_type: line.instrument,
        asset_class_code: line.assetClassCode,
        client_id: line.clientID || undefined,
        region: line.region,
        maturity_date: line.maturity || undefined,
        profit_rate_pct: perHundred ? amount(line.profitRate) : 0,
        holding: amount(line.holding),
        market_price: amount(line.marketPrice),
        // Sent only where a figure was typed over the arithmetic: the
        // server derives the rest the same way, and a market value of
        // nought means a holding written down to nothing.
        market_value: line.marketValue.trim() === "" ? undefined : figures.market,
        book_value: line.bookValue.trim() === "" ? undefined : figures.book,
        accrued_profit: line.accruedProfit.trim() === "" ? undefined : figures.accrued,
        average_cost: amount(line.averageCost),
        currency: line.currency,
        exchange_rate: amount(line.exchangeRate) || undefined,
        stated_pct_of_market_value:
          line.statedPct.trim() === "" ? undefined : amount(line.statedPct),
        counterparty: line.custodian.trim() || undefined,
      });
      onDone(`${line.securityCode.trim()} recorded against the valuation.`);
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
      description={`Valued as at ${formatDate(valuation.valuation_date)}. A deposit or sukuk is quoted per 100 of nominal and must carry the profit rate it earns; a unit trust, equity or property holding is quoted per unit and earns a return rather than a rate.`}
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
          <Select value={line.clientID} onChange={(event) => patch({ clientID: event.target.value })}>
            <option value="">Pooled across the fund</option>
            {active.map((row) => (
              <option key={row.id} value={row.client_id}>
                {row.client_name || row.client_id}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Instrument type">
          <Select value={line.instrument} onChange={(event) => patch({ instrument: event.target.value })}>
            {INSTRUMENTS.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Security code">
          <Input
            value={line.securityCode}
            onChange={(event) => patch({ securityCode: event.target.value })}
            placeholder="FDGA215B"
          />
        </Field>

        <Field label="Security name">
          <Input
            value={line.securityName}
            onChange={(event) => patch({ securityName: event.target.value })}
            placeholder="Gulf African wakala deposit"
          />
        </Field>

        <Field
          label="Asset class"
          hint="From the investment universe; the fund must be permitted to hold it."
        >
          <Select
            value={line.assetClassCode}
            onChange={(event) => patch({ assetClassCode: event.target.value })}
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
            value={line.custodian}
            onChange={(event) => patch({ custodian: event.target.value })}
            placeholder="Gulf African Bank"
          />
          <datalist id="custodian-register">
            {custodians.map((custodian) => (
              <option key={custodian.id} value={custodian.name} />
            ))}
          </datalist>
        </Field>

        <Field label="Region">
          <Select value={line.region} onChange={(event) => patch({ region: event.target.value })}>
            <option value="DOMESTIC">Domestic</option>
            <option value="GLOBAL">Global</option>
          </Select>
        </Field>

        <Field label="Maturity date" hint="On or after the valuation date.">
          <Input
            type="date"
            value={line.maturity}
            onChange={(event) => patch({ maturity: event.target.value })}
          />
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
            value={line.profitRate}
            disabled={!perHundred}
            onChange={(event) => patch({ profitRate: event.target.value })}
          />
        </Field>

        <Field
          label="Holding"
          hint={perHundred ? "The nominal amount placed." : "The number of units held."}
        >
          <Input
            inputMode="decimal"
            value={line.holding}
            onChange={(event) => patch({ holding: event.target.value })}
          />
        </Field>

        <Field
          label="Market price"
          hint={perHundred ? "Quoted per 100 of nominal." : "Per unit."}
        >
          <Input
            inputMode="decimal"
            value={line.marketPrice}
            onChange={(event) => patch({ marketPrice: event.target.value })}
          />
        </Field>

        <Field label="Average cost" hint={perHundred ? "Optional." : "Per unit; sets the book value."}>
          <Input
            inputMode="decimal"
            value={line.averageCost}
            onChange={(event) => patch({ averageCost: event.target.value })}
          />
        </Field>

        <Field label="Currency">
          <Select
            value={line.currency}
            onChange={(event) => patch({ currency: event.target.value })}
          >
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field
          label="Exchange rate"
          hint={
            line.currency === currency
              ? `Same as the fund's ${currency}.`
              : `Shillings per ${line.currency}; the published rate is used when left at 1.`
          }
        >
          <Input
            inputMode="decimal"
            value={line.exchangeRate}
            onChange={(event) => patch({ exchangeRate: event.target.value })}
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
          value={line.marketValue}
          implied={figures.impliedMarket}
          shown={figures.market}
          currency={line.currency}
          onChange={(value) => patch({ marketValue: value })}
        />
        <Computed
          label="Book value"
          value={line.bookValue}
          implied={figures.impliedBook}
          shown={figures.book}
          currency={line.currency}
          onChange={(value) => patch({ bookValue: value })}
        />
        <Computed
          label="Accrued profit"
          value={line.accruedProfit}
          implied={figures.impliedAccrued}
          shown={figures.accrued}
          currency={line.currency}
          disabled={!perHundred}
          onChange={(value) => patch({ accruedProfit: value })}
        />
        <Field
          label="% Mkt Val"
          hint="What the statement prints as this line's share of the fund. The report works out its own share from the market values, and shows both."
        >
          <Input
            inputMode="decimal"
            value={line.statedPct}
            onChange={(event) => patch({ statedPct: event.target.value })}
          />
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
