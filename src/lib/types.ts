/**
 * Mirrors internal/models/models.go. Field names follow the Go `json` tags, so
 * a response can be handed straight to these types without remapping.
 */

export interface Role {
  id: number;
  name: string;
  description?: string;
  /** True for ADMIN and DEFAULT USER, whose grants cannot be edited. */
  permissions_fixed?: boolean;
  permissions?: Permission[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Permission {
  id: number;
  name: string;
}

export type AuthProvider = "LOCAL" | "MICROSOFT";

export interface User {
  id: number;
  role_id: number;
  role?: Role;
  name: string;
  email: string;
  provider: AuthProvider | string;
  last_login_at?: string | null;
  /** Set while an administrator has the account locked. */
  suspended_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * A pension scheme is an institution like a company, so it keeps its
 * disclosures on `corporate_details`: `company_name` is the scheme's
 * registered name and `registration_number` its RBA registration number.
 */
export type ClientType = "INDIVIDUAL" | "CORPORATE" | "PENSION";
/** Part D decision: ACTIVE is approved, REJECTED is declined. */
export type OnboardingStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
/**
 * NEW: onboarded through the system's form, approved only once the file
 * scores 98% on the KYC checklist. HARD_COPY: a pre-existing client captured
 * from a paper file — approved on paper before the system existed, so not
 * gated, but monitored for what the file lacks.
 */
export type OnboardingSource = "NEW" | "HARD_COPY";
export const KYC_APPROVAL_THRESHOLD = 98;
export type RiskTolerance = "Conservative" | "Moderate" | "Aggressive";
/** Section 4: under 1 year, 1–5 years, over 5 years. */
export type InvestmentHorizon = "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM";
/** The boxes under Section 4's "primary investment objectives". */
export type InvestmentObjectiveName =
  | "Capital Growth"
  | "Income Generation"
  | "Capital Preservation"
  | "Diversification"
  | "Short-term Speculation"
  | "Other";

/** Section 2 of the onboarding form. Identifiers are null until known. */
export interface ClientIndividualDetail {
  detail_id: string;
  client_id: string;
  full_legal_name: string;
  date_of_birth?: string | null;
  nationality?: string;
  kra_pin?: string | null;
  id_passport_number?: string | null;
  issuing_authority_and_date?: string;
  residential_address?: string;
  city?: string;
  county?: string;
  mailing_address?: string;
  mailing_city?: string;
  mailing_postal_code?: string;
  mobile_number?: string;
  email_address?: string;
  occupation?: string;
  employer_name?: string;
  source_of_funds?: string;
}

export interface CorporateBeneficialOwner {
  owner_id: string;
  corporate_id: string;
  full_legal_name: string;
  nationality?: string;
  kra_pin?: string;
  id_passport_number?: string;
  residential_address?: string;
  ownership_percentage?: number;
}

/** Section 3 of the onboarding form; a pension scheme's disclosures live here too. */
export interface ClientCorporateDetail {
  corporate_id: string;
  client_id: string;
  company_name: string;
  registration_number?: string | null;
  date_of_incorporation?: string | null;
  place_of_incorporation?: string;
  kra_pin?: string | null;
  registered_office_address?: string;
  registered_office_city?: string;
  registered_office_county?: string;
  business_address?: string;
  business_city?: string;
  business_postal_code?: string;
  primary_contact_name?: string;
  primary_contact_designation?: string;
  primary_contact_mobile?: string;
  primary_contact_email?: string;
  nature_of_business?: string;
  source_of_funds?: string;
  beneficial_owners?: CorporateBeneficialOwner[];
}

export interface ClientBankAccount {
  bank_account_id: string;
  client_id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  swift_bic_code?: string;
  is_primary: boolean;
}

/**
 * The Part D documents checklist. An individual supplies a KRA PIN
 * certificate and a copy of their ID or passport; a company or pension scheme
 * its KRA PIN certificate, its CR12 and the ID of each director and
 * beneficial owner. "Other" takes anything else, with a description.
 */
export type KycDocumentType =
  | "KRA PIN Certificate"
  | "National ID / Passport"
  | "CR12"
  | "Director / Beneficial Owner ID"
  | "Other";

/** One checklist item and the copy on file: an upload (`document`) or a link (`document_url`). */
export interface KycDocumentChecklist {
  checklist_id: string;
  client_id: string;
  document_type: KycDocumentType | string;
  /** Which director's ID, or what an Other document is. */
  description?: string;
  document_url?: string;
  document_id?: string | null;
  document?: OrderDocument | null;
  /** When the copy stops being current; null for one that does not expire. */
  expires_at?: string | null;
  is_verified: boolean;
  verified_by?: number | null;
  verified_at?: string | null;
}

export interface ClientInvestmentObjective {
  client_id: string;
  objective_name: InvestmentObjectiveName | string;
  /** The text behind "Other (please specify)". */
  details?: string;
}

/**
 * The onboarding record. Section 4 and Parts B–D live here; Sections 2 and 3
 * are `individual_details` or `corporate_details`. Dates are `YYYY-MM-DD`.
 */
export interface ClientProfile {
  client_id: string;
  user_id?: number | null;
  portal_user?: User | null;
  client_type: ClientType | string;
  onboarding_source?: OnboardingSource | string;
  legacy_file_reference?: string;
  original_onboarding_date?: string | null;
  // Section 4
  risk_tolerance: RiskTolerance | string;
  investment_horizon?: InvestmentHorizon | string;
  has_prior_investment_experience?: boolean;
  prior_investment_experience?: string;
  // Part B
  declaration_accepted?: boolean;
  declaration_signatory_name?: string;
  declaration_signed_on?: string | null;
  authorised_signatory_confirmed?: boolean;
  company_seal_affixed?: boolean;
  // Part C
  terms_accepted?: boolean;
  terms_signatory_name?: string;
  terms_signed_on?: string | null;
  // Part D
  account_officer_id: number;
  account_officer?: User;
  date_received?: string | null;
  remarks?: string;
  onboarding_status: OnboardingStatus | string;
  created_at?: string;
  updated_at?: string;
  individual_details?: ClientIndividualDetail | null;
  corporate_details?: ClientCorporateDetail | null;
  bank_accounts?: ClientBankAccount[];
  documents?: KycDocumentChecklist[];
  investment_goals?: ClientInvestmentObjective[];
}

export interface IPSMandate {
  id: string;
  portfolio_id: string;
  min_cash_pct: number;
  sukuk_max_pct: number;
  property_max_pct: number;
  review_date: string;
}

/** GET /api/search */
export type SearchHitType = "client" | "portfolio" | "custodian" | "order" | "transaction" | "user";

export interface SearchHit {
  type: SearchHitType | string;
  id: string;
  title: string;
  subtitle: string;
  asset_class?: string;
}

export interface SearchResponse {
  query: string;
  results: SearchHit[];
}

/** GET /api/custodians */
export interface Custodian {
  id: string;
  name: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
  active: boolean;
  /** Portfolios that name this custodian (list endpoint only). */
  portfolios?: number;
  created_at?: string;
  updated_at?: string;
}

/** A file in the document store, indexed against a business record. */
export interface OrderDocument {
  id: string;
  owner_type: "ORDER" | "PROPERTY" | "CLIENT" | string;
  owner_id: string;
  category: string;
  description?: string;
  /** Re-issue label such as "v2"; blank when not used. */
  version?: string;
  /** When the paper stops being current; null when it does not expire. */
  expires_at?: string | null;
  file_name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_by_id: number;
  uploaded_by_name: string;
  created_at: string;
}

export interface Portfolio {
  id: string;
  client_id: string;
  manager_id: number;
  name: string;
  mandate_type?: string;
  custodian_id?: string | null;
  custodian?: string;
  aum: number;
  cash_balance: number;
  created_at?: string;
  ips?: IPSMandate;
  orders?: Order[];
}

export type OrderSide = "BUY" | "SELL" | "PLACE";

export interface Order {
  id: string;
  portfolio_id: string;
  instrument_id: string;
  asset_class?: string;
  side: OrderSide | string;
  amount: number;
  price_rate?: number;
  status: string;
  maker_id: number;
  maturity_date?: string | null;
  counterparty?: string;
  rationale?: string;
  created_at?: string;
  approval?: ApprovalRequest | null;
}

export interface ApprovalRequest {
  id: string;
  reference_id: string;
  module: string;
  checker_id?: number | null;
  approver_id?: number | null;
  stage: string;
  approved_at?: string | null;
}

/* ---- Auth payloads exchanged with the Go API ---- */

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  password: string;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

/** POST /api/auth/login, /register and /oauth/exchange all return this. */
export interface LoginResponse {
  token: string;
  expires_at: string;
  user: User;
  permissions: string[];
}

/** One row of the Section 3 directors / beneficial owners table. */
export interface BeneficialOwnerPayload {
  full_legal_name: string;
  nationality?: string;
  kra_pin?: string;
  id_passport_number?: string;
  residential_address?: string;
  ownership_percentage?: number;
}

/**
 * The CLIENT ONBOARDING FORM as the API takes it — one field per blank, in
 * the form's order. POST creates; PATCH takes the same shape and a field left
 * out keeps its value on file. Dates are `YYYY-MM-DD`.
 */
export interface ClientFormPayload {
  // Section 1
  client_type?: ClientType;
  onboarding_source?: OnboardingSource;
  legacy_file_reference?: string;
  original_onboarding_date?: string;

  // Section 2: individual client details
  full_legal_name?: string;
  date_of_birth?: string;
  nationality?: string;
  id_passport_number?: string;
  issuing_authority_and_date?: string;
  residential_address?: string;
  city?: string;
  county?: string;
  mailing_address?: string;
  mailing_city?: string;
  mailing_postal_code?: string;
  mobile_number?: string;
  email_address?: string;
  occupation?: string;
  employer_name?: string;

  // Section 3: corporate client details
  company_name?: string;
  registration_number?: string;
  date_of_incorporation?: string;
  place_of_incorporation?: string;
  registered_office_address?: string;
  registered_office_city?: string;
  registered_office_county?: string;
  business_address?: string;
  business_city?: string;
  business_postal_code?: string;
  primary_contact_name?: string;
  primary_contact_designation?: string;
  primary_contact_mobile?: string;
  primary_contact_email?: string;
  nature_of_business?: string;
  beneficial_owners?: BeneficialOwnerPayload[];

  // Both sections
  kra_pin?: string;
  source_of_funds?: string;
  bank_account?: {
    bank_name: string;
    account_name?: string;
    account_number: string;
    swift_bic_code?: string;
  };

  // Section 4
  objectives?: InvestmentObjectiveName[];
  other_objective?: string;
  investment_horizon?: InvestmentHorizon;
  risk_tolerance?: RiskTolerance;
  has_prior_investment_experience?: boolean;
  prior_investment_experience?: string;

  // Part B
  declaration_accepted?: boolean;
  declaration_signatory_name?: string;
  declaration_signed_on?: string;
  authorised_signatory_confirmed?: boolean;
  company_seal_affixed?: boolean;

  // Part C
  terms_accepted?: boolean;
  terms_signatory_name?: string;
  terms_signed_on?: string;

  // Part D
  date_received?: string;
  remarks?: string;
  onboarding_status?: OnboardingStatus;
}

/** @deprecated Use ClientFormPayload — kept for callers of the old name. */
export type CreateClientPayload = ClientFormPayload;

/** Session as stored in the httpOnly cookie and exposed to the UI. */
export interface Session {
  token: string;
  user: User;
  permissions: string[];
}

/* ---- Read models returned by the service layer ---- */

/** GET /api/clients — profile plus figures aggregated from related tables. */
export interface ClientSummary extends ClientProfile {
  client_name: string;
  portfolio_count: number;
  aum: number;
  documents_total: number;
  documents_verified: number;
  /** KYC completeness, scored the way the approval gate scores it. */
  kyc_score: number;
  kyc_status: KycStatus | string;
  kyc_missing: number;
  kyc_expiring: number;
  kyc_expired: number;
  kyc_outstanding: string[];
}

/* ---- KYC completeness and monitoring ---- */

export type KycStatus = "COMPLETE" | "INCOMPLETE" | "EXPIRED";
export type KycRequirementStatus = "MET" | "MISSING" | "EXPIRING" | "EXPIRED";
export type KycAlertKind = "MISSING" | "EXPIRING" | "EXPIRED";

export interface KycRequirement {
  key: string;
  label: string;
  kind: "FIELD" | "SIGNATURE" | "DOCUMENT" | string;
  status: KycRequirementStatus | string;
  /** For a document, the file that meets it. */
  detail?: string;
  expires_at?: string | null;
  checklist_id?: string;
}

/** GET /api/clients/{id}/kyc — the file scored against the checklist. */
export interface KycAssessment {
  client_id: string;
  client_name: string;
  client_type: ClientType | string;
  onboarding_source: OnboardingSource | string;
  onboarding_status: OnboardingStatus | string;
  account_officer_id: number;
  score: number;
  threshold: number;
  meets_threshold: boolean;
  status: KycStatus | string;
  met: number;
  total: number;
  missing: number;
  expiring: number;
  expired: number;
  outstanding: string[];
  requirements: KycRequirement[];
  assessed_on: string;
}

export interface KycAlert {
  id: string;
  client_id: string;
  requirement_key: string;
  requirement_label: string;
  kind: KycAlertKind | string;
  message: string;
  account_officer_id: number;
  notified_at?: string | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ClientKyc extends KycAssessment {
  alerts: KycAlert[];
}

/** GET /api/kyc/monitor — one row per client not declined. */
export interface KycMonitorRow {
  client_id: string;
  client_name: string;
  client_type: ClientType | string;
  onboarding_source: OnboardingSource | string;
  onboarding_status: OnboardingStatus | string;
  legacy_file_reference: string;
  account_officer_name: string;
  score: number;
  status: KycStatus | string;
  met: number;
  total: number;
  missing: number;
  expiring: number;
  expired: number;
  outstanding: string[];
  open_alerts: number;
  last_alert_at?: string | null;
}

/** POST /api/kyc/alerts/run */
export interface KycSweepSummary {
  ran_at: string;
  clients_checked: number;
  alerts_raised: number;
  alerts_resolved: number;
  emails_sent: number;
}

/** GET /api/portfolios */
export interface PortfolioSummary extends Portfolio {
  client_name: string;
  manager_name: string;
}

/** GET /api/orders */
export interface OrderSummary extends Order {
  portfolio_name: string;
  maker_name: string;
  approval: ApprovalRequest | null;
  /** Files in the document store attached to this order. */
  documents: number;
}

export interface AllocationSlice {
  asset_class: string;
  amount: number;
  /**
   * Share of total AUM, to two places — not of the invested amount. Absent
   * from a service older than the dashboard cards; the page derives it then.
   */
  percent?: number;
}

/** Ledger AUM held with one custodian; `custodian_id` is blank for "Unassigned". */
export interface CustodianAUM {
  custodian_id: string;
  custodian: string;
  portfolios: number;
  aum: number;
  /** Share of total AUM, to two places. */
  percent: number;
}

export interface ProfitPoint {
  /** YYYY-MM */
  period: string;
  amount: number;
}

/**
 * Twelve months of profit earned on client assets, current month included,
 * from posted PROFIT transactions with reversals excluded. Every month is
 * present, at zero when nothing was posted.
 */
export interface ProfitTrend {
  basis: string;
  from: string;
  to: string;
  total: number;
  points: ProfitPoint[];
}

/** POST /api/reconciliation/run */
export interface ReconciliationLine {
  portfolio_id: string;
  portfolio_name: string;
  client_name: string;
  custodian: string;
  ledger_aum: number;
  order_position: number;
  cash_balance: number;
  difference: number;
  matched: boolean;
  reason: string;
}

export interface ReconciliationResult {
  run_at: string;
  matched: number;
  exceptions: number;
  lines: ReconciliationLine[];
}

/** POST /api/valuation/run */
export interface ValuationControl {
  label: string;
  passed: boolean;
  detail: string;
}

export interface ValuationResult {
  run_at: string;
  gross_assets: number;
  cash_balance: number;
  invested: number;
  net_asset_value: number;
  controls: ValuationControl[];
}

/** GET /api/dashboard/summary */
export interface DashboardSummary {
  total_aum: number;
  cash_balance: number;
  invested_amount: number;
  client_count: number;
  active_clients: number;
  pending_kyc: number;
  portfolio_count: number;
  open_orders: number;
  pending_approvals: number;
  allocation: AllocationSlice[];
  /*
   * The three below arrived with the custodian and profit cards. They are
   * optional here because the front end and the service deploy separately,
   * so for a while after a release the page can be talking to a service
   * that does not send them; it must render its empty states then rather
   * than fail on the whole dashboard.
   */
  /** Active entries in the custodian register. */
  custodian_count?: number;
  aum_by_custodian?: CustodianAUM[];
  profit_trend?: ProfitTrend;
}

/* ---- Accounting ----
   Mirrors internal/models/models.go and the read models in
   internal/services/accounting*.go. Amounts on the ledger and statements are
   in the reporting currency; a transaction keeps its own currency alongside. */

export type LedgerAccountType = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";

export interface LedgerAccount {
  code: string;
  name: string;
  type: LedgerAccountType | string;
  sub_ledger?: string;
  currency?: string;
  is_active: boolean;
  created_at?: string;
}

export type TransactionType =
  | "RECEIPT"
  | "INVESTMENT"
  | "PROFIT"
  | "FEE"
  | "WITHDRAWAL"
  | "TRANSFER"
  | "JOURNAL";

export type TransactionStatus = "PENDING" | "POSTED" | "REVERSED";

export interface Transaction {
  id: string;
  reference: string;
  txn_type: TransactionType | string;
  txn_date: string;
  portfolio_id?: string | null;
  client_id?: string | null;
  order_id?: string | null;
  counter_portfolio_id?: string | null;
  currency: string;
  amount: number;
  fx_rate: number;
  base_amount: number;
  debit_account: string;
  credit_account: string;
  narration?: string;
  document_url?: string;
  status: TransactionStatus | string;
  maker_id: number;
  checker_id?: number | null;
  posted_at?: string | null;
  reversal_of_id?: string | null;
  created_at?: string;
}

/** GET /api/accounting/transactions */
export interface TransactionSummary extends Transaction {
  client_name: string;
  portfolio_name: string;
  maker_name: string;
  checker_name: string;
}

/** GET /api/accounting/summary */
export interface AccountingSummary {
  client_funds: number;
  receipts: number;
  investments: number;
  profit_allocated: number;
  fees: number;
  withdrawals: number;
  pending_transactions: number;
  posted_transactions: number;
  reversed_transactions: number;
  currency: string;
}

/** One accounts-receivable item. Balance is amount − paid. */
export interface Invoice {
  id: string;
  number: string;
  customer: string;
  client_id?: string | null;
  /** Set on a rent invoice: the lease billed and the property it is on. */
  lease_id?: string | null;
  property_id?: string | null;
  /** The period a recurring invoice covers, e.g. "2026-09". */
  period?: string;
  kind: string;
  issue_date: string;
  due_date: string;
  income_account: string;
  currency: string;
  amount: number;
  paid: number;
  status: string;
  description: string;
  created_at: string;
}

/** One accounts-payable item. Balance is amount − paid. */
export interface Bill {
  id: string;
  number: string;
  supplier: string;
  category: string;
  /** Set when the cost belongs to an investment property. */
  property_id?: string | null;
  issue_date: string;
  due_date: string;
  expense_account: string;
  currency: string;
  amount: number;
  paid: number;
  status: string;
  description: string;
  created_at: string;
}

/** One cash-account posting, presented as money in or out. */
export interface BankMovement {
  date: string;
  entry_no: string;
  account: string;
  narrative: string;
  currency: string;
  money_in: number;
  money_out: number;
}

export interface AgeingSummary {
  open_count: number;
  outstanding: number;
  current: number;
  days_1_30: number;
  days_31_90: number;
  days_90_plus: number;
}

/** Accounting-home snapshot: receivables/payables ageing plus control counts. */
export interface BillingOverview {
  receivables: AgeingSummary;
  payables: AgeingSummary;
  journals_pending: number;
  bank_accounts: number;
  bank_movements: number;
}

export interface FundsLedgerRow {
  transaction_id: string;
  date: string;
  client_id: string;
  client_name: string;
  portfolio_id: string;
  portfolio_name: string;
  txn_type: string;
  reference: string;
  currency: string;
  receipts: number;
  investments: number;
  profit: number;
  fees: number;
  withdrawals: number;
  transfers: number;
  closing: number;
}

export interface FundsLedgerTotals {
  receipts: number;
  investments: number;
  profit: number;
  fees: number;
  withdrawals: number;
  transfers: number;
  closing: number;
}

/** GET /api/accounting/client-funds */
export interface FundsLedger {
  rows: FundsLedgerRow[];
  totals: FundsLedgerTotals;
  currency: string;
}

export interface StatementLine {
  date: string;
  transaction: string;
  reference: string;
  currency: string;
  debit: number;
  credit: number;
  balance: number;
}

/** GET /api/accounting/statement */
export interface ClientStatement {
  client_id: string;
  client_name: string;
  portfolio_id: string;
  from: string;
  to: string;
  currency: string;
  opening: number;
  receipts: number;
  investments: number;
  profit: number;
  fees: number;
  withdrawals: number;
  transfers: number;
  closing: number;
  lines: StatementLine[];
}

/** GET /api/accounting/investments */
export interface InvestmentAccountingRow {
  order_id: string;
  instrument: string;
  asset_class: string;
  portfolio_id: string;
  portfolio_name: string;
  trade_date: string;
  maturity_date: string;
  side: string;
  cost: number;
  rate: number;
  accrued_profit: number;
  profit_received: number;
  outstanding: number;
  accrual_basis: string;
  order_status: string;
  accounting_status: string;
  ledger_account: string;
}

/** GET /api/accounting/journal */
export interface GeneralLedgerRow {
  entry_no: string;
  entry_date: string;
  narrative: string;
  transaction_id: string;
  debit_account: string;
  debit_name: string;
  credit_account: string;
  credit_name: string;
  amount: number;
  currency: string;
  status: string;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
}

/** GET /api/accounting/trial-balance */
export interface TrialBalance {
  from: string;
  to: string;
  currency: string;
  rows: TrialBalanceRow[];
  total_debit: number;
  total_credit: number;
  balanced: boolean;
}

export interface StatementRow {
  code: string;
  name: string;
  amount: number;
}

/** GET /api/accounting/profit-and-loss */
export interface ProfitAndLoss {
  from: string;
  to: string;
  currency: string;
  income: StatementRow[];
  expenses: StatementRow[];
  total_income: number;
  total_expense: number;
  net_profit: number;
}

/** GET /api/accounting/balance-sheet */
export interface BalanceSheet {
  as_at: string;
  currency: string;
  assets: StatementRow[];
  liabilities: StatementRow[];
  equity: StatementRow[];
  total_assets: number;
  total_liabilities: number;
  total_equity: number;
  total_liabilities_equity: number;
  balanced: boolean;
}

export interface AccountingControl {
  control: string;
  source_a: string;
  source_b: string;
  amount_a: number;
  amount_b: number;
  difference: number;
  matched: boolean;
  owner: string;
  reason: string;
}

/** GET /api/accounting/reconciliation */
export interface AccountingReconciliation {
  run_at: string;
  currency: string;
  matched: number;
  exceptions: number;
  controls: AccountingControl[];
}

/* ---- Investment property ----
   Mirrors internal/services/property.go. Rent is billed through the
   receivables ledger and costs through payables, so the rent and expense
   rows are the accounting invoice and bill with the property's names on. */

export type RentFrequency = "MONTHLY" | "QUARTERLY" | "SEMI_ANNUAL" | "ANNUAL";
export type LeaseStatus = "UPCOMING" | "ACTIVE" | "EXPIRED";

export interface Property {
  id: string;
  name: string;
  location: string;
  acquisition_value: number;
  /** Moved by each valuation. */
  current_value: number;
  next_valuation?: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
}

/** GET /api/property/properties */
export interface PropertyRow extends Property {
  active_leases: number;
  /** Tenants under an active lease today. */
  tenants: string[];
  /** Rent received against this year's invoices on the property. */
  rent_ytd: number;
}

/** GET /api/property/summary */
export interface PropertySummary {
  properties: number;
  investment_balance: number;
  acquisition_value: number;
  tenants: number;
  active_leases: number;
  annual_rent_roll: number;
  rent_billed_ytd: number;
  rent_collected_ytd: number;
  rent_outstanding: number;
  expenses_ytd: number;
  net_rental_income_ytd: number;
}

export interface Tenant {
  id: string;
  name: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
  created_by: number;
  created_at: string;
}

/** GET /api/property/tenants */
export interface TenantRow extends Tenant {
  leases: number;
  active_leases: number;
}

/** GET /api/property/leases */
export interface LeaseRow {
  id: string;
  property_id: string;
  tenant_id: string;
  start_date: string;
  end_date: string;
  annual_rent: number;
  frequency: RentFrequency | string;
  created_by: number;
  created_at: string;
  property_name: string;
  tenant_name: string;
  /** Annual rent divided by the bills a year. */
  rent_per_period: number;
  status: LeaseStatus | string;
}

/** GET /api/property/rent-invoices */
export interface RentInvoiceRow extends Invoice {
  property_name: string;
  tenant_name: string;
  outstanding: number;
  /** Past due with a balance owing. */
  overdue: boolean;
}

/** GET /api/property/expenses */
export interface PropertyExpenseRow extends Bill {
  property_name: string;
  outstanding: number;
}

/** GET /api/property/valuations */
export interface ValuationRow {
  id: string;
  property_id: string;
  valuation_date: string;
  valuer: string;
  previous_value: number;
  current_value: number;
  next_valuation?: string | null;
  created_by: number;
  created_at: string;
  property_name: string;
  /** Change from the previous value; null on a first valuation. */
  variance_percent: number | null;
}

/** GET /api/property/documents */
export interface PropertyDocumentRow extends OrderDocument {
  property_name: string;
  status: "CURRENT" | "EXPIRED" | string;
}

/** GET /api/audit */
export interface AuditLogEntry {
  id: string;
  user_id?: number | null;
  user_name: string;
  module: string;
  action: string;
  reference: string;
  detail: string;
  source: string;
  created_at: string;
}

/* ---- Foreign exchange ----
   Published daily by the Central Bank of Kenya on business days only, which is
   why every rate carries the date it was published for. */

export interface ExchangeRate {
  currency: string;
  /** The label CBK publishes the currency under, e.g. "US DOLLAR". */
  label: string;
  /** Shillings per one unit of this currency. */
  kes_per_unit: number;
  rate_date: string;
  age_days: number;
  stale: boolean;
}

/** GET /api/fx/rates */
export interface ExchangeRateSet {
  base: string;
  source: string;
  source_url: string;
  /** The newest date any rate carries; on a Monday this is Friday's. */
  rate_date: string;
  fetched_at: string | null;
  stale: boolean;
  rates: ExchangeRate[];
}
