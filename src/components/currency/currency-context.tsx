"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { ExchangeRate, ExchangeRateSet } from "@/lib/types";

/**
 * The display currency a screen is showing money in.
 *
 * The books are kept in shillings — every figure the API returns is KES — so
 * switching currency is presentation only. Nothing is converted server-side
 * and no amount is ever stored converted.
 */

export const BASE_CURRENCY = "KES";

/* ---- The remembered choice -------------------------------------------
   Kept in localStorage so it survives navigating away and back. Read through
   useSyncExternalStore rather than restored in an effect: that is the
   supported way to read browser-only state without a hydration mismatch, and
   it avoids the setState-in-effect pattern the compiler lint rejects. It also
   keeps two open tabs in step, via the storage event. */

const STORAGE_KEY = "salaam.display-currency";
const listeners = new Set<() => void>();

function readStored(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? BASE_CURRENCY;
  } catch {
    // Private browsing, or storage disabled. The default is still usable.
    return BASE_CURRENCY;
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function writeStored(currency: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, currency);
  } catch {
    // Not being able to remember the choice must not stop the user making it,
    // so the listeners below still fire and the page still switches.
  }
  for (const listener of listeners) listener();
}

/** The server has no stored preference, so it always renders the base. */
function serverSnapshot(): string {
  return BASE_CURRENCY;
}

/* ---- Context ---- */

interface CurrencyValue {
  /** The currency figures are being displayed in. */
  currency: string;
  setCurrency: (currency: string) => void;
  /** Converts a shilling amount into the display currency. */
  convert: (kes: number) => number;
  /** The rate in force, or null when displaying the base currency. */
  activeRate: ExchangeRate | null;
  /** Currencies the switcher can offer: the base plus whatever CBK gave us. */
  options: string[];
  rateSet: ExchangeRateSet | null;
}

const CurrencyContext = createContext<CurrencyValue | null>(null);

export function CurrencyProvider({
  rateSet,
  offer,
  children,
}: {
  rateSet: ExchangeRateSet | null;
  /**
   * Which non-base currencies this screen offers. A currency is only shown
   * when a rate for it actually arrived — an option that cannot convert is
   * worse than no option.
   */
  offer?: string[];
  children: ReactNode;
}) {
  const stored = useSyncExternalStore(subscribe, readStored, serverSnapshot);

  const available = useMemo(() => {
    const wanted = offer ?? rateSet?.rates.map((rate) => rate.currency) ?? [];
    const priced = new Set(rateSet?.rates.map((rate) => rate.currency) ?? []);
    return wanted.filter((code) => priced.has(code));
  }, [offer, rateSet]);

  const options = useMemo(() => [BASE_CURRENCY, ...available], [available]);

  // A remembered currency whose rate is no longer available falls back to the
  // base rather than rendering amounts it cannot convert.
  const currency = options.includes(stored) ? stored : BASE_CURRENCY;

  const activeRate = useMemo(() => {
    if (currency === BASE_CURRENCY) return null;
    return rateSet?.rates.find((rate) => rate.currency === currency) ?? null;
  }, [currency, rateSet]);

  const convert = useCallback(
    (kes: number) => {
      if (!activeRate || activeRate.kes_per_unit <= 0) return kes;
      return kes / activeRate.kes_per_unit;
    },
    [activeRate],
  );

  const setCurrency = useCallback((next: string) => writeStored(next), []);

  const value = useMemo<CurrencyValue>(
    () => ({ currency, setCurrency, convert, activeRate, options, rateSet: rateSet ?? null }),
    [currency, setCurrency, convert, activeRate, options, rateSet],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyValue {
  const value = useContext(CurrencyContext);
  if (!value) throw new Error("useCurrency must be used inside CurrencyProvider");
  return value;
}
