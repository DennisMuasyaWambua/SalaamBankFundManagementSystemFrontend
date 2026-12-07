import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  AccountingReconciliation,
  AccountingSummary,
  BalanceBreakdown,
  BalanceSheet,
  BankMovement,
  Bill,
  BillingOverview,
  CashControlAccount,
  ClientPeriodStatement,
  ClientStatement,
  CreateOpeningBalanceBatchInput,
  Drilldown,
  FirmStatement,
  FXRevaluationResult,
  FundsLedger,
  GeneralLedgerRow,
  InvestmentAccountingRow,
  Invoice,
  JournalView,
  LedgerAccount,
  OpeningBalanceBatch,
  OpeningBalanceWorkbookPreview,
  PayableBalance,
  PeriodComparison,
  ProfitAndLoss,
  StatementPeriod,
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
/**
 * Corrects a capture that has not been posted. The service refuses once a
 * checker has posted it — a posted entry is reversed, never edited — and
 * refuses anyone but the maker who captured it.
 */
export function updateTransaction(transactionID: string, payload: CreateTransactionPayload) {
  return api.patch<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.updateTransaction(transactionID)),
    payload,
  );
}

/**
 * Discards a capture raised in error. Refused once it has been posted — a
 * posted entry is reversed, never deleted — and refused to anyone but the
 * maker who raised it.
 */
export function deleteTransaction(transactionID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.updateTransaction(transactionID)),
  );
}

export function postTransaction(transactionID: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.postTransaction(transactionID)),
  );
}

/** Sends a draft journal for approval; posts it at once when maker-checker is off. */
export function submitTransaction(transactionID: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.submitTransaction(transactionID)),
  );
}

/** Turns a draft or pending journal down, with a reason. */
export function rejectTransaction(transactionID: string, reason: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.rejectTransaction(transactionID)),
    { reason },
  );
}

/**
 * Raises the reversal of a posted journal — the original is never
 * rewritten. While maker-checker is on the reversal waits for a checker,
 * and the original only shows as reversed once it posts.
 */
export function reverseTransaction(transactionID: string, reason?: string, date?: string) {
  return api.post<Transaction>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.reverseTransaction(transactionID)),
    { reason: reason ?? "", date: date ?? "" },
  );
}

/**
 * A client's historical position, captured and posted as a batch of
 * balanced lines — see OpeningBalanceBatch. Create/list/get read and write
 * nothing in the ledger; post is what actually moves it, and update
 * corrects a batch in place, draft or posted, rather than reversing it.
 */
export function listOpeningBalanceBatches(params: { client_id: string; portfolio_id?: string }) {
  return api.get<OpeningBalanceBatch[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceBatches(params)),
  );
}

export function createOpeningBalanceBatch(payload: CreateOpeningBalanceBatchInput) {
  return api.post<OpeningBalanceBatch>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceBatches()),
    payload,
  );
}

/** Corrects a batch in place, draft or posted — re-resolving and re-posting
 *  its lines where it has already posted. There is no reversal path for an
 *  opening balance batch; this is how one is corrected. */
export function updateOpeningBalanceBatch(batchID: string, payload: CreateOpeningBalanceBatchInput) {
  return api.put<OpeningBalanceBatch>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceBatch(batchID)),
    payload,
  );
}

export function getOpeningBalanceBatch(batchID: string) {
  return api.get<OpeningBalanceBatch>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceBatch(batchID)),
  );
}

/** Only a batch still being prepared — a posted one is corrected by editing
 *  it instead. */
export function deleteOpeningBalanceBatch(batchID: string) {
  return api.delete<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceBatch(batchID)),
  );
}

export function postOpeningBalanceBatch(batchID: string) {
  return api.post<OpeningBalanceBatch>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.postOpeningBalanceBatch(batchID)),
  );
}

/**
 * Reads an "Account / DR / CR" workbook like the one a back-office hands
 * over for a client being onboarded off paper, into a batch preview —
 * nothing is saved. `sheet` re-parses a different tab than the one picked
 * by default (the workbook's first), using `available_sheets` from a prior
 * parse.
 */
export function parseOpeningBalanceWorkbook(file: File, sheet?: string) {
  const form = new FormData();
  form.append("file", file, file.name);
  if (sheet) form.append("sheet", sheet);
  return api.upload<OpeningBalanceWorkbookPreview>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.parseOpeningBalanceWorkbook),
    form,
  );
}

export interface TransactionCorrectionBreakdownLine {
  account: string;
  /** Which side this line's own account sits on; the fixed (non-custody)
   *  account takes the opposite side for that one line. Omit to default
   *  to whichever side the custody account itself originally held. */
  side?: "debit" | "credit";
  amount: number;
}

export interface TransactionCorrectionPayload {
  /** Omit to keep the posted amount unchanged. */
  amount?: number;
  /** Omit to keep the posted date unchanged. */
  txn_date?: string;
  /** Omit to keep the posted narration unchanged. */
  narration?: string;
  /** Redirects whichever side of the posting is a custody cash account onto
   *  a different account in the chart; omit to keep the original's own
   *  accounts. Ignored once breakdown is given. */
  cash_account?: string;
  /** Splits the corrected amount across several accounts instead of moving
   *  it onto just one — must add up to the corrected amount exactly. */
  breakdown?: TransactionCorrectionBreakdownLine[];
  reason?: string;
}

export interface TransactionCorrectionResult {
  reversal: Transaction;
  replacement?: Transaction;
  replacements?: Transaction[];
}

/**
 * Fixes a posted figure without rewriting it: reverses the original with a
 * linked contra entry, then captures its replacement at the corrected
 * amount, date, or narration — left pending for a checker other than
 * whoever requested this to post. The one-call version of reverse-then-
 * recapture.
 */
export function correctTransaction(transactionID: string, payload: TransactionCorrectionPayload) {
  return api.post<TransactionCorrectionResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.correctTransaction(transactionID)),
    payload,
  );
}

/**
 * Redates one profit receipt — the same reverse-then-replace correction as
 * correctTransaction, but carrying none of its RBAC gate: any signed-in
 * user may call this, not only whoever holds Finance's own posting
 * permission. Only the date moves; the amount and accounts are untouched.
 */
export function correctProfitReceivedDate(transactionID: string, txnDate: string, reason = "") {
  return api.post<TransactionCorrectionResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.correctProfitReceivedDate(transactionID)),
    { txn_date: txnDate, reason },
  );
}

export function getJournal(journalID: string) {
  return api.get<JournalView>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.journalById(journalID)));
}

export interface JournalLinePayload {
  account: string;
  debit: number;
  credit: number;
  client_id?: string;
  narrative?: string;
}

export interface JournalPayload {
  date: string;
  currency: string;
  fx_rate?: number;
  reference?: string;
  narration: string;
  draft: boolean;
  lines: JournalLinePayload[];
}

/** Creates a manual journal, saved as a draft or submitted for approval. */
export function createJournal(payload: JournalPayload) {
  return api.post<JournalView>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.journals), payload);
}

/** Edits a draft or pending journal; refused once it has been posted. */
export function updateJournal(journalID: string, payload: JournalPayload) {
  return api.put<JournalView>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.journalById(journalID)),
    payload,
  );
}

export function listLedgerAccounts() {
  return api.get<LedgerAccount[]>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.accounts));
}

export interface LedgerAccountPayload {
  code?: string;
  name: string;
  type: string;
  /** Defaults to ACCOUNT server-side when omitted. */
  level?: string;
  /** Required for a GROUP or ACCOUNT — the heading it sits under. */
  parent_code?: string;
  /** Defaults from type (DR for Asset/Expense, CR otherwise) when omitted. */
  normal_balance?: string;
  /** Defaults from type (IS for Income/Expense, BS otherwise) when omitted. */
  statement?: string;
  sub_ledger?: string;
  currency?: string;
  notes?: string;
}

export function createLedgerAccount(payload: LedgerAccountPayload) {
  return api.post<LedgerAccount>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.accounts), payload);
}

/** Renames or reclassifies an account in place. The code — what everything
 * else addresses it by — cannot change. */
export function updateLedgerAccount(code: string, payload: LedgerAccountPayload) {
  return api.patch<LedgerAccount>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.account(code)),
    payload,
  );
}

/** Refused by the backend once anything — a posted entry, a captured transaction,
 * the posting engine itself — has ever addressed the account by its code. */
export function deleteLedgerAccount(code: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.account(code)));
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

/**
 * The universe's Cash Control segment, from the position as at `as_at` — the
 * close of business that day — through every debit and credit since, each
 * named by the asset class behind it and the account on the other side of
 * it. See CashControlAccount for why it reads in base currency where the
 * per-account statements read in their own.
 *
 * Read from the universe's own route rather than the accounting hub's, since
 * that is where the segment lives: the investment desk reads it under the
 * same permission as every other segment of the universe, without needing
 * accounting:read as well.
 */
export function getCashControlAccount(
  params: { as_at?: string; to?: string; portfolio_id?: string; client_id?: string } = {},
) {
  return api.get<CashControlAccount>(
    APP_ROUTES.proxy(BACKEND_ROUTES.assetClasses.cashControl(params)),
  );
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

/** POST /api/accounting/fx-revaluation — re-marks every foreign-currency
 *  custody cash account to as_of's own rate and posts the delta. Safe to
 *  run more than once: a second run the same day finds nothing left to
 *  post. */
export function runFXRevaluation(asOf: string) {
  return api.post<FXRevaluationResult>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.fxRevaluation), {
    as_of: asOf,
  });
}

export function getAccountingReconciliation() {
  return api.get<AccountingReconciliation>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.reconciliation),
  );
}

/**
 * The client statement as a run of periods with a running balance. An empty
 * client id reads the whole book, every profit line naming its own client.
 */
export function getClientPeriodStatement(params: {
  client_id?: string;
  portfolio_id?: string;
  from?: string;
  to?: string;
  period?: StatementPeriod;
}) {
  return api.get<ClientPeriodStatement>(
    withQuery(BACKEND_ROUTES.accounting.statementPeriods, params),
  );
}

/**
 * How a client-funds balance as of one date was arrived at: the same
 * control formula the period statement's Opening and Closing settle on,
 * with the profit line opened out to the placements that earned it.
 */
export function getBalanceBreakdown(params: {
  client_id?: string;
  portfolio_id?: string;
  as_of: string;
}) {
  return api.get<BalanceBreakdown>(
    withQuery(BACKEND_ROUTES.accounting.balanceBreakdown, params),
  );
}

export function getFirmStatement(params: {
  from?: string;
  to?: string;
  period?: StatementPeriod;
} = {}) {
  return api.get<FirmStatement>(withQuery(BACKEND_ROUTES.accounting.firmStatement, params));
}

export function getPeriodComparison(params: {
  from?: string;
  to?: string;
  period?: StatementPeriod;
} = {}) {
  return api.get<PeriodComparison>(withQuery(BACKEND_ROUTES.accounting.comparison, params));
}

/** The postings behind one figure. Every filter is optional and they compound.
 *  accounts is for a figure summed across more than one account at once —
 *  "Cash by custodian"'s own total for one bank, say — and is ignored once
 *  account is also given. */
export function getDrilldown(params: {
  account?: string;
  accounts?: string[];
  side?: string;
  transaction_id?: string;
  client_id?: string;
  portfolio_id?: string;
  order_id?: string;
  type?: string;
  from?: string;
  to?: string;
}) {
  const { accounts, ...rest } = params;
  return api.get<Drilldown>(
    withQuery(BACKEND_ROUTES.accounting.drilldown, {
      ...rest,
      accounts: accounts && accounts.length > 0 ? accounts.join(",") : undefined,
    }),
  );
}

/* ---- Receivables, payables and banking ---- */

export function getBillingOverview() {
  return api.get<BillingOverview>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.overview));
}

export function getBankMovements(params: { from?: string; to?: string } = {}) {
  return api.get<BankMovement[]>(withQuery(BACKEND_ROUTES.accounting.banking, params));
}

export function getOutstandingPayables() {
  return api.get<PayableBalance[]>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.profitSharePayables));
}

export interface SettlePayablesPayload {
  custody_fee: number;
  final_wht: number;
  sibk_share: number;
  cash_account?: string;
  date?: string;
  narration?: string;
}

export function settleProfitSharePayables(payload: SettlePayablesPayload) {
  return api.post<Transaction[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.settleProfitSharePayables),
    payload,
  );
}

export function listInvoices() {
  return api.get<Invoice[]>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.invoices));
}

export interface CreateInvoicePayload {
  number?: string;
  customer: string;
  client_id?: string;
  kind?: string;
  issue_date?: string;
  due_date?: string;
  income_account?: string;
  currency?: string;
  amount: number;
  description?: string;
}

export function createInvoice(payload: CreateInvoicePayload) {
  return api.post<Invoice>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.invoices), payload);
}

export interface PaymentPayload {
  amount: number;
  payment_date?: string;
  bank_account?: string;
  reference?: string;
}

export function receiveInvoicePayment(invoiceID: string, payload: PaymentPayload) {
  return api.post<Invoice>(
    APP_ROUTES.proxy(BACKEND_ROUTES.accounting.invoicePayment(invoiceID)),
    payload,
  );
}

export function listBills() {
  return api.get<Bill[]>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.bills));
}

export interface CreateBillPayload {
  number?: string;
  supplier: string;
  category?: string;
  issue_date?: string;
  due_date?: string;
  expense_account?: string;
  currency?: string;
  amount: number;
  description?: string;
}

export function createBill(payload: CreateBillPayload) {
  return api.post<Bill>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.bills), payload);
}

export function payBill(billID: string, payload: PaymentPayload) {
  return api.post<Bill>(APP_ROUTES.proxy(BACKEND_ROUTES.accounting.billPayment(billID)), payload);
}
