import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  SpecialFundRates,
  SpecialFundRegister,
  SpecialFundSchedule,
  SpecialFundSettingsResult,
} from "@/lib/types";

/**
 * The special fund register and its monthly schedule.
 *
 * Every other asset class earns against terms the firm itself strikes, so a
 * month's profit follows from the placement. A special fund pays what its
 * manager declares and is worth what its manager values it at; neither is
 * ours to compute, and the custodian charges on that declared value. So the
 * two figures are recorded against the fund month by month, and closing a
 * month is what posts it.
 */

/** Every holding — a fund within a portfolio — with what has gone into it. */
export function fetchSpecialFunds() {
  return api.get<SpecialFundRegister>(APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.list));
}

/** One holding month by month, from its first subscription to this month. */
export function fetchSpecialFundSchedule(key: string) {
  return api.get<SpecialFundSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.schedule(key)),
  );
}

/**
 * Records what the fund manager declared for a month and what the holding was
 * worth at the end of it. Either figure alone is accepted — the two arrive
 * from different places at different times.
 */
export function recordSpecialFundMonth(
  key: string,
  input: { month: string; gross_profit?: number; market_value?: number; notes?: string },
) {
  return api.post<SpecialFundSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.recordMonth(key)),
    input,
  );
}

/**
 * Signs a month off and posts it. Refused until the month-end market value is
 * recorded — the custodian charges on that value, not on the schedule's own
 * estimate — and months close in order.
 */
export function closeSpecialFundMonth(key: string, month: string) {
  return api.post<SpecialFundSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.closeMonth(key)),
    { month },
  );
}

/** The four rates one fund is worked out under. */
export function fetchSpecialFundSettings(key: string) {
  return api.get<SpecialFundRates>(APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.settings(key)));
}

/**
 * Sets those rates. Months already closed keep the rates they were closed on;
 * the result says how many that is.
 */
export function saveSpecialFundSettings(key: string, rates: SpecialFundRates) {
  return api.put<SpecialFundSettingsResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.specialFund.settings(key)),
    rates,
  );
}
