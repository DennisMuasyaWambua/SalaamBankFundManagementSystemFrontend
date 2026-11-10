import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ContractNote,
  ContractNoteDeliveryMethod,
  ContractNoteGenerationResult,
  SettlementsView,
} from "@/lib/types";

/**
 * Contract notes and settlement tracking — Conduct of Business reg 14.
 *
 * A note confirms an executed trade to its client and must not be issued
 * later than the end of the next trading day. Both the deadline and the
 * settlement date are worked out on the server against the business
 * calendar, so nothing here recomputes a date: "the next trading day" after
 * a Friday is Monday, and after a gazetted holiday it is whatever the
 * calendar says.
 */

/** GET /api/settlements */
export function fetchSettlements(
  filters: {
    from?: string;
    to?: string;
    portfolioID?: string;
    status?: string;
    outstandingOnly?: boolean;
  } = {},
) {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.portfolioID) query.set("portfolio_id", filters.portfolioID);
  if (filters.status) query.set("status", filters.status);
  if (filters.outstandingOnly) query.set("outstanding", "true");
  return api.get<SettlementsView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.settlements.list(query.toString())),
  );
}

/** POST /api/settlements/generate — raises a note for every approved trade
 *  that has not got one. One note per trade, so running it again raises
 *  nothing new rather than confirming the same trade twice. */
export function generateContractNotes(asOf?: string) {
  return api.post<ContractNoteGenerationResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.settlements.generate),
    asOf ? { as_of: asOf } : {},
  );
}

/** POST /api/settlements/{id}/issue — the act reg 14 puts its deadline on.
 *  Whether it was met is decided by the calendar, not by the caller. */
export function issueContractNote(id: string) {
  return api.post<ContractNote>(APP_ROUTES.proxy(BACKEND_ROUTES.settlements.issue(id)), {});
}

/** POST /api/settlements/{id}/delivery — the delivery log reg 14 asks for,
 *  including a delivery that failed to arrive. */
export function recordContractNoteDelivery(
  id: string,
  payload: {
    method: ContractNoteDeliveryMethod;
    delivered_on: string;
    to?: string;
    reference?: string;
    note?: string;
    failed?: boolean;
  },
) {
  return api.post<ContractNote>(
    APP_ROUTES.proxy(BACKEND_ROUTES.settlements.delivery(id)),
    payload,
  );
}
