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

  const baseRate = rateSet?.rates.find((rate) => rate.currency === BASE_CURRENCY);
  // CBK quotes everything against the shilling, so the figure worth stating
  // is the cross rate into the display currency, not the raw CBK number on
  // its own — that number is "1 {currency} = N KES", not "= N {BASE}".
  const crossRate =
    baseRate && baseRate.kes_per_unit > 0 ? activeRate.kes_per_unit / baseRate.kes_per_unit : null;

  const note = `1 ${activeRate.currency} = ${crossRate?.toFixed(4) ?? "?"} ${BASE_CURRENCY} (CBK: 1 ${
    activeRate.currency
  } = ${activeRate.kes_per_unit} KES) · ${rateSet?.source ?? ""}${
    rateSet?.fetched_at ? ` · retrieved ${new Date(rateSet.fetched_at).toLocaleString("en-KE")}` : ""
  }`;

  return (
    <span className="flex items-center gap-2">
      <span className="muted" title={note}>
        {crossRate?.toFixed(4) ?? "—"} · {formatDate(activeRate.rate_date)}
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
 * A dollar amount rendered in the display currency.
 *
 * Takes the USD figure the API returned and converts for display only, so
 * the underlying number is never rounded into storage. The prop is still
 * named `kes` — a holdover from when the books were kept in shillings — but
 * every value passed through it is USD; renaming the prop at every one of
 * its call sites is tracked separately from this currency change.
 */
export function Money({ kes: amount }: { kes: number }) {
  const { currency, convert } = useCurrency();
  return <>{formatMoney(convert(amount), currency)}</>;
}
