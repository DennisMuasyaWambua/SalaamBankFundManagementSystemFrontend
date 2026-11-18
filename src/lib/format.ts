/** Display helpers. The books are kept in US dollars. */

/** How each currency is prefixed on screen. */
const CURRENCY_PREFIX: Record<string, string> = {
  KES: "KSh",
  USD: "USD",
  GBP: "GBP",
  EUR: "EUR",
};

export function currencyPrefix(currency: string): string {
  return CURRENCY_PREFIX[currency] ?? currency;
}

/**
 * Money, in full — "KSh 2,140,000,000" rather than "KSh 2.14B". A figure
 * someone is accountable for is never abbreviated: the reader should never
 * have to guess whether "2.1M" was rounded from 2,051,000 or 2,149,999.
 */
export function formatMoney(
  amount: number | null | undefined,
  currency = "USD",
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—";
  const prefix = currencyPrefix(currency);
  return `${prefix} ${amount.toLocaleString("en-KE")}`;
}

/**
 * @deprecated Named for the shilling from when that was the base currency.
 * Every value passed through it is now USD — see formatMoney's own default.
 * Kept because dozens of call sites still use the old name; rename it at
 * them is tracked separately from this currency change.
 */
export function formatKsh(amount: number | null | undefined): string {
  return formatMoney(amount, "USD");
}

export function formatNumber(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—";
  return amount.toLocaleString("en-KE");
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * A date field exactly as `<input type="date">` and the backend's own
 * date parsing both need it — "2026-08-18" — from whatever the API handed
 * back, typically "2026-08-18T00:00:00Z".
 *
 * Use this, not the raw field, wherever an API date seeds an editable date
 * input. Skipping it is not merely a display glitch: a native date input
 * given anything but exactly YYYY-MM-DD renders empty rather than showing
 * the value (so a date the reader never meant to touch looks blank), and a
 * field left untouched is then submitted back as that same full timestamp
 * — which the backend's own strict YYYY-MM-DD parse rejects outright. The
 * save then fails with an error that names no field, over a date nobody
 * was trying to change.
 */
export function dateOnly(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

/**
 * A stored date as the CMA return prints it: `dd/mm/yy HH:MM`.
 *
 * Read deliberately off the string rather than through `new Date(...)`. A
 * `date` column comes back from the backend as a full timestamp
 * ("2026-10-31T00:00:00Z"), and parsing that into a Date shifts it into the
 * viewer's zone — in Nairobi, UTC+3, the same value would render 03:00, three
 * hours away from what the exported workbook shows for the identical figure.
 * No Date is constructed, so the screen and the .xlsx always agree.
 */
export function formatPeriodDate(value: string | null | undefined): string {
  if (!value) return "—";
  const parts = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value);
  if (!parts) return value;
  const [, year, month, day, hour = "00", minute = "00"] = parts;
  return `${day}/${month}/${year.slice(2)} ${hour}:${minute}`;
}

/**
 * A genuine instant — when something was approved or signed off — in the same
 * `dd/mm/yy HH:MM` shape, stated in Nairobi time. Unlike formatPeriodDate this
 * one must convert: the hour an approver actually acted is the point of it.
 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date
    .toLocaleString("en-GB", {
      timeZone: "Africa/Nairobi",
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
    .replace(", ", " ");
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Short display name for a client, whose name lives on the sub-detail record. */
export function clientDisplayName(client: {
  individual_details?: { full_legal_name: string } | null;
  corporate_details?: { company_name: string } | null;
  client_id: string;
}): string {
  return (
    client.individual_details?.full_legal_name ??
    client.corporate_details?.company_name ??
    "Unnamed client"
  );
}

export function shortId(id: string, length = 8): string {
  return id.length > length ? `${id.slice(0, length)}…` : id;
}
