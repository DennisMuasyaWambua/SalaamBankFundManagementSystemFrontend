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
