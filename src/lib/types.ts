/**
 * Mirrors internal/models/models.go. Field names follow the Go `json` tags, so
 * a response can be handed straight to these types without remapping.
 */

export interface Role {
  id: number;
  name: string;
  description?: string;
  permissions?: Permission[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Permission {
  id: number;
  name: string;
}

export type AuthProvider = "LOCAL" | "GOOGLE";

export interface User {
  id: number;
  role_id: number;
  role?: Role;
  name: string;
  email: string;
  provider: AuthProvider | string;
  last_login_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type ClientType = "INDIVIDUAL" | "CORPORATE";
export type OnboardingStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
export type RiskTolerance = "Conservative" | "Moderate" | "Aggressive";

export interface ClientIndividualDetail {
  detail_id: string;
  client_id: string;
  full_legal_name: string;
  date_of_birth?: string;
  nationality?: string;
  kra_pin?: string;
  id_passport_number?: string;
  issuing_authority_and_date?: string;
  residential_address?: string;
  city?: string;
  county?: string;
  mobile_number?: string;
  email_address?: string;
  occupation?: string;
  employer_name?: string;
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

export interface ClientCorporateDetail {
  corporate_id: string;
  client_id: string;
  company_name: string;
  registration_number?: string;
  date_of_incorporation?: string;
  place_of_incorporation?: string;
  kra_pin?: string;
  registered_office_address?: string;
  primary_contact_name?: string;
  primary_contact_mobile?: string;
  primary_contact_email?: string;
  nature_of_business?: string;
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

export interface KycDocumentChecklist {
  checklist_id: string;
  client_id: string;
  document_type: string;
  document_url?: string;
  is_verified: boolean;
  verified_by?: number | null;
  verified_at?: string | null;
}

export interface ClientInvestmentObjective {
  client_id: string;
  objective_name: string;
}

export interface ClientProfile {
  client_id: string;
  user_id?: number | null;
  portal_user?: User | null;
  client_type: ClientType | string;
  onboarding_status: OnboardingStatus | string;
  risk_tolerance: RiskTolerance | string;
  account_officer_id: number;
  account_officer?: User;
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

export interface Portfolio {
  id: string;
  client_id: string;
  manager_id: number;
  name: string;
  mandate_type?: string;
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

/** POST /api/auth/login, /register and /oauth/exchange all return this. */
export interface LoginResponse {
  token: string;
  expires_at: string;
  user: User;
  permissions: string[];
}

export interface CreateClientPayload {
  client_type: ClientType;
  risk_tolerance: RiskTolerance;
  onboarding_status: OnboardingStatus;
  full_legal_name?: string;
  id_passport_number?: string;
  date_of_birth?: string;
  nationality?: string;
  company_name?: string;
  registration_number?: string;
  date_of_incorporation?: string;
  kra_pin?: string;
  objectives?: string[];
}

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
}

export interface AllocationSlice {
  asset_class: string;
  amount: number;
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
}
