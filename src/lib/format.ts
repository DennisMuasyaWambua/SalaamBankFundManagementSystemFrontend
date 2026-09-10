/** Display helpers. The books are kept in Kenyan shillings. */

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
 * Compact money, e.g. "KSh 2.14B" or "USD 16.59M". The thresholds are the
 * same whatever the currency, so switching the dashboard's display currency
 * changes the figure and the prefix but not the shape of the number.
 */
export function formatMoney(
  amount: number | null | undefined,
  currency = "KES",
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "—";
  const prefix = currencyPrefix(currency);
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `${prefix} ${(amount / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${prefix} ${(amount / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${prefix} ${(amount / 1_000).toFixed(1)}K`;
  return `${prefix} ${amount.toLocaleString("en-KE")}`;
}

export function formatKsh(amount: number | null | undefined): string {
  return formatMoney(amount, "KES");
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
