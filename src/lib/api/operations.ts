import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ApprovalRequest,
  AuditLogEntry,
  ClientFixedDepositSchedule,
  Custodian,
  CustodyCashAccountOption,
  FacilityOutcome,
  FixedDepositProfitSchedule,
  AccrueProfitResult,
  FixedDepositPushResult,
  LedgerAccount,
  PrivateFinancingRepaymentResult,
  PrivateFinancingSchedule,
  SearchResponse,
  IPSMandate,
  Order,
  OrderCaptureSpec,
  OrderDocument,
  ProfitReceivedTransaction,
  ReconciliationResult,
  Role,
  SukukCouponCollectResult,
  SukukCouponSchedule,
  User,
  ValuationResult,
} from "@/lib/types";

export function listCustodians() {
  return api.get<Custodian[]>(APP_ROUTES.proxy(BACKEND_ROUTES.custodians.list));
}

/** Where a placement in this custodian and currency actually lands, ahead
 *  of posting anything — what a portfolio's own opening receipt and every
 *  order's draw-down already resolve to silently. */
export function resolveCustodyCashAccount(params: {
  custodian_id?: string;
  custodian?: string;
  currency: string;
}) {
  return api.get<LedgerAccount>(APP_ROUTES.proxy(BACKEND_ROUTES.custodians.cashAccount(params)));
}

/** Every account that lookup could ever produce, for a direct picker. */
export function listCustodyCashAccounts() {
  return api.get<CustodyCashAccountOption[]>(APP_ROUTES.proxy(BACKEND_ROUTES.custodians.cashAccounts));
}

export function createCustodian(payload: {
  name: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
}) {
  return api.post<Custodian>(APP_ROUTES.proxy(BACKEND_ROUTES.custodians.create), payload);
}

export function updateCustodian(
  custodianID: string,
  payload: Partial<{
    name: string;
    contact_name: string;
    contact_email: string;
    contact_phone: string;
    notes: string;
    active: boolean;
  }>,
) {
  return api.patch<Custodian>(APP_ROUTES.proxy(BACKEND_ROUTES.custodians.update(custodianID)), payload);
}

export function listOrderDocuments(orderID: string) {
  return api.get<OrderDocument[]>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.documents(orderID)));
}

/** Activity recorded against one fixed deposit and its rollover lineage. */
export function fetchFixedDepositActivity(orderID: string) {
  return api.get<AuditLogEntry[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.activity(orderID)),
  );
}

export function uploadOrderDocument(
  orderID: string,
  file: File,
  fields: { category: string; description?: string },
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("category", fields.category);
  if (fields.description) form.append("description", fields.description);
  return api.upload<OrderDocument>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.documents(orderID)), form);
}

export function deleteOrderDocument(orderID: string, documentID: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.document(orderID, documentID)));
}

export function createOrder(payload: {
  portfolio_id: string;
  instrument_id: string;
  asset_class?: string;
  side: string;
  amount: number;
  /** What the amount is denominated in; the base currency where left out. */
  currency?: string;
  price_rate?: number;
  /** The date the money is placed; today where left out. */
  placement_date?: string;
  maturity_date?: string;
  counterparty?: string;
  /** Overrides which ledger account the principal posts to; left out, it
   *  resolves automatically from the asset class. */
  account_code?: string;
  rationale?: string;
  /** The asset class's own terms, keyed as its capture spec names them. */
  details?: Record<string, string>;
}) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.create), payload);
}

/** One order exactly as it is on file — what an edit form seeds itself from. */
export function fetchOrder(orderID: string) {
  return api.get<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.detail(orderID)));
}

/**
 * Corrects an order's own terms — the same fields createOrder captures,
 * minus the asset class and side themselves. Refused once anything has
 * posted against the order or it has rolled over; use a dated rate or
 * split change for the split/rate going forward instead, or reject,
 * liquidate or roll the order over to end it.
 */
export function updateOrder(
  orderID: string,
  payload: {
    portfolio_id?: string;
    instrument_id: string;
    amount: number;
    currency?: string;
    price_rate?: number;
    placement_date: string;
    maturity_date?: string;
    counterparty?: string;
    /** Overrides which ledger account the principal posts to; left out, it
     *  resolves automatically from the asset class. Locked once anything
     *  has posted, the same as amount, currency and rate. */
    account_code?: string;
    rationale?: string;
    details?: Record<string, string>;
  },
) {
  return api.patch<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.update(orderID)), payload);
}

/** How each asset class is captured — one spec per class an order may be raised in. */
export function listOrderCaptureSpecs() {
  return api.get<OrderCaptureSpec[]>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.captureSpec));
}

export function upsertIPS(
  portfolioID: string,
  payload: {
    min_cash_pct: number;
    sukuk_max_pct: number;
    property_max_pct: number;
    review_date?: string;
  },
) {
  return api.put<IPSMandate>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.ips(portfolioID)), payload);
}

export function runReconciliation() {
  return api.post<ReconciliationResult>(APP_ROUTES.proxy("/api/reconciliation/run"));
}

export function runValuation() {
  return api.post<ValuationResult>(APP_ROUTES.proxy("/api/valuation/run"));
}

export function checkOrder(orderID: string) {
  return api.post<ApprovalRequest>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.check(orderID)));
}

export function approveOrder(orderID: string) {
  return api.post<ApprovalRequest>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.approve(orderID)));
}

export function rejectOrder(orderID: string) {
  return api.post<ApprovalRequest>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.reject(orderID)));
}

export function deleteOrder(orderID: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.delete(orderID)));
}

export function rolloverOrder(
  orderID: string,
  payload: {
    instrument_id: string;
    amount: number;
    currency?: string;
    price_rate?: number;
    placement_date?: string;
    maturity_date?: string;
    counterparty?: string;
    rationale?: string;
    /** The successor's own class-specific terms. Left out, the matured
     *  placement's are carried forward. */
    details?: Record<string, string>;
  },
) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.rollover(orderID)), payload);
}

export function liquidateOrder(orderID: string, effectiveDate?: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.liquidate(orderID)), {
    effective_date: effectiveDate || undefined,
  });
}

/**
 * Credits a fixed deposit's profit, earned so far, into its portfolio's
 * cash balance and the ledger — without closing the placement out. Safe to
 * call again before more has accrued: `pushed` on the result comes back 0
 * rather than crediting the same profit twice.
 *
 * receivedOn dates the receipt — cash is banked on a date, routinely
 * recorded a day or two later, and that is also the as-of date the
 * schedule is read at, so a future date is refused by the service. Blank
 * is today.
 */
export function pushFixedDepositProfit(orderID: string, receivedOn = "") {
  return api.post<FixedDepositPushResult>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.pushProfit(orderID)), {
    received_on: receivedOn,
  });
}

/**
 * Every still-posted profit receipt against one order, newest first — any
 * asset class, since they all post through the same journal entry. No
 * permission beyond being signed in.
 */
export function fetchProfitReceivedTransactions(orderID: string) {
  return api.get<ProfitReceivedTransaction[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.profitReceived(orderID)),
  );
}

/**
 * Raises the profit for every period that has ended and not been accrued —
 * income, the tax and fee payables carved off it and the client's share —
 * without moving cash. Receiving it is the separate push / collect step.
 * `through` stops at a period such as "2026-04"; blank accrues all that ended.
 */
export function accrueProfit(orderID: string, through?: string) {
  return api.post<AccrueProfitResult>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.accrueProfit(orderID)), {
    through: through || undefined,
  });
}

/**
 * Seeds a historical fixed-deposit placement's already-accrued profit at
 * cutover — months already closed out under the old book before this one
 * existed. A one-time figure, refused once any profit has actually moved
 * through this system (pushed, or seeded already).
 */
export function setOpeningAccruedProfit(orderID: string, amount: number, reason?: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.openingAccruedProfit(orderID)), {
    amount,
    reason,
  });
}

/** One fixed deposit's profit schedule, month by month over its own term. */
export function fetchProfitSchedule(orderID: string, asOf?: string) {
  return api.get<FixedDepositProfitSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.profitSchedule(orderID, asOf)),
  );
}

/** Every fixed deposit one client holds, scheduled and combined in shillings. */
export function fetchClientFixedDepositSchedule(clientID: string, asOf?: string) {
  return api.get<ClientFixedDepositSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.fixedDepositSchedule(clientID, asOf)),
  );
}

/**
 * One financing facility's repayment schedule, on a reducing balance:
 * principal falls with each repayment and the profit earned falls with it.
 */
export function fetchRepaymentSchedule(orderID: string, asOf?: string) {
  return api.get<PrivateFinancingSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.repaymentSchedule(orderID, asOf)),
  );
}

/**
 * Collects the next repayment now due on a facility — the principal coming
 * back and the profit earned on it. Exactly one, however many have fallen
 * due unpaid, so a facility in arrears catches up one collection at a time.
 *
 * Safe to call again before another falls due: `collected` comes back false
 * with a message, rather than collecting the same repayment twice.
 */
/**
 * Collect the next repayment due on a facility.
 *
 * `collectedOn` (YYYY-MM-DD) is the day the money actually came in — blank
 * is today. It dates the postings and is the as-of date the schedule is read
 * at, so cash banked on the 12th and recorded on the 14th still lands on the
 * 12th. A future date is refused by the service.
 */
export function recordFacilityRepayment(orderID: string, collectedOn = "") {
  return api.post<PrivateFinancingRepaymentResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.recordRepayment(orderID)),
    { collected_on: collectedOn },
  );
}

/**
 * Closes a facility out before its term runs. The outcome is not optional:
 * `paid_off` collects everything still owing, `written_off` charges it off as
 * irrecoverable — opposite events to the ledger, so which one it is has to
 * be stated rather than guessed.
 */
export function closeFacility(orderID: string, outcome: FacilityOutcome, effectiveDate?: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.closeFacility(orderID)), {
    outcome,
    effective_date: effectiveDate || undefined,
  });
}

/**
 * Changes how a facility divides its profit between the client and SIBK.
 * Applies only to repayments not yet collected — one already collected was
 * divided on the terms in force when it was, and its postings stand.
 */
/**
 * Renegotiate how a facility divides its profit, from the start of a given
 * month (YYYY-MM) — blank being the current one, which is the ordinary case.
 *
 * The change is recorded against that month rather than written over the
 * facility's split: repayments falling earlier keep the split they were
 * always on and are never restated.
 */
export function updateFacilityProfitSplit(
  orderID: string,
  clientSharePct: number,
  effectiveFrom = "",
) {
  return api.patch<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.facilityProfitSplit(orderID)), {
    client_share_pct: clientSharePct,
    effective_from: effectiveFrom,
  });
}

/**
 * Renegotiates a fixed deposit's own profit rate, dated from the month it
 * takes effect (YYYY-MM) — a monthly-rollover Wakala placement repriced
 * between legs without being closed out and raised afresh each time.
 * Months before the change keep the rate they were struck at.
 */
export function addFixedDepositRateChange(orderID: string, ratePct: number, effectiveFrom: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.rateChanges(orderID)), {
    rate_pct: ratePct,
    effective_from: effectiveFrom,
  });
}

/** Drops one dated rate change; that month onward reverts to the rate in
 *  force immediately before it. */
export function removeFixedDepositRateChange(orderID: string, month: string) {
  return api.delete<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.rateChange(orderID, month)));
}

/**
 * Fixes the rate a fixed deposit was raised at in the first place — not a
 * renegotiation from some month onward, but the figure having been wrong
 * from day one (a cutover unit mismatch, say). Applies to the whole term,
 * past and future: the next profit push catches up whatever the correction
 * means was under- or over-credited so far, without touching anything
 * already posted. Refused once a dated rate change is already on file.
 */
export function correctFixedDepositRate(orderID: string, ratePct: number, reason: string) {
  return api.patch<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.fixedDepositRateCorrection(orderID)), {
    rate_pct: ratePct,
    reason,
  });
}

/**
 * Renegotiates a fixed deposit's own client/bank split, dated from the month
 * it takes effect (YYYY-MM) — the same dated-change pattern a facility's own
 * profit split uses. Months before the change keep the split they were
 * struck at; nothing already scheduled or posted is restated.
 */
export function addFixedDepositShareChange(orderID: string, clientSharePct: number, effectiveFrom: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.shareChanges(orderID)), {
    client_share_pct: clientSharePct,
    effective_from: effectiveFrom,
  });
}

/** Drops one dated split change; that month onward reverts to the split in
 *  force immediately before it. */
export function removeFixedDepositShareChange(orderID: string, month: string) {
  return api.delete<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.shareChange(orderID, month)));
}

/** One sukuk holding's coupon calendar, the same shape a fixed deposit's
 *  profit schedule takes — including its own client/bank split. */
export function fetchSukukCouponSchedule(orderID: string, asOf?: string) {
  return api.get<SukukCouponSchedule>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.couponSchedule(orderID, asOf)),
  );
}

/**
 * Receives the next accrued coupon into custody cash. Refused with a message
 * until that coupon has been accrued — cash only clears income already raised.
 *
 * collectedOn dates the receipt — see pushFixedDepositProfit's own
 * receivedOn. Blank is today; a future date is refused by the service.
 */
export function collectSukukCoupon(orderID: string, collectedOn = "") {
  return api.post<SukukCouponCollectResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.orders.collectCoupon(orderID)),
    { collected_on: collectedOn },
  );
}

/**
 * Renegotiates a sukuk holding's own client/bank split, dated from the
 * month it takes effect — the same dated-change pattern a fixed deposit's
 * own split uses. Coupons already fallen due keep the split they fell due
 * on.
 */
export function addSukukShareChange(orderID: string, clientSharePct: number, effectiveFrom: string) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.sukukShareChanges(orderID)), {
    client_share_pct: clientSharePct,
    effective_from: effectiveFrom,
  });
}

/** Drops one dated split change on a sukuk holding; that month onward
 *  reverts to the split in force immediately before it. */
export function removeSukukShareChange(orderID: string, month: string) {
  return api.delete<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.sukukShareChange(orderID, month)));
}

export function assignRole(userID: number, role: string) {
  return api.patch<User>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.assignRole(userID)), { role });
}

export function suspendUser(userID: number) {
  return api.post<User>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.suspendUser(userID)));
}

export function reinstateUser(userID: number) {
  return api.post<User>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.reinstateUser(userID)));
}

export function deleteUser(userID: number) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.deleteUser(userID)));
}

/** Replaces the role's whole grant set — send everything it should hold. */
export function setRolePermissions(roleID: number, permissions: string[]) {
  return api.put<Role>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.rolePermissions(roleID)), {
    permissions,
  });
}

export function search(term: string) {
  return api.get<SearchResponse>(APP_ROUTES.proxy(BACKEND_ROUTES.search.query(term)));
}
