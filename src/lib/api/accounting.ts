import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  AccountingReconciliation,
  AccountingSummary,
  BalanceSheet,
  ClientStatement,
  FundsLedger,
  GeneralLedgerRow,
  InvestmentAccountingRow,
  LedgerAccount,
  ProfitAndLoss,
  Transaction,
  TransactionSummary,
  TrialBalance,
} from "@/lib/types";

/**
 * Browser-side accounting calls. Reads go through the proxy too rather than
 * being fetched server-side, because the hub loads each tab's panel on demand
 * and refreshes it after a posting without a full navigation.
 */

function withQuery(path: string, params: Readonly<Record<string, string | undefined>>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return APP_ROUTES.proxy(query ? `${path}?${query}` : path);
}

export function getAccountingSummary() {
  return api.get<AccountingSummary>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.summary));
}

/** An index signature keeps these usable as query parameters directly. */
export interface TransactionQuery {
  [key: string]: string | undefined;
  type?: string;
  status?: string;
  client_id?: string;
  portfolio_id?: string;
  from?: string;
  to?: string;
}

export function listTransactions(query: TransactionQuery = {}) {
  return api.get<TransactionSummary[]>(withQuery(BACKEND_ROUTES.accounting.transactions, query));
}

export interface CreateTransactionPayload {
  txn_type: string;
  txn_date?: string;
  reference?: string;
  portfolio_id?: string;
  counter_portfolio_id?: string;
  order_id?: string;
  asset_class?: string;
  currency?: string;
  amount: number;
  fx_rate?: number;
  debit_account?: string;
  credit_account?: string;
  narration?: string;
  document_url?: string;
}

export function createTransaction(payload: CreateTransactionPayload) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.transactions),
    payload,
  );
}

/** Posting is the checker's action; the backend refuses the maker's own. */
export function postTransaction(transactionID: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.postTransaction(transactionID)),
  );
}

/** Creates a linked contra entry — the original posting is never rewritten. */
export function reverseTransaction(transactionID: string, reason?: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.reverseTransaction(transactionID)),
    { reason: reason ?? "" },
  );
}

export function listLedgerAccounts() {
  return api.get<LedgerAccount[]>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.accounts));
}

export function createLedgerAccount(payload: {
  code: string;
  name: string;
  type: string;
  sub_ledger?: string;
  currency?: string;
}) {
  return api.post<LedgerAccount>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.accounts), payload);
}

export function getFundsLedger(query: TransactionQuery = {}) {
  return api.get<FundsLedger>(withQuery(BACKEND_ROUTES.accounting.clientFunds, query));
}

export function getClientStatement(params: {
  client_id: string;
  portfolio_id?: string;
  from?: string;
  to?: string;
}) {
  return api.get<ClientStatement>(withQuery(BACKEND_ROUTES.accounting.statement, params));
}

export function getInvestmentAccounting(assetClass?: string) {
  return api.get<InvestmentAccountingRow[]>(
    withQuery(BACKEND_ROUTES.accounting.investments, { asset_class: assetClass }),
  );
}

export function getGeneralLedger(params: { account?: string; from?: string; to?: string } = {}) {
  return api.get<GeneralLedgerRow[]>(withQuery(BACKEND_ROUTES.accounting.journal, params));
}

export function getTrialBalance(params: { from?: string; to?: string } = {}) {
  return api.get<TrialBalance>(withQuery(BACKEND_ROUTES.accounting.trialBalance, params));
}

export function getProfitAndLoss(params: { from?: string; to?: string } = {}) {
  return api.get<ProfitAndLoss>(withQuery(BACKEND_ROUTES.accounting.profitAndLoss, params));
}

export function getBalanceSheet(asAt?: string) {
  return api.get<BalanceSheet>(withQuery(BACKEND_ROUTES.accounting.balanceSheet, { as_at: asAt }));
}

export function getAccountingReconciliation() {
  return api.get<AccountingReconciliation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.reconciliation),
  );
}
