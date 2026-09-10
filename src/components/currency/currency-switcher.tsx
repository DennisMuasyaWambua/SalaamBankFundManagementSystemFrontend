"use client";

import { Pill } from "@/components/ui/pill";
import { formatDate, formatMoney } from "@/lib/format";
import { BASE_CURRENCY, useCurrency } from "./currency-context";

/**
 * Switches the display currency, and states the rate it is converting at.
 *
 * The rate's date is always on screen next to the figure it produced. CBK
 * publishes on business days only, so a dashboard opened on a Monday morning
 * is converting at Friday's rate — correct, but misleading unless the screen
 * says which day's rate it used.
 */
export function CurrencySwitcher() {
  const { currency, setCurrency, options, rateSet } = useCurrency();

  const unavailable = options.length <= 1;

  return (
    <div className="flex items-center gap-2">
      <label className="label" htmlFor="display-currency">
        Currency
      </label>
      <select
        id="display-currency"
        className="select w-auto"
        value={currency}
        disabled={unavailable}
        onChange={(event) => setCurrency(event.target.value)}
        title={
          unavailable
            ? "No published exchange rate is available, so only shillings can be shown"
            : `Converted at the ${rateSet?.source ?? "published"} rate`
        }
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>

      <RateNote />
    </div>
  );
}

function RateNote() {
  const { currency, activeRate, rateSet, options } = useCurrency();

  if (options.length <= 1) {
    return (
      <Pill tone="amber">
        {rateSet ? "No rate published" : "Rate unavailable"}
      </Pill>
    );
  }

  if (currency === BASE_CURRENCY) {
    return (
      <span className="muted" title={rateSet?.source_url}>
        Books are kept in {BASE_CURRENCY}
      </span>
    );
  }

  if (!activeRate) return null;

  const note = `1 ${activeRate.currency} = ${activeRate.kes_per_unit} ${BASE_CURRENCY} · ${rateSet?.source ?? ""}${
    rateSet?.fetched_at ? ` · retrieved ${new Date(rateSet.fetched_at).toLocaleString("en-KE")}` : ""
  }`;

  return (
    <span className="flex items-center gap-2">
      <span className="muted" title={note}>
        CBK {activeRate.kes_per_unit} · {formatDate(activeRate.rate_date)}
      </span>
      {activeRate.stale ? (
        <Pill tone="amber">
          {activeRate.age_days} days old
        </Pill>
      ) : null}
    </span>
  );
}

/**
 * A shilling amount rendered in the display currency.
 *
 * Takes the KES figure the API returned and converts for display only, so the
 * underlying number is never rounded into storage.
 */
export function Money({ kes }: { kes: number }) {
  const { currency, convert } = useCurrency();
  return <>{formatMoney(convert(kes), currency)}</>;
}
