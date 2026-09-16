import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ApprovalRequest,
  IPSMandate,
  Order,
  Portfolio,
  ReconciliationResult,
  Role,
  User,
  ValuationResult,
} from "@/lib/types";

export function createPortfolio(payload: {
  client_id: string;
  name: string;
  mandate_type?: string;
  custodian?: string;
  aum?: number;
  cash_balance?: number;
}) {
  return api.post<Portfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.create), payload);
}

export function createOrder(payload: {
  portfolio_id: string;
  instrument_id: string;
  asset_class?: string;
  side: string;
  amount: number;
  price_rate?: number;
  maturity_date?: string;
  counterparty?: string;
  rationale?: string;
}) {
  return api.post<Order>(APP_ROUTES.proxy(BACKEND_ROUTES.orders.create), payload);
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
