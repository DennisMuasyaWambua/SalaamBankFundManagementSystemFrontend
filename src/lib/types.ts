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
 * The stages of "1.1 Client Onboarding Process", in the order a file moves
 * through them. Three desks, in a line: the onboarding clerk captures the
 * file and submits it, the risk officer decides on what the AML grid scored
 * it, and legal approves — and that approval is what puts the client on the
 * books. A file is handed between desks rather than decided by whoever
 * happens to be editing it.
 *
 * SCREENING, RISK_ASSESSMENT and ACTIVATION are stages of the older
 * five-step process, kept in the union only so a file captured under it
 * still renders. The backend moves such files onto this chain at boot.
 */
export type OnboardingStage =
  | "CAPTURE"
  | "RISK_REVIEW"
  | "LEGAL_APPROVAL"
  | "ACTIVE"
  | "ON_HOLD"
  | "REJECTED"
  | "SCREENING"
  | "RISK_ASSESSMENT"
  | "ACTIVATION";
/** What legal records against a file in front of it. */
export type OnboardingDecision = "APPROVE" | "REMEDIATE" | "REJECT";
/** The risk officer's verdict on the score in front of them. */
export type RiskDecision = "APPROVE" | "REJECT";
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
  /** A KYC classification distinct from nationality: a Kenyan citizen can be
   *  non-resident, and a foreign national can be resident. */
  residency_status?: ResidencyStatus | "";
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

export type ResidencyStatus = "RESIDENT" | "FOREIGN_NATIONAL";
/**
 * Whether the client is domestic or foreign, asked of every client type. It
 * decides which identity documents their file is held to: a KRA PIN is a
 * Kenyan tax registration and a CR12 comes from the Kenyan companies
 * registry, so a foreign client is asked for a passport and their own
 * registrar's certificate instead.
 *
 * For an individual this follows from the residency recorded in Section 2;
 * a company is local where it is incorporated in Kenya.
 */
export type ClientOrigin = "LOCAL" | "FOREIGN";

export interface CorporateBeneficialOwner {
  owner_id: string;
  corporate_id: string;
  full_legal_name: string;
  nationality?: string;
  kra_pin?: string;
  id_passport_number?: string;
  residential_address?: string;
  ownership_percentage?: number;
  /** Feeds Political Exposure: any one owner being a PEP is enough. */
  is_pep?: boolean;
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
  /** A foreign company's own registrar's certificate, in place of a CR12. */
  | "Certificate of Incorporation"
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
  /** Short, sequential, human-readable identifier — "CL-000001" — for staff
   *  to reference a client by, since client_id is a UUID. */
  client_number?: string;
  user_id?: number | null;
  portal_user?: User | null;
  client_type: ClientType | string;
  /** Section 1: domestic or foreign, and what the KYC checklist turns on. */
  client_origin?: ClientOrigin | string;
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
  /** Where the file sits in the onboarding process, and whose move it is.
   *  onboarding_status stays the outcome; this is the journey. */
  onboarding_stage?: OnboardingStage | string;
  /** Why the file was held or sent back, as the officer who did it put it. */
  onboarding_stage_note?: string;
  // Activation: the agreement and mandate finance executes once legal has
  // approved, separate from the Part B declaration and Part C terms.
  agreement_reference?: string;
  agreement_signatory?: string;
  agreement_executed_on?: string | null;
  mandate_reference?: string;
  mandate_recorded_on?: string | null;
  agreement_recorded_by?: number | null;
  agreement_recorded_at?: string | null;
  created_at?: string;
  updated_at?: string;
  individual_details?: ClientIndividualDetail | null;
  corporate_details?: ClientCorporateDetail | null;
  bank_accounts?: ClientBankAccount[];
  documents?: KycDocumentChecklist[];
  investment_goals?: ClientInvestmentObjective[];
  aml_profile?: ClientAmlProfile | null;
  /** Answers to the questions the senior risk desk added to the form. */
  aml_answers?: ClientAmlAnswer[] | null;
}

/** The AML/CFT/CPF risk inputs captured alongside the rest of the form. */
export interface ClientAmlProfile {
  client_id: string;
  is_pep: boolean;
  source_of_funds_category: SourceOfFundsCategory | "";
  expected_product: ExpectedProduct | "";
  transaction_countries: string;
  expected_activity_amount: number;
  transaction_pattern: TransactionPattern | "";
  updated_at: string;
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

  /** What was placed, and in what currency, when the portfolio was opened. */
  placement_amount?: number;
  currency?: string;
  fx_rate_at_creation?: number;
  status?: PortfolioStatus | string;
  /** A historical portfolio, captured as it stands and outside the KYC gate. */
  is_legacy?: boolean;
  legacy_reference?: string;
  inception_date?: string | null;
  fund_id?: string | null;
  units?: number;
  ips_document_id?: string | null;
  /**
   * The gate verdict as it stood at creation. Frozen on purpose: a later
   * change to the register or the client file never rewrites what was decided.
   */
  kyc_score_at_creation?: number;
  kyc_exception_id?: string | null;
  screening_record_id?: string | null;
  financial_risk_id?: string | null;
  compliance_risk_at_creation?: RiskRating | string;
  financial_risk_at_creation?: RiskRating | string;
  overall_risk_at_creation?: RiskRating | string;
  risk_appetite_version_id?: string;
  /** The version number of the allocation in force; 0 where none is set. */
  current_allocation_version?: number;
  activated_by?: number | null;
  activated_at?: string | null;
  created_by?: number;
  assignments?: PortfolioAssignment[];
  /**
   * True once the currency can no longer move through a plain edit — an
   * allocation has been saved, or the opening cash receipt has already
   * posted in it. Set only by `GET /api/portfolios/{id}` (what the edit
   * dialog reads from); absent on the list/table view.
   */
  currency_locked?: boolean;
  /**
   * True once the placement amount can no longer move at all, even by a
   * correcting entry — an allocation has been saved against it. Unlike
   * `currency_locked`, this is NOT set just because the opening cash
   * receipt has posted: editing the amount then posts a correcting ledger
   * entry for the difference instead of being refused.
   */
  placement_amount_locked?: boolean;
  /**
   * This mandate's own client-share split for a fixed-deposit placement's
   * profit, standing over the asset class's approved default — see
   * scheduleFor on the Go side. Null leaves the asset class's own default
   * in force.
   */
  management_fee_client_share_pct?: number | null;
  /**
   * Whether the daily automatic profit monitor touches this portfolio's own
   * placements at all — accrual and reception both. On by default; the
   * usual reason to turn it off is right after a cutover, so every
   * placement it brought in can be stepped through by hand instead.
   */
  auto_profit_enabled?: boolean;
}

export type PortfolioStatus =
  | "DRAFT"
  | "PENDING_ACTIVATION"
  | "ACTIVE"
  | "SUSPENDED"
  | "CLOSED";

/** Keyed by portfolio and user together; it carries no id of its own. */
export interface PortfolioAssignment {
  portfolio_id: string;
  user_id: number;
  user?: User;
  role: string;
  assigned_by?: number;
  assigned_at?: string;
}

export type OrderSide = "BUY" | "SELL" | "PLACE";

export interface Order {
  id: string;
  /**
   * The human-readable identity of this order — "ODR000001" — assigned
   * once, in the order orders were actually raised. What a person reads off
   * the blotter; `id` is what every URL and API call addresses it by.
   */
  order_number?: string;
  portfolio_id: string;
  instrument_id: string;
  asset_class?: string;
  side: OrderSide | string;
  amount: number;
  /** What `amount` is denominated in. */
  currency?: string;
  price_rate?: number;
  /** The date the money is placed, which need not be the date of capture. */
  placement_date?: string | null;
  status: string;
  maker_id: number;
  maturity_date?: string | null;
  counterparty?: string;
  /** An explicit ledger account the principal posts to, overriding the asset
   *  class's own automatic resolution. Unset on every order that leaves it
   *  to resolve itself, which is still most of them. */
  account_code?: string | null;
  rationale?: string;
  created_at?: string;
  approval?: ApprovalRequest | null;
  /** Set on a rollover's successor order — the placement it replaced. */
  rollover_of_id?: string | null;
  /**
   * The order's asset-class-specific terms — a sukuk's issuer, a placement's
   * bank, a facility's repayment frequency — keyed as that class's capture
   * spec names them. Everything else on an order is shared by every class.
   */
  details?: Record<string, string> | null;
  /**
   * Fixed deposit only: how much of its profit has already been pushed
   * into the portfolio's cash balance and the ledger, in the order's own
   * currency, cumulatively over its term. A push credits the schedule's
   * earned-to-date figure less this, never the whole figure again.
   */
  profit_received_to_date?: number;
  /**
   * How far the same profit has been accrued — raised as income, with the
   * tax and fees carved off it — as against received into cash. Accrual runs
   * at or ahead of receipt; the gap is "accrued, awaiting receipt".
   */
  profit_accrued_to_date?: number;
  /** Set on a position brought onto the books by a client cutover: profit up
   *  to and including this date is already in the opening journal. */
  cutover_date?: string | null;
  /**
   * True once anything has posted against this order in the ledger — the
   * point past which its amount, currency, rate, placement date and
   * portfolio can no longer move through a plain edit. Set only by
   * `GET /api/orders/{id}`, the one place it is worth computing; absent
   * everywhere else, including the blotter list.
   */
  terms_locked?: boolean;
}

/** POST /api/orders/{orderID}/push-profit */
export interface FixedDepositPushResult extends Order {
  /**
   * What this particular push actually moved, in the order's own currency
   * — 0 when nothing had newly accrued since the last push, which is not
   * an error.
   */
  pushed: number;
}

/** One posted profit receipt against an order — the slim, order-scoped
 *  view a date-only correction is picked from. */
export interface ProfitReceivedTransaction {
  id: string;
  txn_date: string;
  amount: number;
  currency: string;
  narration: string;
}

/** One asset-class-specific term on the capture form. */
export interface OrderCaptureField {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options?: string[];
  hint?: string;
  required: boolean;
}

/**
 * How one asset class is captured: which sides apply, what the shared terms
 * are called in this class, and the class's own fields. Served by the
 * service so the form has one source of truth to render from.
 */
export interface OrderCaptureSpec {
  asset_class: string;
  sides: string[];
  side_label: string;
  instrument_label: string;
  amount_label: string;
  rate_label: string;
  placement_label: string;
  maturity_label: string;
  fields: OrderCaptureField[];
  /** Classes that do not ask for a rationale. An opt-out, so a class that
   *  says nothing about it is still asked for one. */
  hide_rationale?: boolean;
  /** Whether the investment universe carries a class of this name. */
  in_universe: boolean;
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
  /** Feeds the Political Exposure factor: any one owner being a PEP is enough. */
  is_pep?: boolean;
}

/** One of SourceOfFundsCategories — a classification, not a risk judgement. */
export type SourceOfFundsCategory =
  | "SALARY"
  | "BUSINESS_INCOME"
  | "INVESTMENT_INCOME"
  | "INHERITANCE_GIFT"
  | "SHAREHOLDERS_FUNDS"
  | "LOAN_BORROWING"
  | "SALE_OF_ASSETS"
  | "PENSION_RETIREMENT"
  | "OTHER";

export const SOURCE_OF_FUNDS_CATEGORIES: SourceOfFundsCategory[] = [
  "SALARY",
  "BUSINESS_INCOME",
  "INVESTMENT_INCOME",
  "INHERITANCE_GIFT",
  "SHAREHOLDERS_FUNDS",
  "LOAN_BORROWING",
  "SALE_OF_ASSETS",
  "PENSION_RETIREMENT",
  "OTHER",
];

/** One of ExpectedProducts — the same instrument codes used across the book. */
export type ExpectedProduct = "FD" | "SK" | "UT" | "EQ" | "PR" | "OTHER";

export const EXPECTED_PRODUCTS: Array<{ value: ExpectedProduct; label: string }> = [
  { value: "FD", label: "Fixed Deposit" },
  { value: "SK", label: "Sukuk" },
  { value: "UT", label: "Unit Trust" },
  { value: "EQ", label: "Equity" },
  { value: "PR", label: "Property" },
  { value: "OTHER", label: "Other / multiple" },
];

export type TransactionPattern = "REGULAR" | "LUMP_SUM" | "IRREGULAR" | "OTHER";

export const TRANSACTION_PATTERNS: TransactionPattern[] = [
  "REGULAR",
  "LUMP_SUM",
  "IRREGULAR",
  "OTHER",
];

/**
 * The CLIENT ONBOARDING FORM as the API takes it — one field per blank, in
 * the form's order. POST creates; PATCH takes the same shape and a field left
 * out keeps its value on file. Dates are `YYYY-MM-DD`.
 */
export interface ClientFormPayload {
  /**
   * Answers to the questions the senior risk officer added, by factor code.
   * Only the keys sent are written; a key with a blank value clears that
   * answer, which then scores at the factor's default rating again.
   */
  aml_answers?: AmlAnswers;
  /**
   * Fields to empty, named by their JSON key. A blank value means "keep what
   * is on file", so an edit that carries only what changed needs this to say
   * the opposite: that what is on file is wrong and should go. Only free text
   * and dates can be cleared; the API refuses anything else by name.
   */
  clear?: string[];
  // Section 1
  client_type?: ClientType;
  /** Left blank on an individual, it follows from residency_status below. */
  client_origin?: ClientOrigin;
  onboarding_source?: OnboardingSource;
  legacy_file_reference?: string;
  original_onboarding_date?: string;

  // Section 2: individual client details
  full_legal_name?: string;
  date_of_birth?: string;
  nationality?: string;
  residency_status?: ResidencyStatus | "";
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

  // AML/CFT/CPF risk inputs. Fixed classification buckets, not risk
  // judgements — saving the form recomputes the customer's AML/CFT/CPF
  // assessment from whichever of these are filled in. is_pep here is the
  // client's (or, for a corporate, the primary contact's) own flag; each
  // beneficial owner carries their own on BeneficialOwnerPayload.
  is_pep?: boolean;
  source_of_funds_category?: SourceOfFundsCategory | "";
  expected_product?: ExpectedProduct | "";
  transaction_countries?: string;
  expected_activity_amount?: number;
  transaction_pattern?: TransactionPattern | "";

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

/**
 * A fixed-deposit placement on a portfolio, with the current month's gross
 * profit worked out against it: principal × annual rate × days actually held
 * this month / the currency's day-count basis (Act/360 for USD, Act/365 for
 * KES and everything else). Null when the order carries no placement date to
 * run the calculation from — one raised before that field was required.
 */
export interface FixedDepositOrder extends Order {
  monthly_gross_profit: number | null;
}

/** GET /api/portfolios */
export interface PortfolioSummary extends Portfolio {
  client_name: string;
  manager_name: string;
  fixed_deposit_orders?: FixedDepositOrder[];
}

/**
 * PATCH /api/portfolios/{id} — a blank field means "keep what is on file", the
 * same convention the client edit uses. Currency and placement_amount are
 * refused once an allocation is saved or an order raised; clear names a field
 * to empty rather than leave alone, for the ones that may be.
 */
export interface PortfolioUpdatePayload {
  name?: string;
  mandate_type?: string;
  custodian_id?: string;
  custodian?: string;
  legacy_reference?: string;
  inception_date?: string;
  fund_id?: string;
  currency?: string;
  placement_amount?: number;
  /**
   * The as-of date a placement_amount change posts its opening balance (or
   * correction) under — blank means today. Only read alongside
   * placement_amount; does nothing on its own.
   */
  opening_balance_date?: string;
  management_fee_client_share_pct?: number;
  clear?: string[];
}

/** GET /api/orders */
export interface OrderSummary extends Order {
  portfolio_name: string;
  maker_name: string;
  approval: ApprovalRequest | null;
  /** Files in the document store attached to this order. */
  documents: number;
  /** The order's own amount converted to KES at today's published rate. */
  amount_kes: number;
}

/**
 * One row of GET /api/orders/asset-class-summary — one placement, open
 * (under `placements`) or matured into a rollover (under
 * `rolled_over_placements`; see AssetClassSummary).
 */
export interface AssetClassPlacement {
  order_id: string;
  order_number: string;
  status: string;
  instrument_id: string;
  counterparty: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian_id: string;
  custodian: string;
  currency: string;
  amount: number;
  /** `amount` converted to KES at today's published rate. */
  amount_kes: number;
  price_rate: number;
  placement_date: string | null;
  maturity_date: string | null;
  /** Set where this placement is itself what an earlier one rolled into. */
  rollover_of_order_number?: string;
  /**
   * Set where this placement has since matured into a later one — only
   * ever present on a row under `rolled_over_placements`.
   */
  rolled_into_order_number?: string;
}

/** One custodian's share of the book's uninvested cash — how the cash class
 *  is drilled into, in place of placements. */
export interface CustodianCashBalance {
  custodian_id: string;
  custodian: string;
  amount_kes: number;
  /** Every custody account summed into amount_kes — pass to getDrilldown as
   *  `accounts` to see every posting behind this bank's own total. */
  account_codes: string[];
}

/** GET /api/orders/asset-class-summary?class= — the investment universe,
 *  drilled into one asset class. The cash class carries no placements — see
 *  `custodian_balances` — since cash is never "placed" via an order. */
export interface AssetClassSummary {
  asset_class: string;
  total_kes: number;
  placements: AssetClassPlacement[];
  /**
   * Every placement in this class that has since been rolled over into
   * another one. Excluded from `placements` and from `total_kes` — it is
   * no longer open money, only the record of what it became — kept so a
   * placement's rollover history can still be traced once it has matured.
   */
  rolled_over_placements?: AssetClassPlacement[];
  custodian_balances?: CustodianCashBalance[];
  /**
   * Private credit only. A facility is not described by its ticket — what a
   * desk needs is what it will earn and when — so the class carries a line
   * per facility worked out from its own repayment schedule, and the
   * section shows that in place of the generic placement rows.
   */
  private_credit?: PrivateCreditBook;
  /**
   * Property only. A building is acquired into its own register and
   * revalued there rather than placed via an order, so the class carries
   * the register's own KPI summary in place of the generic placement rows.
   * The frontend never reaches this branch in practice — see
   * AssetClassDetailPage, which opens Property straight into the module's
   * own page instead — but the field is real on the wire for any other
   * caller of GET /api/orders/asset-class-summary.
   */
  property?: PropertySummary;
  /**
   * Cash only, alongside custodian_balances: a full statement per custody
   * cash account, read off the general ledger — opening balance, every
   * posting, a running balance after each, the way the custodian's own
   * statement reads. See CashAccountStatement.
   */
  cash_statements?: CashAccountStatement[];
}

/**
 * One posting against a custody cash account, read exactly the way our own
 * books post it rather than flipped for a reader: Debit is money in (a
 * liquidation, profit received), Credit is money out (a deposit, a
 * placement, a fee).
 */
export interface CashStatementLine {
  date: string;
  entry_no: string;
  /**
   * The transaction this leg is one side of — pass it to getDrilldown as
   * transaction_id to follow the line through to where it came from: both
   * legs together with whichever order, portfolio and client caused them.
   */
  transaction_id: string;
  category: string;
  details: string;
  /** Money in. */
  debit: number;
  /** Money out. */
  credit: number;
  balance: number;
}

/** One movement on the cash control account — which custody account it hit,
 *  the asset class that caused it, and the consolidated running balance. */
export interface CashControlLine {
  date: string;
  entry_no: string;
  /** Pass to getDrilldown as `transaction_id` to follow it to its origin. */
  transaction_id: string;
  account_code: string;
  account_name: string;
  /** The account on the other side of the posting — where a credit went to,
   *  or where a debit came from. Cash is only ever one half of an entry, so
   *  this is what makes the line a movement rather than a figure: the same
   *  credit against Wakala Fixed Deposits is a placement and against Client
   *  Trust Funds a client taking their money back. Absent where the
   *  transaction behind the posting has since been removed. */
  contra_account_code?: string;
  contra_account_name?: string;
  /** The order the movement was raised against, as the blotter names it.
   *  With `asset_class` this is what makes the credit column a list of the
   *  orders placed into each class. Absent on a movement no order raised —
   *  a client's own placement arriving, a custody fee, a transfer — which
   *  is exactly the set of credits that bought nothing. */
  order_id?: string;
  order_number?: string;
  /** The order's asset class, or — raised against no order — what the
   *  movement itself is (client funds, a fee, a transfer). */
  asset_class: string;
  /** What the movement is, in a custodian statement's own words: Buy Fixed
   *  Deposit, Sell Sukuk, Contribution, Withdrawal, Custody Fee. */
  movement: string;
  category: string;
  details: string;
  /** Money in. */
  debit: number;
  /** Money out. */
  credit: number;
  balance: number;
}

/** One asset class's whole effect on cash over the control account's period. */
export interface CashControlAssetClassTotal {
  asset_class: string;
  in: number;
  out: number;
  net: number;
  postings: number;
  /** The distinct orders this class's credits actually bought, counted once
   *  however many postings a settlement took. Nought for a class whose
   *  movements bought nothing, such as a fee or a transfer. */
  orders_placed: number;
}

/**
 * The Cash segment's control account: every custody cash account
 * consolidated from a stated opening position, each movement since labelled
 * with the asset class behind it.
 *
 * Always in the book's base currency — a running balance spanning a KES
 * account and a USD one cannot be read in either — with each line taken at
 * the rate it was actually posted at, never revalued at today's. That is
 * what separates it from the per-account statements below it, which read in
 * each account's own currency.
 */
export interface CashControlAccount {
  /** The date the opening balance is struck at — close of business. */
  as_at: string;
  /** The first day covered: the day after `as_at`. */
  from?: string;
  to?: string;
  currency: string;
  /** Exactly which accounts this controls, so the tie is checkable. */
  account_codes: string[];
  /** Set when the figures were narrowed to one portfolio or one client. */
  portfolio_id?: string;
  client_id?: string;
  opening_balance: number;
  /** The postings the opening balance is made of — what the period started
   *  from, so the largest figure on the statement is the one a reader can
   *  follow rather than the one they have to take on trust. */
  opening_lines: CashControlLine[];
  lines: CashControlLine[];
  by_asset_class: CashControlAssetClassTotal[];
  total_debit: number;
  total_credit: number;
  closing_balance: number;
}

/**
 * One custody cash account's statement over a period — opening balance,
 * every posting in date order with a running balance after each, and the
 * period's totals. Built from the general ledger (JournalEntry against the
 * account), not from the simpler AUM-less-invested figure the custodian
 * balance cards above use; the two can disagree, which is what Custody &
 * Reconciliation exists to catch.
 */
export interface CashAccountStatement {
  account_code: string;
  account_name: string;
  currency: string;
  from?: string;
  to?: string;
  /** Set when the figures were narrowed to one portfolio or one client. */
  portfolio_id?: string;
  client_id?: string;
  opening_balance: number;
  lines: CashStatementLine[];
  total_debit: number;
  total_credit: number;
  closing_balance: number;
}

/**
 * One facility as the universe's private-credit section lists it: the terms
 * it was written on, what its schedule comes to over the whole term, and how
 * far through that term it has got.
 */
export interface PrivateCreditFacility {
  order_id: string;
  order_number: string;
  instrument_id: string;
  counterparty: string;
  structure: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian_id: string;
  custodian: string;
  currency: string;
  status: string;
  principal: number;
  /** Settled at the outset, so never financed and never scheduled. */
  advance: number;
  /** The principal less the advance: what the schedule amortises. */
  financed_principal: number;
  profit_rate: number;
  /** What the whole term earns, and what the facility therefore costs. */
  total_profit: number;
  cost_price: number;
  /** What one repayment comes to, principal and profit together. */
  payment_per_repayment: number;
  /** "flat" or "reducing_balance" — see PrivateFinancingTerms. */
  profit_basis: string;
  repayment_frequency: string;
  periods_per_year: number;
  years: number;
  repayments: number;
  custody_fee_pct: number;
  /** The split in force today; the schedule carries it period by period. */
  client_share_pct: number;
  firm_share_pct: number;
  disbursed_on: string;
  final_due: string;
  /** The next repayment not yet collected, whether or not it has fallen due. */
  next_due: string;
  repayments_collected: number;
  /** How many have fallen due unpaid — the facility's arrears. */
  repayments_due_unpaid: number;
  principal_repaid_to_date: number;
  profit_received_to_date: number;
  outstanding: number;
  total_custody_fee: number;
  total_client_share: number;
  total_firm_share: number;
  principal_kes: number;
  outstanding_kes: number;
  /**
   * Set where the facility's terms will not expand into a schedule, so it is
   * still listed with the reason against it rather than dropped.
   */
  unscheduled?: string;
}

/**
 * The private-credit section of the universe: every facility, and what the
 * book as a whole comes to. The KES totals are the ones that add up across
 * currencies; the rest are sums of each facility's own currency.
 */
export interface PrivateCreditBook {
  facilities: PrivateCreditFacility[];
  total_principal: number;
  total_profit: number;
  total_cost_price: number;
  total_custody_fee: number;
  total_client_share: number;
  total_firm_share: number;
  total_outstanding: number;
  total_principal_kes: number;
  total_outstanding_kes: number;
  facilities_in_arrears: number;
}

/** The pricing sheet behind one sukuk order: what was entered, and what
 *  follows from it — the clean/dirty split, the accrued profit it carries
 *  into settlement, and the coupon profile going forward. */
export interface SukukBreakdown {
  pricing_basis: string;
  day_count_basis: string;
  last_coupon_date?: string;
  trade_date?: string;
  next_coupon_date?: string;
  days_accrued: number;
  accrued_profit: number;
  accrued_is_override: boolean;
  clean_price_pct: number;
  clean_value: number;
  dirty_price_pct: number;
  dirty_amount: number;
  /** Clean value less nominal — what the paper cost over or under par. */
  premium_discount: number;
  /** Annual coupon over the clean value. */
  current_yield_pct: number;
  /** Solved so the remaining coupons and principal discount back to the
   *  dirty amount paid. Zero where it cannot be solved. */
  yield_to_maturity_pct: number;
  full_coupon_receivable: number;
  accrued_recovery: number;
  own_profit_first_period: number;
  steady_state_monthly: number;
  annual_coupon_income: number;
  warnings?: string[];
}

/** GET /api/orders/{orderID}/sukuk — one sukuk order's own detail page: its
 *  identity, who holds it, and the pricing breakdown. */
export interface SukukOrderDetail {
  order_id: string;
  order_number: string;
  isin: string;
  issuer: string;
  side: string;
  status: string;
  currency: string;
  face_value: number;
  coupon_rate_pct: number;
  coupon_frequency: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian_id: string;
  custodian: string;
  maturity_date: string | null;
  breakdown: SukukBreakdown;
}

/**
 * The rates one profit schedule was worked out under. These are the firm's
 * defaults unless the placement carries terms of its own, which `overridden`
 * reports.
 */
export interface ProfitScheduleTerms {
  withholding_tax_pct: number;
  final_withholding_tax_pct: number;
  /** Per annum on the principal, charged a twelfth each month — or, on the
   *  profit basis, a share of the month's own gross profit. Which one this
   *  means is named by custody_fee_basis. */
  custody_fee_pct: number;
  /** "principal" (every custodian but one) or "profit" (BOA, which prices
   *  its own custody fee on what the month actually earned). */
  custody_fee_basis: "principal" | "profit";
  client_share_pct: number;
  /** 360 for a USD placement, 365 for everything else. */
  day_count_basis: number;
  day_count: "exclusive" | "inclusive" | "monthly";
  /** A renegotiated profit rate, dated from the month it takes effect.
   *  Earlier months keep the rate they were struck at. */
  rate_changes?: FixedDepositRateChange[];
  /** A renegotiated client/bank split, dated from the month it takes
   *  effect — the same dated-change pattern rate_changes above and a
   *  facility's own profit split use. Earlier months keep the split they
   *  were struck at. */
  share_changes?: FixedDepositShareChange[];
  overridden: boolean;
}

/** One renegotiation of a fixed deposit's own profit rate — the same
 *  dated-change shape a lease's rent rate uses. */
export interface FixedDepositRateChange {
  effective_from: string;
  rate_pct: number;
}

/** One renegotiation of a fixed deposit's own client/bank split — the same
 *  dated-change shape a facility's own profit split uses. */
export interface FixedDepositShareChange {
  effective_from: string;
  client_share_pct: number;
}

/** What one month, or a run of them, comes to. */
export interface ProfitScheduleFigures {
  days: number;
  gross_profit: number;
  withholding_tax: number;
  final_withholding_tax: number;
  custody_fee: number;
  /**
   * What the bank actually pays into the custody account — gross profit
   * less only the withholding it deducts at source. Never negative the way
   * net_distributable can be: the firm's own expenses below are carved out
   * of this, not withheld by the bank itself.
   */
  amount_receivable: number;
  total_expenses: number;
  net_distributable: number;
  client_share: number;
  firm_share: number;
}

/* ---- Special funds: the register and the monthly schedule ------------- */

/**
 * The four rates one special fund is worked out under. There is no firm-share
 * rate: SIBK takes the remainder of the net rather than its own percentage,
 * so the two shares always add back to exactly the net however the rounding
 * falls.
 */
export interface SpecialFundRates {
  /** The custodian's annual charge on the month-end market value; a month
   *  takes a twelfth of it. */
  custody_rate_pct: number;
  excise_duty_pct: number;
  /** Charged on the custody fee and the excise duty together. */
  vat_pct: number;
  client_share_pct: number;
}

/** One subscription into a fund. */
export interface SpecialFundPlacement {
  order_id: string;
  order_number: string;
  placement_date: string | null;
  maturity_date: string | null;
  /** The subscription in its own currency. */
  amount: number;
  currency: string;
  /** The rate in force the day it was placed, never today's. */
  usd_rate: number;
  amount_usd: number;
}

/**
 * One holding: a fund within a portfolio. Subscriptions on different dates
 * are top-ups of that one holding and roll into a single total placed.
 */
export interface SpecialFund {
  /** How the holding is addressed — the portfolio and the fund name together. */
  key: string;
  fund_name: string;
  /** Mansa X, a private equity fund, and so on — as captured on the
   *  earliest subscription. */
  fund_type?: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian: string;
  currency: string;
  total_placed: number;
  placements: SpecialFundPlacement[];
  first_placed?: string;
  open_months: number;
  closed_months: number;
  /** Rolled up from the holding's own monthly schedule, so the register
   *  never disagrees with it. */
  gross_profit: number;
  custody_fees: number;
  net_profit: number;
  /** Total placed plus net profit — what the holding is worth after
   *  custody fees. */
  current_value: number;
}

export interface SpecialFundRegister {
  funds: SpecialFund[];
}

/** One month of a holding's schedule. */
export interface SpecialFundMonthRow {
  month: string;
  label: string;
  placed_in_month: number;
  placed_to_date: number;
  gross_profit: number;
  market_value: number;
  /** True where no month-end value has been recorded and the figure above is
   *  the schedule's own estimate — placed to date plus the month's profit. A
   *  month cannot be closed while this is true. */
  market_value_estimated: boolean;
  custody_fee: number;
  excise_duty: number;
  vat: number;
  /** The three above added together, each rounded as the invoice totals them. */
  total_custody: number;
  /** Gross profit less the custody charge; negative on a month that earned
   *  less than it cost. */
  net_profit: number;
  client_share: number;
  /** The remainder of the net, so the two shares always add back to it. */
  firm_share: number;
  basis: string;
  closed: boolean;
  closed_at?: string;
  /** The rates the row was worked out under — the fund's current ones on an
   *  open month, the ones it was closed on once closed. */
  rates: SpecialFundRates;
}

export interface SpecialFundScheduleTotals {
  placed: number;
  gross_profit: number;
  custody_fee: number;
  excise_duty: number;
  vat: number;
  total_custody: number;
  net_profit: number;
  client_share: number;
  firm_share: number;
}

export interface SpecialFundSchedule {
  fund: SpecialFund;
  rates: SpecialFundRates;
  currency: string;
  months: SpecialFundMonthRow[];
  totals: SpecialFundScheduleTotals;
  /** The first month not yet signed off — the only one that may close next. */
  next_to_close?: string;
}

export interface SpecialFundSettingsResult {
  rates: SpecialFundRates;
  /** Open months the new rates now apply to. */
  months_affected: number;
  /** Closed months, which keep the rates they were closed on. */
  months_closed: number;
}

/* ---- Expected income: when the book's profit is next due -------------- */

/** What a payment is: profit falling due, a dividend, or capital coming back. */
export type IncomeEventType = "PROFIT_DISTRIBUTION" | "DIVIDEND" | "MATURITY";

/** One expected payment, with enough of the placement behind it to read. */
export interface ExpectedIncomeLine {
  id: string;
  event_type: IncomeEventType;
  status: string;
  pay_date: string;
  /** YYYY-MM, so a calendar groups without re-parsing the date. */
  period: string;
  period_start?: string;
  period_end?: string;

  asset_class: string;
  order_id?: string;
  order_number?: string;
  instrument?: string;
  counterparty?: string;
  portfolio_id: string;
  portfolio_name?: string;
  client_id?: string;
  client_name?: string;

  currency: string;
  gross_expected: number;
  withholding_expected: number;
  net_expected: number;
  /** The net converted to the book's currency, so classes can be summed. */
  net_expected_base: number;
  /** Past its pay date with nothing matched against it. */
  overdue: boolean;
}

/** One slice of the calendar — an asset class, or a month. */
export interface ExpectedIncomeTotal {
  key: string;
  label: string;
  amount: number;
  count: number;
  overdue?: number;
}

/** A placement whose profit cannot be forecast at all, and why. */
export interface ExpectedIncomeUnforecastable {
  order_id: string;
  order_number: string;
  asset_class: string;
  reason: string;
}

export interface ExpectedIncomeCalendar {
  from: string;
  to: string;
  currency: string;
  total: number;
  overdue_total: number;
  by_asset_class: ExpectedIncomeTotal[];
  by_month: ExpectedIncomeTotal[];
  lines: ExpectedIncomeLine[];
  unforecastable?: ExpectedIncomeUnforecastable[];
}

/** What one rebuild of the forecast came to. */
export interface ExpectedIncomeForecastResult {
  as_of: string;
  placements: number;
  written: number;
  removed: number;
  unforecastable?: ExpectedIncomeUnforecastable[];
}

/* ---- Customer AML/CFT/CPF risk assessment ---------------------------- */

/** The four dimensions the assessment groups its factors under. */
export type AmlDimension = "CUSTOMER" | "PRODUCT" | "GEOGRAPHIC" | "TRANSACTIONAL";

/** Where an assessment has got to. */
export type AmlAssessmentStatus = "DRAFT" | "SUBMITTED" | "REVIEWED" | "REJECTED";

/**
 * One line of the risk grid: what is rated, and what it counts for within
 * its dimension. The weight is relative — the dimension divides by the total
 * of its own weights — and only administrators and the risk/compliance desk
 * may change it.
 */
/** How a factor's rating is computed from the client's own data. */
export type AmlRuleType = "LOOKUP" | "THRESHOLD";

/** One row of a factor's scoring table — the firm's own risk policy. */
export interface AmlRiskFactorRule {
  id: string;
  factor_id: string;
  /** LOOKUP only: matched case-insensitively, trimmed. */
  match_value: string;
  /** THRESHOLD only: inclusive upper bound; null is the catch-all band. */
  upper_bound: number | null;
  rating: number;
  sort_order: number;
}

/** One row of a factor's scoring table, as it is sent to the server. */
export interface AmlFactorRuleInput {
  /** LOOKUP only. */
  match_value?: string;
  /** THRESHOLD only; omit or null for the catch-all band. */
  upper_bound?: number | null;
  rating: number;
}

export interface AmlRiskFactor {
  id: string;
  dimension: AmlDimension;
  code: string;
  name: string;
  description: string;
  weight: number;
  rule_type: AmlRuleType;
  /** Applied when the captured value matches nothing in rules. */
  default_rating: number;
  rules: AmlRiskFactorRule[];
  active: boolean;
  sort_order: number;

  /**
   * BUILT_IN is one of the template's own factors, wired in code to a field
   * already on the onboarding form. CUSTOM is one the senior risk officer
   * added together with the question that feeds it.
   */
  source: "BUILT_IN" | "CUSTOM";
  /** CUSTOM only: the question as the clerk is asked it, and how it is answered. */
  prompt: string;
  input_type: AmlInputType | "";

  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface AmlDimensionWeights {
  dimension: AmlDimension;
  name: string;
  factors: AmlRiskFactor[];
  total_weight: number;
}

/** One row of the due diligence table the score lands in. */
export interface AmlRiskBand {
  level: "LOW" | "MEDIUM" | "HIGH";
  range: string;
  from: number;
  to: number;
  due_diligence: string;
}

/** GET /api/aml-risk/factors */
export interface AmlRiskGrid {
  dimensions: AmlDimensionWeights[];
  bands: AmlRiskBand[];
}

/** One factor as a given assessment rated it, at the weight it then carried. */
export interface AmlAssessmentRating {
  id: string;
  assessment_id: string;
  factor_id: string;
  factor_code: string;
  dimension: AmlDimension;
  factor_name: string;
  weight: number;
  /** 1 low, 2 medium, 3 high — always computed, never hand-picked. */
  rating: number;
  /** What the rating was computed from, e.g. "Computed from CORPORATE". */
  basis: string;
  sort_order: number;
}

export interface AmlAssessedDimension {
  dimension: AmlDimension;
  name: string;
  ratings: AmlAssessmentRating[];
  total_weight: number;
  score: number;
}

/**
 * What the onboarding form tabulates as it is filled in: the same dimensions,
 * scores and band a saved assessment carries, computed server-side from the
 * form's current values with nothing written and no client needed yet.
 */
export interface AmlPreview {
  dimensions: AmlAssessedDimension[];
  bands: AmlRiskBand[];
  customer_score: number;
  product_score: number;
  geographic_score: number;
  transactional_score: number;
  total_score: number;
  risk_level: "LOW" | "MEDIUM" | "HIGH" | "";
  due_diligence: string;
}

/** How a custom onboarding question is answered. */
export type AmlInputType = "SELECT" | "NUMBER" | "BOOLEAN";

/**
 * One question the senior risk officer added to the onboarding form, as the
 * form needs it to render the field.
 *
 * For a SELECT the options are the factor's own scoring rows, so every
 * answer on offer is one the senior officer has already decided the risk of.
 */
export interface AmlQuestion {
  factor_code: string;
  dimension: AmlDimension;
  name: string;
  prompt: string;
  input_type: AmlInputType;
  /** SELECT only; empty for the other input types. */
  options: string[];
}

/**
 * Answers to the senior risk desk's questions, keyed by factor code. Sent
 * with the client save and with the preview, so the figure the clerk watches
 * is the one that gets recorded.
 */
export type AmlAnswers = Record<string, string>;

/** One client's answer to one of the senior risk desk's questions. */
export interface ClientAmlAnswer {
  client_id: string;
  factor_code: string;
  value: string;
  updated_at: string;
}

/** The AML-relevant part of the onboarding form, as the preview takes it. */
export interface AmlPreviewPayload {
  client_type?: string;
  /** Nationality for an individual, place of incorporation for a corporate. */
  country?: string;
  is_pep?: boolean;
  /** Whether any director or beneficial owner on the form is flagged. */
  beneficial_owner_is_pep?: boolean;
  source_of_funds_category?: string;
  expected_product?: string;
  transaction_countries?: string;
  expected_activity_amount?: number;
  transaction_pattern?: string;
  /** Answers to the senior risk desk's own questions, by factor code. */
  aml_answers?: AmlAnswers;
}

/** GET /api/aml-risk/assessments/{id} */
export interface AmlAssessmentView {
  id: string;
  client_id: string;
  client_name: string;

  institution_name: string;
  assessment_date: string;
  assessed_by_id: number;
  assessed_by: string;

  entity_name: string;
  customer_type: string;
  nationality: string;
  identity_number: string;
  tax_number: string;
  nature_of_business: string;
  kyc_documents_received: boolean;
  source_of_wealth: string;
  introduced_by: string;

  customer_score: number;
  product_score: number;
  geographic_score: number;
  transactional_score: number;
  total_score: number;
  risk_level: "LOW" | "MEDIUM" | "HIGH" | "";
  due_diligence: string;

  next_review_date: string | null;
  monitoring_frequency: string;
  flags_raised: string;
  suspicious_transactions_filed: string;

  status: AmlAssessmentStatus;
  submitted_at: string | null;
  reviewed_by: number | null;
  reviewed_by_name: string;
  reviewer_designation: string;
  reviewed_at: string | null;
  review_note: string;

  dimensions: AmlAssessedDimension[];
  bands: AmlRiskBand[];
}

/**
 * One participant's position in a fund: the units they hold, what a unit is
 * worth, and their share of what the fund earned.
 */
export interface FundUnitHolder {
  client_id: string;
  client_name: string;
  portfolio_id: string | null;
  units: number;
  participation_pct: number;
  unit_price: number;
  /** Units × unit price at the last valuation. */
  value: number;
  joined_on: string;
  exited_on: string | null;
  active: boolean;
  /** Movements inside the statement window, where one was given. */
  joined_in_period: boolean;
  exited_in_period: boolean;
  profit_share: number;
  profit_share_to_date: number;
}

/** GET /api/funds/{fundID}/unit-holders */
export interface FundUnitHolderStatement {
  fund_id: string;
  fund_code: string;
  fund_name: string;
  /** The fund's base currency, which the unit price and valuation are in. */
  currency: string;
  /** Always KES: placements may span currencies and only one can be added up. */
  profit_currency: string;
  from: string;
  as_of: string;
  valuation_date: string;
  net_asset_value: number;
  total_units: number;
  unit_price: number;
  /** True where no final valuation stands behind the unit price. */
  indicative: boolean;
  fund_profit: ProfitScheduleFigures;
  fund_profit_to_date: ProfitScheduleFigures;
  /** What is left for the holders once the firm has taken its share. */
  distributable: number;
  distributable_to_date: number;
  holder_count: number;
  holders: FundUnitHolder[];
}

/** One month of a placement's term. */
export interface ProfitScheduleMonth extends ProfitScheduleFigures {
  period: string;
  label: string;
  start: string;
  end: string;
  cumulative_gross: number;
  /**
   * Days held from the start of the term to the end of this month. Profit
   * accrues by the day, so this is the count the cumulative gross beside it
   * was worked out over.
   */
  cumulative_days: number;
  /** True once the month ran to its end on or before the as-of date. */
  elapsed: boolean;
  /**
   * True once this month's own amount receivable has already been pushed
   * into cash. Always false on a month that has not elapsed; a push never
   * moves ahead of what has actually run.
   */
  pushed: boolean;
  /**
   * True once this month's profit has been accrued into the ledger, whether
   * or not the cash has been received. A pushed month is always accrued.
   */
  accrued?: boolean;
}

/** GET /api/orders/{orderID}/profit-schedule */
export interface FixedDepositProfitSchedule {
  order_id: string;
  instrument_id: string;
  counterparty: string;
  bank: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian: string;
  currency: string;
  principal: number;
  principal_kes: number;
  /** Shillings per unit of the placement's currency; 1 for a KES placement. */
  kes_rate: number;
  profit_rate: number;
  placement_date: string;
  maturity_date: string;
  status: string;
  as_of: string;
  terms: ProfitScheduleTerms;
  months: ProfitScheduleMonth[];
  total: ProfitScheduleFigures;
  earned_to_date: ProfitScheduleFigures;
  /**
   * How much of this placement's profit has already been pushed into cash,
   * in its own currency. Each month carries the same figure as its own
   * `pushed` flag; this is the running total behind them.
   */
  profit_received_to_date: number;
  /** Accrued so far; at or ahead of `profit_received_to_date`. */
  profit_accrued_to_date?: number;
}

/** POST /api/orders/{id}/accrue-profit — income raised, no cash moved. */
export interface AccrueProfitResult extends Order {
  /** Newly accrued, as amount receivable in the order's own currency. */
  accrued: number;
  periods: string[];
}

/** One sukuk holding's coupon calendar, the same shape a fixed deposit's
 *  profit schedule takes — including its own client/bank split. */
export interface SukukCouponSchedule {
  order_id: string;
  instrument_id: string;
  issuer: string;
  counterparty: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian: string;
  currency: string;
  face_value: number;
  coupon_rate_pct: number;
  coupon_frequency: string;
  placement_date: string;
  maturity_date: string;
  status: string;
  as_of: string;
  terms: ProfitScheduleTerms;
  coupons: ProfitScheduleMonth[];
  total: ProfitScheduleFigures;
  earned_to_date: ProfitScheduleFigures;
  profit_received_to_date: number;
  /** Accrued so far; at or ahead of `profit_received_to_date`. */
  profit_accrued_to_date?: number;
}

/** POST /api/orders/{id}/collect-coupon */
export interface SukukCouponCollectResult {
  order_id: string;
  collected: number;
}

/** One renegotiation of how a facility's profit divides, and the month it
 *  takes effect from. A change bites at a month boundary, never inside one,
 *  so both of a semi-monthly month's repayments always move together. */
export interface PrivateFinancingShareChange {
  /** The month the change applies from, as YYYY-MM. */
  effective_from: string;
  client_share_pct: number;
  firm_share_pct: number;
}

/**
 * The terms one financing facility's schedule was worked out under. Simpler
 * than a deposit's in one way — a facility withholds no tax at source, so
 * the profit divides straight after the custodian's cut — and richer in
 * three others: it may amortise flat or on a reducing balance, it may repay
 * twice a month on days of its own, and its split may be renegotiated while
 * it runs.
 */
export interface PrivateFinancingTerms {
  /**
   * Charged on the profit each repayment earns, and taken off before the
   * client and the firm divide what is left — not a rate per annum on the
   * principal the way a deposit's custody fee is.
   */
  custody_fee_pct: number;
  client_share_pct: number;
  /**
   * What SIBK keeps. Stated rather than left to be inferred, since it is the
   * larger share on a facility — the reverse of a deposit.
   */
  firm_share_pct: number;
  repayments: number;
  repayment_frequency: string;
  /**
   * How many repayments fall in a year, which is what each period's profit is
   * worked out from: 24 semi-monthly, 12 monthly, 4 quarterly, and so on.
   */
  periods_per_year: number;
  /**
   * How the term's profit is apportioned between its repayments.
   *
   * - "flat": the term's whole profit is struck once — financed principal ×
   *   rate × years — and divided evenly, so every repayment is the same
   *   amount. This is how a facility is quoted, and the default.
   * - "reducing_balance": each period's profit is worked out on what is
   *   still owing, so an early repayment carries more than a late one.
   */
  profit_basis: "flat" | "reducing_balance" | string;
  /** How long the facility runs. What a flat term's profit is struck on. */
  years: number;
  /** Paid over at the outset, so never financed and never scheduled. */
  advance: number;
  /** The two days of the month a semi-monthly facility repays on — the 12th
   *  and the 24th unless it names its own. Absent on every other cadence. */
  semi_monthly_days?: number[];
  /** How the split has been renegotiated over the facility's life, oldest
   *  first. Absent where it never has been. */
  share_changes?: PrivateFinancingShareChange[];
  /** True where the facility carries terms of its own, not the firm's. */
  overridden: boolean;
}

/** One scheduled repayment of a facility. */
export interface PrivateFinancingRepayment {
  number: number;
  due_date: string;
  period: string;
  label: string;
  /** What is owing before this repayment — what its profit is worked out on. */
  opening_balance: number;
  principal: number;
  /** What the facility earned over the period, before anything comes off it. */
  profit: number;
  /** The custodian's cut of that profit, taken off before the split. */
  custody_fee: number;
  /** Profit less the custody fee — what there actually is to share. */
  net_profit: number;
  /** Principal and gross profit together: what the borrower pays over. */
  total: number;
  /** What is still owing on the principal once this repayment is in. */
  closing_balance: number;
  /** What is left of the whole cost price — principal and profit together —
   *  once this repayment is in. The borrower's view, where the closing
   *  balance above is the lender's. */
  ending_balance: number;
  client_share: number;
  firm_share: number;
  /** The split this repayment was divided on, which differs from the
   *  facility's current one where the split has since been renegotiated. */
  client_share_pct: number;
  firm_share_pct: number;
  /** Which year of the term the repayment falls in, counting from one. */
  facility_year: number;
  /** True once the due date has passed: owed, as against still to come. */
  due: boolean;
  /** True once this repayment has actually been collected. */
  collected: boolean;
  /** True once its profit has been accrued, whether or not collected yet. */
  accrued?: boolean;
}

/**
 * A run of consecutive repayments taken together — a calendar month, or a
 * year of the facility's term — so a semi-monthly facility can be read a
 * line a month rather than two.
 *
 * The balances are the run's last repayment's, which is what is owing once
 * the whole run is in; everything else is the run's total.
 */
export interface PrivateFinancingPeriod {
  number: number;
  /** "Aug 2026" for a month, "Year 2" for a year. */
  label: string;
  /** YYYY-MM for a month; absent for a year. */
  period?: string;
  facility_year: number;
  first_number: number;
  last_number: number;
  due_dates: string[];
  opening_balance: number;
  principal: number;
  profit: number;
  custody_fee: number;
  net_profit: number;
  total: number;
  closing_balance: number;
  ending_balance: number;
  client_share: number;
  firm_share: number;
  /** Every distinct split the run was divided on — one figure ordinarily,
   *  two where the split was renegotiated part way through. */
  client_share_pcts: number[];
  /** True once every repayment in the run has fallen due / been collected. */
  due: boolean;
  collected: boolean;
}

/**
 * GET /api/orders/{id}/repayment-schedule — one facility's whole term.
 *
 * Flat by default: the term's profit is struck once and divided evenly, so
 * every repayment is the same amount. A facility written on a reducing
 * balance says so in its terms, and then each period's profit falls with
 * the balance owing.
 */
export interface PrivateFinancingSchedule {
  order_id: string;
  order_number: string;
  instrument_id: string;
  counterparty: string;
  structure: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  currency: string;
  principal: number;
  profit_rate: number;
  disbursed_on: string;
  final_due: string;
  status: string;
  as_of: string;
  /** Settled at the outset, so never financed and never scheduled. */
  advance: number;
  /** The principal less the advance: what the schedule amortises. */
  financed_principal: number;
  /** Financed principal and the whole term's profit together — what the
   *  facility costs the borrower over its life. */
  cost_price: number;
  /** What each repayment comes to. Every repayment but the last on a flat
   *  facility; indicative on a reducing-balance one. */
  payment_per_repayment: number;
  terms: PrivateFinancingTerms;
  repayments: PrivateFinancingRepayment[];
  /** The same repayments rolled up by calendar month and by facility year,
   *  so either can be shown without re-deriving it. */
  months: PrivateFinancingPeriod[];
  years: PrivateFinancingPeriod[];
  total_principal: number;
  total_profit: number;
  total_custody_fee: number;
  total_net_profit: number;
  total_client_share: number;
  total_firm_share: number;
  principal_repaid_to_date: number;
  profit_received_to_date: number;
  /**
   * How the current calendar year is going. A facility runs for years, so
   * the term's totals say nothing about the year a reader is in — and the
   * facility year the schedule groups on is not a calendar year either,
   * since it counts from whenever the money went out.
   *
   * Year to date is every repayment falling this calendar year that has
   * already fallen due; scheduled is the year's repayments whether or not
   * they have. Earned, not collected — a repayment counts here before
   * anyone presses collect, which is what separates these from
   * `profit_received_to_date` above.
   */
  year_to_date_year: number;
  profit_year_to_date: number;
  client_share_year_to_date: number;
  firm_share_year_to_date: number;
  custody_fee_year_to_date: number;
  profit_scheduled_this_year: number;
  repayments_due_year_to_date: number;
  repayments_scheduled_this_year: number;
  /** What is still owing — the figure the ledger's receivable should match. */
  outstanding: number;
}

/** POST /api/orders/{id}/record-repayment — what one collection came to. */
export interface PrivateFinancingRepaymentResult {
  order_id: string;
  period: string;
  /** The day the money came in — what the postings are dated. */
  collected_on: string;
  principal: number;
  profit: number;
  total: number;
  currency: string;
  /** What is still owing once this is in. */
  outstanding: number;
  /**
   * False where nothing had fallen due since the last collection, which is
   * not an error — `message` says so.
   */
  collected: boolean;
  message: string;
}

/** How a facility closed. The two are opposite events to the ledger. */
export type FacilityOutcome = "paid_off" | "written_off";

/**
 * GET /api/orders/fixed-deposit-schedule?client_id= — every fixed deposit one
 * client holds, each with its own schedule, and those months combined. The
 * combined figures are in shillings: a client may hold placements in more
 * than one currency, and only a common currency can be added up.
 */
export interface ClientFixedDepositSchedule {
  client_id: string;
  client_name: string;
  asset_class: string;
  as_of: string;
  currency: string;
  mixed_currency: boolean;
  currencies: string[];
  principal_kes: number;
  deposits: FixedDepositProfitSchedule[];
  months: ProfitScheduleMonth[];
  total: ProfitScheduleFigures;
  earned_to_date: ProfitScheduleFigures;
}

/** The periods the profit report can be read over. */
export type ProfitPeriodName = "monthly" | "quarterly" | "semi-annual" | "annual";

/**
 * One placement's contribution to a period — what generated the profit. The
 * figures are in shillings, so placements held in different currencies read
 * side by side under the period they sit in.
 */
export interface ProfitReportSource extends ProfitScheduleFigures {
  order_id: string;
  instrument_id: string;
  counterparty: string;
  bank: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  custodian: string;
  currency: string;
  principal: number;
  principal_kes: number;
  profit_rate: number;
  placement_date: string;
  maturity_date: string;
}

/** One row of the profit report: a month, quarter, half year or year. */
export interface ProfitReportPeriod extends ProfitScheduleMonth {
  sources: ProfitReportSource[];
}

/**
 * GET /api/reports/portfolios/profit?client_id=&period= — the profit one
 * client's holdings, or the whole book, generated over each period, the tax
 * and expense taken off it, and the placements that earned it.
 */
export interface PortfolioProfitReport {
  scope: "client" | "general";
  client_id: string;
  client_name: string;
  asset_class: string;
  period: ProfitPeriodName;
  as_of: string;
  currency: string;
  mixed_currency: boolean;
  currencies: string[];
  principal_kes: number;
  placement_count: number;
  periods: ProfitReportPeriod[];
  /** Each placement's own total over the whole span, largest first. */
  sources: ProfitReportSource[];
  total: ProfitScheduleFigures;
  /**
   * Counted month by month, so it is not the sum of the elapsed periods: a
   * quarter two months into its run has earned something while the quarter
   * itself has not finished.
   */
  earned_to_date: ProfitScheduleFigures;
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

/**
 * GET /api/portfolios/allocation-breakdown — every portfolio's asset-class
 * mix from its approved orders, keyed by portfolio id. What the card view's
 * per-portfolio donuts read from; GET .../{id}/allocation-breakdown is the
 * same shape for a single portfolio.
 */
export type PortfolioAllocationBreakdowns = Record<string, AllocationSlice[]>;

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
  /*
   * What clients have actually placed — total_aum before property is
   * folded in. Optional for the same reason as the fields below: an older
   * service may not send it yet.
   */
  placement_amount?: number;
  cash_balance: number;
  invested_amount: number;
  /* Profit earned but not yet received, less payables, from client cutovers. */
  accrued_income_net?: number;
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

/** Where an account sits in the chart: a heading, or a postable leaf. */
export type LedgerAccountLevel = "CLASS" | "GROUP" | "ACCOUNT";

export interface LedgerAccount {
  code: string;
  name: string;
  type: LedgerAccountType | string;
  /** CLASS or GROUP is a heading — only ACCOUNT is ever posted to. */
  level: LedgerAccountLevel | string;
  /** The heading immediately above this one; empty on a CLASS. */
  parent_code?: string;
  /** DR or CR — the side a healthy balance sits on. */
  normal_balance?: "DR" | "CR" | string;
  /** BS or IS — which financial statement the balance feeds. */
  statement?: "BS" | "IS" | string;
  sub_ledger?: string;
  currency?: string;
  notes?: string;
  /** Set only on an account the posting engine provisioned for one client. */
  client_id?: string;
  is_active: boolean;
  created_at?: string;
}

/** A code and a name — what an account picker offers, whether it is
 *  drawing from the whole chart or from a narrower list. */
export interface AccountOption {
  code: string;
  name: string;
}

/** One account a placement's cash could land in — the custodian and
 *  currency pairing that already resolves to it, listed out so a picker
 *  can offer the account directly rather than only what Custodian +
 *  Currency implies. */
export interface CustodyCashAccountOption {
  code: string;
  name: string;
  currency: string;
  custodian_label: string;
}

export type TransactionType =
  | "RECEIPT"
  | "INVESTMENT"
  | "PROFIT"
  /**
   * Cash actually landing in custody against profit already recognised —
   * clears the receivable PROFIT raised, rather than touching client funds
   * again. Posted automatically when a fixed-deposit placement is rolled
   * over or liquidated; capturable by hand for any other asset class.
   */
  | "PROFIT_RECEIVED"
  | "FEE"
  | "WITHDRAWAL"
  | "TRANSFER"
  | "JOURNAL";

export type TransactionStatus = "DRAFT" | "PENDING" | "POSTED" | "REVERSED" | "REJECTED";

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
  /** Which module raised the journal, and what for. */
  source?: string;
  purpose?: string;
  /** The journal's lines while it is a draft or pending. */
  lines?: JournalLine[] | null;
  /** Warnings for the checker: a limit it would breach, cash it would overdraw. */
  exceptions?: string[] | null;
  /** Funds brought forward at go-live, never a receipt in the period. */
  is_opening?: boolean;
  rejected_by_id?: number | null;
  rejected_at?: string | null;
  rejection_reason?: string;
}

/** What a line on a custody cash account did to the client's money. */
export type JournalLineCategory =
  | "receipt"
  | "investment"
  | "proceeds"
  | "fee"
  | "withdrawal"
  | "transfer"
  | "opening"
  | "alloc";

/** One line of a journal: native amounts, base amounts and its dimensions. */
export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
  base_debit: number;
  base_credit: number;
  client_id?: string;
  portfolio_id?: string;
  custodian_id?: string;
  order_id?: string;
  investment_ref?: string;
  category?: JournalLineCategory | string;
  narrative?: string;
}

/** GET /api/accounting/journals/{id} */
export interface JournalView extends TransactionSummary {
  journal_lines: Array<
    JournalLine & { account_name: string; client_name?: string; portfolio_name?: string }
  >;
  reversal?: Transaction | null;
  audit: AuditLogEntry[];
  reverses_reference?: string;
}

/** GET /api/admin/settings */
export interface SystemSettings {
  maker_checker_enabled: boolean;
  /** "legacy" until the ledger-parity report has been reviewed, then "ledger". */
  figures_source: "legacy" | "ledger" | string;
  /** Whether the daily monitor also receives accrued profit into cash. */
  profit_auto_receive?: boolean;
  /** The monitor's own master switch — off skips every placement entirely. */
  profit_auto_push_enabled?: boolean;
}

/** GET /api/accounting/transactions */
export interface TransactionSummary extends Transaction {
  client_name: string;
  portfolio_name: string;
  maker_name: string;
  checker_name: string;
}

/**
 * A client's historical position as of a date, captured as a batch of
 * balanced lines before any of them reach the ledger — see
 * POST /api/accounting/opening-balance-batches. Deliberately separate from
 * a portfolio's own single-lump opening balance (PlacementAmount /
 * opening_balance_date on PortfolioUpdatePayload): this is for the general
 * case of several figures across several accounts at once.
 */
export type OpeningBalanceBatchStatus = "DRAFT" | "POSTED";
export type OpeningBalanceLineKind = "ASSET" | "CUSTODY_CASH" | "CLIENT_FUNDS" | "GENERIC";
export type OpeningBalanceLineSide = "DEBIT" | "CREDIT";

export interface OpeningBalanceLine {
  id: string;
  kind: OpeningBalanceLineKind | string;
  asset_class_code?: string;
  custodian_id?: string;
  custodian?: string;
  currency?: string;
  account_code?: string;
  resolved_account_code: string;
  resolved_account_name: string;
  side: OpeningBalanceLineSide | string;
  amount: number;
  memo?: string;
  transaction_id?: string | null;
}

export interface OpeningBalanceLineInput {
  kind: OpeningBalanceLineKind;
  asset_class_code?: string;
  custodian_id?: string;
  custodian?: string;
  currency?: string;
  account_code?: string;
  side: OpeningBalanceLineSide;
  amount: number;
  memo?: string;
}

/** GET /api/accounting/opening-balance-batches[/{id}] */
export interface OpeningBalanceBatch {
  id: string;
  client_id: string;
  portfolio_id?: string | null;
  as_of_date: string;
  narration?: string;
  status: OpeningBalanceBatchStatus | string;
  maker_id: number;
  checker_id?: number | null;
  posted_at?: string | null;
  reverses_batch_id?: string | null;
  reversed_by_batch_id?: string | null;
  created_at?: string;
  lines: OpeningBalanceLine[];
  client_name: string;
  total_debit: number;
  total_credit: number;
  balanced: boolean;
}

export interface CreateOpeningBalanceBatchInput {
  client_id: string;
  portfolio_id?: string;
  as_of_date: string;
  narration?: string;
  lines: OpeningBalanceLineInput[];
}

/**
 * One line POST /api/accounting/opening-balance-batches/parse-excel
 * suggests from an uploaded workbook's "Account / DR / CR" sheet. Nothing
 * has been saved — `matched` false means the preparer fills in kind and its
 * own parameters by hand, the same as any other line.
 */
export interface OpeningBalanceWorkbookRow {
  row_label: string;
  debit: number;
  credit: number;
  kind?: OpeningBalanceLineKind | string;
  asset_class_code?: string;
  custodian_id?: string;
  custodian?: string;
  currency?: string;
  account_code?: string;
  account_name?: string;
  matched: boolean;
}

export interface OpeningBalanceWorkbookPreview {
  sheet_used: string;
  available_sheets: string[];
  rows: OpeningBalanceWorkbookRow[];
  total_debit: number;
  total_credit: number;
  balanced: boolean;
  unmatched_count: number;
}

/**
 * Client cutover — the four-CSV wizard (holdings.csv, lines.csv,
 * custodian_balances.csv, custodian_positions.csv) that replaces the
 * single-file opening balance import above for bringing a client's
 * pre-existing investments onto the books. See POST /api/onboarding/*.
 */
export interface OnboardingValidationIssue {
  code: string;
  row?: number;
  subject?: string;
  message: string;
}

export interface OnboardingHoldingAssignment {
  row: number;
  holding_id: string;
}

/** The row shapes the four CSVs parse into — also what ValidationResult
 *  hands back with every holding_id resolved, ready to resubmit unchanged. */
export interface OnboardingHoldingRow {
  HoldingID?: string;
  AssetClass?: string;
  CustodyAccount?: string;
  Currency?: string;
  Counterparty?: string;
  FaceAmount?: number;
  Nominal?: number;
  ProfitRate?: number;
  DayBasis?: number;
  StartDate?: string;
  MaturityDate?: string;
  MonthlyRent?: number;
  ShariahCertRef?: string;
  ExternalRef?: string;
  Description?: string;
  IsPlaceholder?: boolean;
}

export interface OnboardingLineRow {
  AccountCode?: string;
  HoldingID?: string;
  Currency?: string;
  Debit?: number;
  Credit?: number;
  Description?: string;
}

export interface OnboardingValidationResult {
  errors: OnboardingValidationIssue[];
  warnings: OnboardingValidationIssue[];
  assigned_holding_ids?: OnboardingHoldingAssignment[];
  balanced: boolean;
  holdings: OnboardingHoldingRow[];
  lines: OnboardingLineRow[];
}

export type OnboardingBatchStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

export interface ClientHolding {
  id: string;
  batch_id: string;
  holding_id: string;
  client_id: string;
  asset_class: string;
  custody_account: string;
  currency: string;
  counterparty?: string;
  face_amount: number;
  nominal?: number;
  profit_rate?: number;
  day_basis?: number;
  start_date?: string | null;
  maturity_date?: string | null;
  monthly_rent?: number;
  shariah_cert_ref?: string;
  external_ref?: string;
  description?: string;
  is_placeholder: boolean;
  order_id?: string | null;
  property_id?: string | null;
}

export interface ClientOnboardingLine {
  id: string;
  batch_id: string;
  account_code: string;
  holding_id?: string;
  currency: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface ClientOnboardingAcknowledgement {
  id: string;
  batch_id: string;
  warning_code: string;
  note: string;
  user_id: number;
  created_at: string;
}

export interface ClientOnboardingBatch {
  id: string;
  client_id: string;
  portfolio_id?: string | null;
  cutover_date: string;
  status: OnboardingBatchStatus | string;
  maker_id: number;
  checker_id?: number | null;
  note?: string;
  created_at: string;
  approved_at?: string | null;
  journal_ids?: string;
  holdings?: ClientHolding[];
  lines?: ClientOnboardingLine[];
  acknowledgements?: ClientOnboardingAcknowledgement[];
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
  /** Set on a rent invoice raised from a rent schedule row; zero otherwise. */
  rent_amount?: number;
  service_amount?: number;
  tax_amount?: number;
  client_share?: number;
  sibk_share?: number;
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

/** GET /api/accounting/profit-share-payables — one payable a profit-share
 *  accrual raises (SIBK's own fee, the custodian's fee, the final
 *  withholding tax), and its current outstanding balance. */
export interface PayableBalance {
  account_code: string;
  account_name: string;
  balance: number;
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

/** A statement line backed by one account (code) or several (codes). */
export interface StatementRow {
  code?: string;
  codes?: string[];
  name: string;
  amount: number;
}

export interface ClientProfitShare {
  client_id: string;
  client_name: string;
  amount: number;
}

/**
 * GET /api/accounting/profit-and-loss — the firm's own layout: income by
 * asset class, the deductions a period's profit accrual carves off, and
 * PROFIT TO CLIENTS split per client.
 */
export interface ProfitAndLoss {
  from: string;
  to: string;
  currency: string;
  income: StatementRow[];
  total_income: number;
  /** Withholding tax, final tax, custody fees, and the SIBK financial services charge. */
  deductions: StatementRow[];
  total_deductions: number;
  net_income_attributable_to_clients: number;
  /** Expenses borne directly by clients (property transfer, taxes, write-offs). */
  direct_expenses: StatementRow[];
  total_direct_expenses: number;
  profit_to_clients: number;
  /** Approximate per-client split of profit_to_clients. */
  client_shares: ClientProfitShare[];
}

/* ---- Period statements, comparison and drill-down ---- */

/** One bucket of a periodic accounting report, and the span it covers. */
export interface PeriodColumn {
  period: string; // 2026-01, 2026-Q1, 2026-H1, 2026
  label: string; // Jan 2026, Q1 2026, H1 2026, 2026
  start: string;
  end: string;
}

/** The granularities a period statement or comparison can be read over. */
export type StatementPeriod = "monthly" | "quarterly" | "semi-annual" | "annual";

/**
 * What one placement earned over a period and how it was divided. Read off
 * the accrual legs themselves, so gross − expenses − firm share is the
 * client's share by construction.
 */
export interface AssetProfitLine {
  order_id: string;
  order_number: string;
  instrument_id: string;
  counterparty: string;
  asset_class: string;
  portfolio_id: string;
  portfolio_name: string;
  client_id: string;
  client_name: string;
  gross_profit: number;
  /** Tax and custody charges; the firm's share is carried separately. */
  expenses: number;
  firm_share: number;
  client_share: number;
}

/** What one asset class earned over a period — the altitude a client reads at. */
export interface AssetClassProfit {
  asset_class: string;
  placements: number;
  gross_profit: number;
  expenses: number;
  firm_share: number;
  client_share: number;
}

/**
 * A statement period's control columns. Profit is counted as it is earned
 * (the accrual), not as it is allocated into a trust-funds account — that
 * allocation moves an entitlement already earned, so it is reported beside
 * the balance rather than added to it.
 */
export interface PeriodMovements {
  receipts: number;
  investments: number;
  profit_earned: number;
  profit_allocated: number;
  fees: number;
  withdrawals: number;
  transfers: number;
  movement: number;
}

export interface ClientPeriodRow extends PeriodColumn, PeriodMovements {
  opening: number;
  closing: number;
  asset_classes: AssetClassProfit[];
  assets: AssetProfitLine[];
}

/** GET /api/accounting/statement/periods */
export interface ClientPeriodStatement extends PeriodMovements {
  client_id: string;
  client_name: string;
  portfolio_id: string;
  from: string;
  to: string;
  period: StatementPeriod;
  currency: string;
  opening: number;
  closing: number;
  rows: ClientPeriodRow[];
  asset_classes: AssetClassProfit[];
  assets: AssetProfitLine[];
}

/**
 * How a client-funds balance as of one date was arrived at — the same
 * control formula a statement's Opening and Closing settle on
 * (PeriodMovements), with the profit line opened out to the placements that
 * earned it. GET /api/accounting/balance-breakdown
 */
export interface BalanceBreakdown extends PeriodMovements {
  as_of: string;
  client_id: string;
  client_name: string;
  portfolio_id: string;
  currency: string;
  asset_classes: AssetClassProfit[];
  assets: AssetProfitLine[];
}

/** What one client's holdings earned the firm over a period. */
export interface FirmClientProfit {
  client_id: string;
  client_name: string;
  earned: number;
  settled: number;
}

export interface FirmPeriodRow extends PeriodColumn {
  opening: number;
  earned: number;
  settled: number;
  closing: number;
  clients: FirmClientProfit[];
  asset_classes: AssetClassProfit[];
  assets: AssetProfitLine[];
}

/** GET /api/accounting/firm-statement */
export interface FirmStatement {
  from: string;
  to: string;
  period: StatementPeriod;
  currency: string;
  account: string;
  account_name: string;
  opening: number;
  total_earned: number;
  total_settled: number;
  closing: number;
  rows: FirmPeriodRow[];
  clients: FirmClientProfit[];
  asset_classes: AssetClassProfit[];
  assets: AssetProfitLine[];
}

/** One income or expense account read across every period in the range. */
export interface ComparisonLine {
  code: string;
  name: string;
  type: string;
  /** Aligned with `periods`, position for position. */
  amounts: number[];
  total: number;
}

/** GET /api/accounting/comparison */
export interface PeriodComparison {
  from: string;
  to: string;
  period: StatementPeriod;
  currency: string;
  periods: PeriodColumn[];
  income: ComparisonLine[];
  expenses: ComparisonLine[];
  total_income: number[];
  total_expense: number[];
  net_profit: number[];
}

/** One posting behind a figure. */
export interface DrilldownEntry {
  entry_no: string;
  transaction_id: string;
  date: string;
  reference: string;
  txn_type: string;
  narrative: string;
  account_code: string;
  account_name: string;
  /** The account on the other side of this posting — where a credit went to,
   *  or where a debit came from. A leg on its own says how much moved and
   *  which account it touched, never which way; this is what makes the row a
   *  movement. Absent where the transaction behind it has been removed. */
  contra_account_code?: string;
  contra_account_name?: string;
  side: string;
  client_id: string;
  client_name: string;
  portfolio_id: string;
  portfolio_name: string;
  order_id: string;
  order_number: string;
  counterparty: string;
  amount: number;
  /** Debits positive, credits negative — what the statements net on. */
  signed: number;
}

/** GET /api/accounting/drilldown */
export interface Drilldown {
  account: string;
  account_name: string;
  side: string;
  from: string;
  to: string;
  currency: string;
  entries: DrilldownEntry[];
  total_debit: number;
  total_credit: number;
  /** Debits less credits — nought whenever both legs of every transaction are listed. */
  net: number;
  /** What the listed postings come to, and what to call it. */
  movement: number;
  movement_label: string;
  count: number;
  /** True where there were more postings behind the figure than one answer
   *  carries. The totals above are then of what is listed, not of the figure
   *  that was clicked — so this has to be shown, not footnoted. */
  truncated: boolean;
  /** The cap the server applied, rather than a copy of it kept here. */
  limit: number;
}

/** One portfolio or one approved order behind a figure on the executive dashboard. */
export interface DashboardDrilldownLine {
  portfolio_id: string;
  portfolio_name: string;
  client_id?: string;
  client_name?: string;
  custodian?: string;
  order_id?: string;
  order_number?: string;
  asset_class?: string;
  currency: string;
  /** In the row's own currency. */
  amount: number;
  /** What the row contributes to the figure, converted to USD. */
  amount_usd: number;
}

/** GET /api/dashboard/drilldown — what made up one figure on the dashboard. */
export interface DashboardDrilldown {
  metric: string;
  value?: string;
  label: string;
  total: number;
  lines: DashboardDrilldownLine[];
}

/**
 * GET /api/accounting/balance-sheet — the firm's own layout: assets by type,
 * netted against what is owed outright to reach the assets under
 * management, then how that AUM is funded by client money.
 */
export interface BalanceSheet {
  as_at: string;
  currency: string;
  assets: StatementRow[];
  total_assets: number;
  liabilities: StatementRow[];
  total_liabilities: number;
  /** total_assets less total_liabilities. */
  net_assets_aum: number;
  /** Capital contributed/withdrawn and profit credited/paid out, cumulative since inception. */
  funded_by: StatementRow[];
  client_funds: number;
  /** Normally empty; non-zero only if a hand-written journal reached the Client Profits or Fund Equity groups. */
  other_equity: StatementRow[];
  total_other_equity: number;
  /** The Client Trust Funds group (2100) as actually posted. */
  client_funds_ledger: number;
  /** net_assets_aum equals client_funds_ledger plus total_other_equity. */
  balanced: boolean;
  /** client_funds_ledger less client_funds — a control check, normally zero. */
  difference: number;
  difference_matched: boolean;
}

/** One custody cash account's own month-end FX revaluation — posted only
 *  where Delta is non-zero. */
export interface FXRevaluationLine {
  account: string;
  account_name: string;
  currency: string;
  native_balance: number;
  rate: number;
  target_carrying: number;
  current_carrying: number;
  delta: number;
  transaction_id?: string;
}

export interface FXRevaluationResult {
  as_of: string;
  lines: FXRevaluationLine[];
  total_delta: number;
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

/** What kind of building it is — a closed list the register filters on. */
export const PROPERTY_TYPES = [
  "Commercial Office",
  "Retail",
  "Industrial",
  "Residential",
  "Land",
  "Mixed-use",
] as const;

/** Who holds the title. */
export const PROPERTY_HOLDINGS = [
  "SPV (property holding company)",
  "Custodian nominee",
  "Salaam Investment Bank",
  "Client directly",
] as const;

export interface Property {
  id: string;
  /** PROP-0001, drawn in the order properties were registered. */
  reference: string;
  name: string;
  type: string;
  location: string;
  /** The registered title the building sits on — "LR No. 209/1234". */
  title_number: string;
  acquisition_value: number;
  /** Legal fees, stamp duty, agency fees — whatever else it cost to get the
   *  property onto the register, over and above acquisition_value. */
  other_costs: number;
  /** Set on the property and inherited by its leases, bills and valuations. */
  currency: string;
  acquisition_date?: string | null;
  held_by: string;
  /** Null is the fund itself rather than any one mandate. */
  portfolio_id?: string | null;
  /** Moved by each valuation. */
  current_value: number;
  /** The valuation current_value came from, and who signed it. */
  valuation_date?: string | null;
  valuer: string;
  next_valuation?: string | null;
  /** What occupancy % and vacant area are worked out against. Blank on a
   *  property captured before this existed. */
  lettable_area_sqft: number;
  disposed: boolean;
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
  /** Sum of leased area on today's active leases, and what that leaves of
   *  the lettable area. occupancy_pct is null where lettable_area_sqft is
   *  blank — occupancy cannot be calculated and is left as entered. */
  leased_area_sqft: number;
  vacant_area_sqft: number;
  occupancy_pct: number | null;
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
  /** Kept in step with start_date/end_date: given a term, the end date is
   *  computed from it; given only an end date, the term is read off it. */
  term_months: number;
  annual_rent: number;
  frequency: RentFrequency | string;
  created_by: number;
  created_at: string;
  property_name: string;
  tenant_name: string;
  /** Annual rent divided by the bills a year. */
  rent_per_period: number;
  status: LeaseStatus | string;
  /** Set when the lease's area exceeds what the property has vacant — a
   *  visible warning, not a block. */
  warning?: string;

  /**
   * The commercial terms a rent schedule is worked out from. All optional:
   * a lease that states none bills its flat `annual_rent` on its
   * `frequency`, which is how every lease was captured before the schedule
   * existed. See RentSchedule.
   */
  area_sqft: number;
  rent_rate_per_sqft: number;
  service_rate_per_sqft: number;
  /** "MONTHLY", "QUARTERLY" (kept for older leases) or "ANNUAL" — how the
   *  rate above is quoted, independent of how often it is billed. */
  rate_basis: string;
  escalation_pct: number;
  escalate_service: boolean;
  client_share_pct: number;
  /** "2026-08=80;2027-01=60" — see RentScheduleTerms.share_changes. */
  share_changes: string;
  rate_changes: string;

  /** Where the tenant pays. The custodian comes off the register, so a
   *  receipt can be matched against the statement it sends. */
  rent_custodian_id?: string | null;
  rent_custodian: string;
  rent_account: string;
}

/** A renegotiation of the rent rate itself, effective from the first
 *  quarterly invoice dated on or after the month it names. */
export interface RentRateChange {
  effective_from: string;
  rate_per_sqft: number;
}

/** The terms one lease's rent schedule was worked out under. */
export interface RentScheduleTerms {
  area_sqft: number;
  rent_rate_per_sqft: number;
  service_rate_per_sqft: number;
  rate_basis: string;
  /** The rates above, normalised to a monthly figure. */
  monthly_rent_rate: number;
  monthly_service_rate: number;
  /** How a bill is raised — the lease's own frequency — and how many months
   *  one bill covers / bills a year that is. */
  frequency: string;
  months_per_invoice: number;
  invoices_per_year: number;
  sales_tax_pct: number;
  escalation_pct: number;
  escalate_service: boolean;
  client_share_pct: number;
  firm_share_pct: number;
  years: number;
  invoices: number;
  share_changes?: PrivateFinancingShareChange[];
  rate_changes?: RentRateChange[];
}

/** One month inside a bill — the unit the split is applied on, because a
 *  renegotiation bites at a month boundary and a bill raised in advance can
 *  straddle one. */
export interface RentMonth {
  period: string;
  label: string;
  invoice_number: number;
  lease_year: number;
  rent: number;
  service_charge: number;
  net: number;
  client_share_pct: number;
  firm_share_pct: number;
  client_share: number;
  firm_share: number;
}

/** One bill: the period billed in advance, and its months. */
export interface RentInvoiceSchedule {
  number: number;
  /** "Jan 2026 – Mar 2026". */
  label: string;
  period: string;
  lease_year: number;
  /** The rate this invoice was struck at, after escalation and any change. */
  rate_per_sqft: number;
  rent: number;
  service_charge: number;
  /** Rent and parking plus service charge, before tax. */
  net: number;
  /** Sales tax on the untaxed amount, and the amount including it. */
  sales_tax: number;
  total: number;
  client_share: number;
  firm_share: number;
  /** Every distinct split the invoice's months were divided on — two where
   *  the period straddles a renegotiation. */
  client_share_pcts: number[];
  months: RentMonth[];
  due: boolean;
}

/**
 * GET /api/property/leases/{id}/rent-schedule — one lease's rent over its
 * whole term.
 *
 * Rent is struck on area by rate, billed in advance at the lease's own
 * frequency, and escalates each anniversary. Only the rent is shared with
 * the client: the service charge reimburses a cost and is billed whole.
 */
export interface RentSchedule {
  lease_id: string;
  property_id: string;
  property_name: string;
  tenant_id: string;
  tenant_name: string;
  start_date: string;
  end_date: string;
  as_of: string;
  terms: RentScheduleTerms;
  invoices: RentInvoiceSchedule[];
  months: RentMonth[];
  total_rent: number;
  total_service_charge: number;
  total_net: number;
  total_sales_tax: number;
  total_gross: number;
  total_client_share: number;
  total_firm_share: number;
  first_invoice_net: number;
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
  entity_id?: string;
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


/* ---------------------------------------------------------------------------
 * Risk, the investment universe and the funds.
 *
 * Mirrors internal/models/risk_and_funds.go and the service views that wrap
 * it. Two risks are assessed separately and by different people — the
 * compliance screening by the Risk & Compliance Officer, the books assessment
 * by the Accountant and Finance Manager — and the overall rating is the worse
 * of the two, never an average.
 * ------------------------------------------------------------------------ */

export type RiskRating = "UNASSESSED" | "LOW" | "MEDIUM" | "HIGH" | "PROHIBITED";

/* ---- The Board risk appetite register ---- */

export type RiskAppetiteStatus = "DRAFT" | "PUBLISHED" | "SUPERSEDED";
export type LimitOperator = "LTE" | "GTE" | "EQ";
export type MeasurementStatus = "WITHIN" | "EARLY_WARNING" | "BREACH";

export interface RiskAppetiteLimit {
  id: string;
  version_id: string;
  category: string;
  /** The code a gate reads, e.g. KYC_COMPLETENESS_MIN. */
  code: string;
  name: string;
  appetite_level?: string;
  kind: "QUANTITATIVE" | "QUALITATIVE" | string;
  operator?: LimitOperator | string;
  value: number | null;
  unit?: string;
  basis?: string;
  early_warning_value: number | null;
  owner_role?: string;
  monitoring_frequency?: string;
  /** True where the platform blocks on this limit rather than only watching. */
  enforced: boolean;
  /** How far the limit may be moved without rewriting the statement. */
  guard_min: number | null;
  guard_max: number | null;
  source_clause?: string;
  notes?: string;
  /** What reads this limit, shown beside the field. */
  used_by?: string;
}

export interface RiskAppetiteVersion {
  id: string;
  version: number;
  status: RiskAppetiteStatus | string;
  overall_appetite?: string;
  effective_from: string | null;
  change_summary?: string;
  /** A version cannot be published without the Board minute and its date. */
  board_approval_ref?: string;
  board_approved_on: string | null;
  document_id?: string | null;
  created_by?: number;
  published_by?: number | null;
  published_at?: string | null;
  supersedes_id?: string | null;
  created_at?: string;
  updated_at?: string;
  limits?: RiskAppetiteLimit[];
}

export interface RiskAppetiteCategory {
  category: string;
  appetite_level: string;
  limits: RiskAppetiteLimit[];
}

export interface RiskAppetiteView extends RiskAppetiteVersion {
  categories: RiskAppetiteCategory[];
}

export interface RiskMeasurement {
  id: string;
  limit_code: string;
  as_of: string;
  measured_value: number;
  status: MeasurementStatus | string;
  /** SYSTEM where the platform measured it, MANUAL where a person did. */
  source?: string;
  captured_by?: number | null;
  note?: string;
  created_at?: string;
}

export interface RiskLimitStatus extends RiskAppetiteLimit {
  measured_value: number | null;
  measured_on?: string;
  status: MeasurementStatus | string;
}

export interface LimitUpdatePayload {
  value?: number | null;
  early_warning_value?: number | null;
  appetite_level?: string;
  monitoring_frequency?: string;
  owner_role?: string;
  notes?: string;
}

export interface PublishRiskAppetitePayload {
  effective_from?: string;
  change_summary?: string;
  board_approval_ref: string;
  board_approved_on: string;
  overall_appetite?: string;
}

/* ---- Compliance risk: the portal screening, recorded here ---- */

export type ScreeningStatus = "IN_PROGRESS" | "COMPLETED" | "FAILED";
export type ScreeningOutcome = "GREEN" | "AMBER" | "RED" | "GREY";
export type ScreeningDecision = "CLEARED" | "ESCALATED" | "DECLINED";
export type ProviderReviewState = "OPEN" | "NEEDS_REVIEW" | "CLOSED";
export type ScreeningState =
  | "NONE"
  | "IN_PROGRESS"
  | "NEEDS_DECISION"
  | "EXPIRING"
  | "EXPIRED"
  | "CURRENT"
  | "BLOCKED"
  | "STALE";

export interface ScreeningSubject {
  id: string;
  screening_record_id: string;
  subject_type: "CLIENT" | "DIRECTOR" | string;
  owner_id?: string | null;
  display_name: string;
  portal_entity_id?: string;
  outcome?: ScreeningOutcome | string;
  score: number;
  hits_sanctions: number;
  hits_pep: number;
  hits_adverse_media: number;
  hits_watchlist: number;
  note?: string;
}

export interface ScreeningEvidence {
  id: string;
  screening_record_id: string;
  kind: "REPORT" | "SCREENSHOT" | string;
  document_id: string;
  document?: OrderDocument;
  label?: string;
  uploaded_by?: number;
  created_at?: string;
}

export interface ScreeningRecord {
  id: string;
  client_id: string;
  provider: "PORTAL" | "ZIGRAM_API" | string;
  status: ScreeningStatus | string;
  portal_project_id?: number | null;
  portal_case_id?: string;
  portal_entity_id?: string;
  screened_on: string | null;
  outcome?: ScreeningOutcome | string;
  score: number;
  provider_review_state?: ProviderReviewState | string;
  summary?: string;
  /** Comma-separated and derived: PEP, SANCTIONS_HIT, PORTAL_REVIEW_OPEN, … */
  flags?: string;
  hits_sanctions: number;
  hits_pep: number;
  hits_adverse_media: number;
  hits_watchlist: number;
  report_document_id?: string | null;
  /** True once the directors changed after the case was run. */
  stale: boolean;
  recorded_by?: number;
  started_at?: string;
  completed_at?: string | null;
  valid_until: string | null;
  decision?: ScreeningDecision | string;
  decided_by?: number | null;
  decided_at?: string | null;
  decision_note?: string;
  superseded_by_id?: string | null;
  risk_appetite_version_id?: string;
  subjects?: ScreeningSubject[];
  evidence?: ScreeningEvidence[];
}

/** What to key into the screening portal, one row per subject. */
export interface ScreeningSubjectSheet {
  subject_id: string;
  subject_type: string;
  entity_name: string;
  /** Organization | Individual, as the portal names them. */
  entity_type: string;
  country: string;
  nationality?: string;
  identification_number?: string;
  registration_number?: string;
  tax_identification_number?: string;
  date_of_birth?: string;
  date_of_incorporation?: string;
  client_reference: string;
}

export interface ScreeningView extends ScreeningRecord {
  client_name: string;
  subject_sheet: ScreeningSubjectSheet[];
  portal_url: string;
}

export interface ScreeningSubjectFinding {
  subject_id: string;
  portal_entity_id?: string;
  /** Red | Amber | Green | Grey, as the portal spells it. */
  status: string;
  score?: number;
  hits_sanctions?: number;
  hits_pep?: number;
  hits_adverse_media?: number;
  hits_watchlist?: number;
  note?: string;
}

export interface ScreeningFindingsPayload {
  portal_project_id?: number | null;
  portal_case_id?: string;
  portal_entity_id?: string;
  screened_on?: string;
  case_status?: string;
  case_score?: number | null;
  composite_application_status?: string;
  subjects?: ScreeningSubjectFinding[];
  summary?: string;
}

export interface ScreeningQueueRow {
  client_id: string;
  client_name: string;
  client_type: string;
  onboarding_source: string;
  onboarding_status: string;
  screening_id?: string;
  status?: ScreeningStatus | string;
  outcome?: ScreeningOutcome | string;
  score: number;
  decision?: ScreeningDecision | string;
  provider_review_state?: string;
  valid_until?: string;
  stale: boolean;
  state: ScreeningState | string;
  compliance_risk_rating: RiskRating | string;
  placement_total: number;
}

/* ---- Financial risk: the books-of-accounts assessment ---- */

export type FinancialStatus = "DRAFT" | "SUBMITTED" | "REVIEWED" | "REJECTED";
export type FinancialResult = "SATISFACTORY" | "QUALIFIED" | "UNSATISFACTORY";
export type FinancialState =
  | "NONE"
  | "DRAFT"
  | "AWAITING_REVIEW"
  | "REJECTED"
  | "EXCEEDED"
  | "EXPIRING"
  | "EXPIRED"
  | "CURRENT"
  | "BLOCKED";

export interface FinancialCheck {
  key: string;
  label: string;
  /** A single critical failure makes the file unsatisfactory. */
  critical: boolean;
  /** Decided from the figures rather than by hand. */
  auto: boolean;
  status: "PASS" | "FAIL" | "NA" | "" | string;
  note?: string;
  evidence_document_id?: string;
}

/** Each ratio against the limit the risk appetite register currently sets. */
export interface FinancialRatios {
  placement_to_turnover: number;
  placement_to_turnover_max: number;
  placement_to_liquid_assets: number;
  placement_to_liquid_assets_max: number;
  debt_to_equity: number;
  debt_to_equity_max: number;
  current_ratio: number;
  current_ratio_min: number;
  turnover_trend_pct: number;
  assessed_capacity: number;
}

export interface FinancialRiskAssessment {
  id: string;
  client_id: string;
  period_from: string | null;
  period_to: string | null;
  placement_amount_ref: number;
  currency?: string;
  turnover: number;
  prior_year_turnover: number;
  net_assets: number;
  liquid_assets: number;
  total_debt: number;
  equity: number;
  current_assets: number;
  current_liabilities: number;
  result?: FinancialResult | string;
  rating: RiskRating | string;
  status: FinancialStatus | string;
  prepared_by?: number;
  submitted_at?: string | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  review_note?: string;
  valid_until: string | null;
  /** True once a placement outgrew the capacity this assessment allowed. */
  exceeded: boolean;
  superseded_by_id?: string | null;
  risk_appetite_version_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FinancialRiskView extends FinancialRiskAssessment {
  client_name: string;
  checks: FinancialCheck[];
  ratios: FinancialRatios;
  reasons: string[];
}

export interface FinancialFiguresPayload {
  turnover?: number | null;
  prior_year_turnover?: number | null;
  net_assets?: number | null;
  liquid_assets?: number | null;
  total_debt?: number | null;
  equity?: number | null;
  current_assets?: number | null;
  current_liabilities?: number | null;
  placement_amount_ref?: number | null;
}

export interface FinancialQueueRow {
  client_id: string;
  client_name: string;
  client_type: string;
  onboarding_source: string;
  assessment_id?: string;
  status?: FinancialStatus | string;
  result?: FinancialResult | string;
  financial_risk_rating: RiskRating | string;
  valid_until?: string;
  assessed_capacity: number;
  placement_total: number;
  exceeded: boolean;
  state: FinancialState | string;
}

/* ---- The portfolio eligibility gate ---- */

export interface EligibilityKyc {
  score: number;
  threshold: number;
  status: string;
  outstanding: string[];
  met: boolean;
}

export interface EligibilityCompliance {
  screening_id?: string;
  outcome?: string;
  score: number;
  decision?: string;
  provider_review_state?: string;
  valid_until?: string;
  stale: boolean;
  rating: RiskRating | string;
  state: ScreeningState | string;
  met: boolean;
}

export interface EligibilityFinancial {
  assessment_id?: string;
  result?: string;
  rating: RiskRating | string;
  valid_until?: string;
  assessed_capacity: number;
  placement: number;
  exceeded: boolean;
  required: boolean;
  state: FinancialState | string;
  met: boolean;
}

export interface Eligibility {
  client_id: string;
  client_name: string;
  client_type: string;
  onboarding_source: string;
  onboarding_status: string;
  eligible: boolean;
  state: string;
  reason?: string;
  code?: string;
  /**
   * True for a historical client: the rows are shown for information but
   * nothing is enforced, because KYC was never a requirement for them.
   */
  advisory: boolean;
  kyc: EligibilityKyc;
  compliance: EligibilityCompliance;
  financial: EligibilityFinancial;
  overall_risk_rating: RiskRating | string;
  kyc_exception?: KycException | null;
  risk_appetite_version_id: string;
}

export type KycExceptionStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export interface KycException {
  id: string;
  client_id: string;
  kind: string;
  kyc_score_at_request: number;
  justification: string;
  risk_accepted: boolean;
  status: KycExceptionStatus | string;
  requested_by?: number;
  requested_at?: string;
  approved_by?: number | null;
  approved_at?: string | null;
  acknowledged_by?: number | null;
  acknowledged_at?: string | null;
  expires_at: string | null;
  rejection_reason?: string;
  created_at?: string;
}

/* ---- The investment universe and the IPS register ---- */

export interface AssetClass {
  id: string;
  code: string;
  name: string;
  description?: string;
  shariah_note?: string;
  min_allocation_pct: number;
  max_allocation_pct: number;
  strategic_target_pct: number;
  /** Takes the remainder of a partial allocation. */
  is_cash_like: boolean;
  active: boolean;
  sort_order: number;
  created_by?: number;
  created_at?: string;
  updated_at?: string;
  /** Every approved order tagged with this class, book-wide, converted to KES. */
  amount_kes: number;
}

/**
 * One asset class's default client/firm split from a given month onward.
 * Never edited in place — a change is a new row, proposed by one user and
 * approved by another, so a placement already captured keeps reading
 * whatever split applied when it started.
 */
export interface AssetClassProfitShare {
  id: string;
  asset_class: string;
  client_share_pct: number;
  /** "YYYY-MM" — the first month this split applies to. */
  effective_from: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  notes?: string;
  proposed_by_user_id: number;
  proposed_by_name: string;
  proposed_at: string;
  approved_by_user_id?: number | null;
  approved_by_name?: string;
  approved_at?: string | null;
  rejected_by_user_id?: number | null;
  rejected_by_name?: string;
  rejected_at?: string | null;
  rejection_reason?: string;
  created_at: string;
}

/** Whether the bands admit an allocation that reaches exactly 100%. */
export interface AssetClassFeasibility {
  sum_min: number;
  sum_target: number;
  sum_max: number;
  feasible: boolean;
  warning?: string;
  error?: string;
}

/**
 * One segment of the investment universe that is not a class on the
 * asset-class register. Cash Control is the one today: it is the account the
 * classes draw their cash from rather than a class a portfolio may hold, so
 * it carries no allocation band and takes no part in the 100% feasibility
 * arithmetic — which is exactly why it cannot simply be seeded as a class.
 */
export interface UniverseSegment {
  /** The segment's stable address, unchanged by a rename. */
  key: string;
  name: string;
  description: string;
  /** Where the segment's own detail is read from. */
  endpoint: string;
}

/** GET /api/asset-classes returns the universe with its feasibility. */
export interface AssetClassRegister {
  asset_classes: AssetClass[];
  feasibility: AssetClassFeasibility;
  /** The universe's non-class segments, listed after the register's own
   *  classes. Returned here so nothing keeps a hardcoded copy of the list. */
  segments?: UniverseSegment[];
}

export interface AssetClassPayload {
  code?: string;
  name?: string;
  description?: string;
  shariah_note?: string;
  min_allocation_pct?: number;
  max_allocation_pct?: number;
  strategic_target_pct?: number;
  is_cash_like?: boolean;
  active?: boolean;
  sort_order?: number;
}

export type IPSStatus = "DRAFT" | "PUBLISHED" | "RETIRED";

export interface IPSAllocationRule {
  id: string;
  ips_document_id: string;
  asset_class_id: string;
  asset_class?: AssetClass;
  min_allocation_pct: number;
  max_allocation_pct: number;
  strategic_target_pct: number;
}

export interface IPSDocument {
  id: string;
  /** FIRM bands the whole investment universe; FUND bands one fund. */
  scope: "FIRM" | "FUND" | "PORTFOLIO" | string;
  portfolio_id?: string | null;
  fund_id?: string | null;
  title: string;
  version: number;
  status: IPSStatus | string;
  effective_from: string | null;
  change_summary?: string;
  document_id?: string | null;
  document?: OrderDocument;
  preview_document_id?: string | null;
  sha256?: string;
  uploaded_by?: number;
  published_by?: number | null;
  published_at?: string | null;
  supersedes_id?: string | null;
  created_at?: string;
  rules?: IPSAllocationRule[];
}

export interface IPSRulePayload {
  asset_class_code: string;
  min_allocation_pct: number;
  max_allocation_pct: number;
  strategic_target_pct: number;
}

/** The bands a fund is permitted, which take the same shape as an IPS rule. */
export type FundClassPayload = IPSRulePayload;

/* ---- Allocations ---- */

export interface AllocationLineInput {
  asset_class_code: string;
  pct: number;
}

export interface AllocationPayload {
  lines: AllocationLineInput[];
  /** Leaves money uninvested, so a second person signs it off. */
  is_partial?: boolean;
  justification?: string;
  effective_from?: string;
}

export interface AllocationViolation {
  line: number;
  asset_class_code?: string;
  rule: "MIN" | "MAX" | "SUM" | "DUPLICATE" | "UNKNOWN_CLASS" | string;
  limit: number;
  actual: number;
  message: string;
}

export interface PortfolioAllocation {
  id: string;
  allocation_version_id?: string;
  asset_class_id: string;
  asset_class?: AssetClass;
  target_pct: number;
  amount: number;
  /** The band this line was judged against, copied in so history stands. */
  rule_min: number;
  rule_max: number;
  rule_target: number;
  created_at?: string;
}

export interface PortfolioAllocationVersion {
  id: string;
  portfolio_id: string;
  version: number;
  status: string;
  is_partial: boolean;
  justification?: string;
  total_pct: number;
  /** Breaches recorded rather than refused, as on a legacy capture. */
  warnings?: string;
  effective_from: string | null;
  created_by?: number;
  approved_by?: number | null;
  approved_at?: string | null;
  created_at?: string;
  lines?: PortfolioAllocation[];
}

/* ---- Portfolio creation ---- */

export interface NewPortfolioPayload {
  client_id: string;
  name: string;
  mandate_type?: string;
  placement_amount: number;
  currency?: string;
  custodian_id?: string;
  custodian?: string;
  manager_id?: number;
  ips_document_id?: string;
  fund_id?: string;
  /** A legacy capture records what the firm already holds. */
  inception_date?: string;
  legacy_reference?: string;
  assignments?: { user_id: number; role: string }[];
  allocation?: AllocationPayload;
  activate?: boolean;
}

export interface PortfolioResult extends Portfolio {
  client_name: string;
  eligibility: Eligibility | null;
  allocation?: PortfolioAllocationVersion;
  warnings: string[];
}

/* ---- Funds ---- */

export type FundStatus = "DRAFT" | "ACTIVE" | "CLOSED" | string;

export interface Fund {
  id: string;
  code: string;
  name: string;
  fund_type: string;
  base_currency: string;
  status: FundStatus;
  inception_date: string | null;
  custodian_id?: string | null;
  custodian?: string;
  manager_id?: number | null;
  ips_document_id?: string | null;
  shariah_compliant: boolean;
  benchmark?: string;
  /** Carried from the last final valuation. */
  aum: number;
  last_valuation_on: string | null;
  created_by?: number;
  closed_at?: string | null;
  created_at?: string;
  participants: FundClient[];
  asset_classes?: FundAssetClass[];
}

export interface FundPayload {
  code?: string;
  name?: string;
  fund_type?: string;
  base_currency?: string;
  inception_date?: string;
  custodian_id?: string;
  custodian?: string;
  manager_id?: number | null;
  ips_document_id?: string;
  shariah_compliant?: boolean;
  benchmark?: string;
  status?: string;
}

export interface FundClient {
  id: string;
  fund_id: string;
  client_id: string;
  client_name?: string;
  portfolio_id?: string | null;
  units: number;
  /** Share of the fund, recomputed whenever a participant joins or exits. */
  participation_pct: number;
  joined_on: string | null;
  /** A participation is open until this is set; there is no status field. */
  exited_on: string | null;
  notes?: string;
  assigned_by?: number;
}

export interface FundAssetClass {
  id: string;
  fund_id: string;
  asset_class_id: string;
  asset_class?: AssetClass;
  min_allocation_pct: number;
  max_allocation_pct: number;
  strategic_target_pct: number;
  /** Where the band came from: the firm universe, or a policy version. */
  source?: string;
}

/** What a fund holds in a class against the band it is permitted. */
export interface FundClassMixRow {
  asset_class_id: string;
  asset_class_code: string;
  asset_class_name: string;
  market_value: number;
  pct: number;
  min_allocation_pct: number;
  max_allocation_pct: number;
  strategic_target_pct: number;
  within_band: boolean;
}

export interface FundValuation {
  id: string;
  fund_id: string;
  valuation_date: string;
  status: "DRAFT" | "FINAL" | string;
  total_market_value: number;
  total_book_value: number;
  total_accrued_profit: number;
  unsettled_creations_liquidations: number;
  total_assets: number;
  source?: string;
  /** Class bands breached at finalisation, newline separated. */
  warnings?: string;
  prepared_by?: number;
  finalised_by?: number | null;
  finalised_at?: string | null;
}

/**
 * POST /api/funds/{id}/valuations — the draft that was opened, and what came
 * into it from the fund's last finalised position.
 */
export interface StartedValuation extends FundValuation {
  /** Holdings copied in from the last finalised valuation. */
  carried_forward: number;
  /** Holdings not copied because they had matured by the new date. */
  matured_left_out: number;
  /** A draft for the date was already open, so nothing was copied. */
  already_open: boolean;
}

export interface FundView extends Fund {
  participant_count: number;
  class_mix: FundClassMixRow[];
  last_valuation?: FundValuation;
  /** AUM converted from the fund's own base currency to US dollars, live. */
  aum_usd: number;
}

/**
 * One line of the holdings report. A Shariah-compliant holding earns a profit
 * rate, never interest, and the field names say so.
 */
export interface FundHolding {
  id: string;
  fund_valuation_id: string;
  fund_id: string;
  security_code: string;
  security_name: string;
  /** CA, FD, UT, SK, EQ, PR. */
  instrument_type: string;
  asset_class_id: string;
  /** Set where the fund attributes holdings by client rather than pooling. */
  client_id?: string | null;
  client_name?: string;
  region: "DOMESTIC" | "GLOBAL" | string;
  maturity_date: string | null;
  profit_rate_pct: number;
  holding: number;
  market_price: number;
  market_value: number;
  book_value: number;
  accrued_profit: number;
  average_cost: number;
  currency: string;
  exchange_rate: number;
  /** What the statement printed; the report computes its own share too. */
  stated_pct_of_market_value?: number | null;
  counterparty?: string;
  notes?: string;
}

export interface HoldingPayload {
  security_code: string;
  security_name: string;
  instrument_type: string;
  asset_class_code: string;
  /** The participating client this line is held for; blank where pooled. */
  client_id?: string;
  region?: string;
  maturity_date?: string;
  profit_rate_pct?: number;
  holding?: number;
  market_price?: number;
  /**
   * Left out, it is derived from the price or the nominal. Sent as 0 it means
   * the holding is worth nothing, which a written-down asset really is.
   */
  market_value?: number;
  book_value?: number;
  accrued_profit?: number;
  average_cost?: number;
  currency?: string;
  exchange_rate?: number | null;
  /** The share of the fund the statement prints against this line. */
  stated_pct_of_market_value?: number | null;
  counterparty?: string;
  notes?: string;
}

export interface HoldingRow extends FundHolding {
  asset_class_code: string;
  asset_class_name: string;
  market_value_base: number;
  /** Share of the whole fund. */
  pct_of_market_value: number;
  /** Share of its own asset class. */
  pct_by_class: number;
}

export interface HoldingsClassBlock {
  asset_class_code: string;
  asset_class_name: string;
  holdings: HoldingRow[];
  market_value: number;
  book_value: number;
  accrued_profit: number;
  pct_of_total: number;
}

export interface HoldingsRegionBlock {
  region: string;
  classes: HoldingsClassBlock[];
  market_value: number;
  book_value: number;
  accrued_profit: number;
  pct_of_total: number;
}

/** The report as the custodian extract prints it. */
export interface FundHoldingsReport {
  fund_id: string;
  fund_code: string;
  fund_name: string;
  currency: string;
  valuation_id: string;
  valuation_date: string;
  status: string;
  regions: HoldingsRegionBlock[];
  total_market_value: number;
  total_book_value: number;
  total_accrued_profit: number;
  unsettled_creations_liquidations: number;
  total_assets: number;
  warnings: string[];
  generated_at: string;
}

export interface ImportRowResult {
  row: number;
  status: "CREATED" | "ERROR" | string;
  security_code?: string;
  messages?: string[];
}

export interface ImportSummary {
  dry_run: boolean;
  created: number;
  errors: number;
  rows: ImportRowResult[];
}

/* ---- Notifications ---- */

/**
 * One message waiting for the signed-in user. Notifications are addressed to
 * a desk rather than a person, so `role` says which hat it arrived under, and
 * `link` is where the work actually is.
 */
export interface Notification {
  id: string;
  user_id: number;
  role: string;
  kind: "CLIENT_CAPTURED" | "RISK_DECIDED" | "LEGAL_DECIDED" | "RETURNED" | string;
  title: string;
  message: string;
  link: string;
  client_id: string;
  client_name: string;
  actor_id: number | null;
  actor_name: string;
  read_at: string | null;
  /** When the matching email went out, or null if it never did. */
  emailed_at: string | null;
  created_at: string;
}

export interface NotificationList {
  unread: number;
  notifications: Notification[];
}

/**
 * The CMA Risk-Based Capital Adequacy return: SIBK's own corporate financial
 * statements and the three capital-adequacy checks the regulator reads off
 * them — a different ledger from the client/fund investment chart of
 * accounts this app otherwise tracks, which is why a report is a free list
 * of labelled lines rather than a roll-up of the general ledger.
 */
export type CMAReportSection =
  | "INCOME"
  | "EXPENSE"
  | "BELOW_OPERATING"
  | "NON_CURRENT_ASSET"
  | "CURRENT_ASSET"
  | "NON_CURRENT_LIABILITY"
  | "CURRENT_LIABILITY";

/**
 * How a line's amount was arrived at. A SYSTEM line is read fresh from the
 * ledger on every open and every save — the server discards whatever amount
 * is submitted for it and restores the line if it is missing entirely — so
 * it renders read-only. A MANUAL line is the preparer's own to state, same
 * as every line was before the ledger could source any of them. Blank reads
 * as MANUAL — a report saved before this distinction existed.
 */
export type CMALineSource = "SYSTEM" | "MANUAL" | "";

export interface CMAReportLine {
  id: string;
  report_id: string;
  section: CMAReportSection | string;
  label: string;
  amount: number;
  source?: CMALineSource;
  sort_order: number;
}

export interface CMAReport {
  id: string;
  period_end: string;
  prior_period_id?: string | null;
  share_capital: number;
  opening_retained_earnings: number;
  prepared_by_user_id: number;
  prepared_by_name: string;
  prepared_by_title: string;
  approved_by_user_id?: number | null;
  approved_by_name?: string;
  approved_by_title?: string;
  approved_at?: string | null;
  status: "DRAFT" | "APPROVED" | string;
  lines: CMAReportLine[];
  created_at?: string;
  updated_at?: string;
}

export interface CMAReportFigures {
  total_income: number;
  total_expenses: number;
  net_operating_income: number;
  net_income: number;
  total_non_current_assets: number;
  total_current_assets: number;
  total_assets: number;
  retained_earnings: number;
  total_shareholders_funds: number;
  total_non_current_liabilities: number;
  total_current_liabilities: number;
  total_equity_and_liabilities: number;
  balanced: boolean;
  paid_up_capital: number;
  minimum_capital_required: number;
  capital_excess: number;
  minimum_shareholders_funds_required: number;
  shareholders_funds_excess: number;
  liquid_capital: number;
  minimum_liquid_capital_required: number;
  liquid_capital_excess: number;
}

export interface CMAReportView extends CMAReport {
  figures: CMAReportFigures;
  prior?: CMAReport | null;
  prior_figures?: CMAReportFigures | null;
}

/* ---- Model portfolios, drift and rebalancing -----------------------------
   The guide's §3: "Model portfolios, drift per client, rebalancing across
   many portfolios", and its glossary: rebalancing is "trading a portfolio
   back to its target allocation or model".

   A model is a target allocation many mandates follow. A mandate following
   none is measured against its own approved allocation version instead —
   `target_source` says which, since a list mixes the two. */

export type ModelPortfolioStatus = "DRAFT" | "ACTIVE" | "RETIRED";

export interface ModelAllocationLine {
  id: string;
  model_id: string;
  asset_class_id: string;
  asset_class?: AssetClass;
  target_pct: number;
  min_pct: number;
  max_pct: number;
}

export interface ModelPortfolio {
  id: string;
  code: string;
  name: string;
  description: string;
  risk_tolerance: string;
  /** How far a holding may sit from target before the model asks for it back. */
  drift_tolerance_pct: number;
  status: ModelPortfolioStatus;
  created_by_user_id: number;
  approved_by_user_id?: number | null;
  approved_at?: string | null;
  lines?: ModelAllocationLine[];
}

export type DriftTargetSource = "MODEL" | "ALLOCATION" | "NONE";

export interface DriftLine {
  asset_class_id?: string;
  asset_class_name: string;
  target_pct: number;
  actual_pct: number;
  /** Actual less target. Negative is underweight. */
  drift_pct: number;
  min_pct: number;
  max_pct: number;
  outside_band: boolean;
  /** Held, but the target names this class nowhere — so the target is none. */
  off_model: boolean;
  actual_value: number;
  target_value: number;
  /** What would close the gap: positive is a buy. */
  trade_value: number;
}

export interface PortfolioDrift {
  portfolio_id: string;
  portfolio_name: string;
  client_id?: string;
  client_name?: string;
  target_source: DriftTargetSource;
  model_id?: string;
  model_code?: string;
  currency: string;
  total_value: number;
  lines: DriftLine[];
  max_drift_pct: number;
  lines_outside_band: number;
  needs_rebalancing: boolean;
  note?: string;
}

export interface RebalanceLine {
  portfolio_id: string;
  portfolio_name: string;
  client_name?: string;
  asset_class_id?: string;
  asset_class_name: string;
  side: "BUY" | "SELL";
  amount: number;
  currency: string;
  actual_pct: number;
  target_pct: number;
  drift_pct: number;
}

export interface RebalanceSkip {
  portfolio_id: string;
  portfolio_name: string;
  reason: string;
}

export interface RebalanceProposal {
  model_id?: string;
  model_code?: string;
  portfolios_considered: number;
  portfolios_proposed: number;
  currency: string;
  /** These net to nothing when every line is included — rebalancing
   *  reallocates a fixed pot rather than adding to it. */
  total_buy: number;
  total_sell: number;
  lines: RebalanceLine[];
  skipped?: RebalanceSkip[];
}

/* ---- Performance ---------------------------------------------------------
   The guide (§6) requires two returns and says why: time-weighted compares
   the manager against the benchmark because it removes the effect of client
   deposits and withdrawals, money-weighted shows the client's own
   experience. It also requires both formulas be confirmed with the business
   before they are built — which is why every result carries the convention
   it was computed on, for the screen to show rather than hide.

   The three return fields are nullable on purpose: a window that cannot
   carry a return says so, with a reason in `warnings`, rather than
   reporting zero. */

export interface PerformanceSubPeriod {
  from: string;
  to: string;
  opening_value: number;
  closing_value: number;
  net_flow: number;
  return_pct: number;
}

export interface BenchmarkComparison {
  benchmark_id: string;
  benchmark_code: string;
  benchmark_name: string;
  opening_level: number;
  closing_level: number;
  return_pct: number;
  /** Time-weighted return less the benchmark's — measured against TWR, since
   *  the benchmark has no client money in it to remove. */
  excess_pct: number;
}

export interface PortfolioPerformance {
  portfolio_id: string;
  portfolio_name?: string;
  client_id?: string;
  client_name?: string;

  from: string;
  to: string;
  currency: string;

  opening_value: number;
  closing_value: number;
  deposits: number;
  withdrawals: number;
  net_flows: number;
  gain_loss: number;

  /** Null where the window cannot carry the figure — never silently zero. */
  twr_pct: number | null;
  twr_annualised_pct: number | null;
  mwr_pct: number | null;

  benchmark?: BenchmarkComparison;
  sub_periods: PerformanceSubPeriod[];

  valuation_points: number;
  draft_points: number;

  twr_basis: string;
  mwr_basis: string;
  warnings: string[];
}

/* ---- The suitability matrix ---------------------------------------------
   Conduct of Business reg 4 asks that suitability be checked and documented
   for each discretionary transaction, and the guide (§6) asks that the rules
   behind it be held as data rather than code. This is that data: one cell
   per risk tolerance and instrument type, saying whether a client of that
   tolerance may be sold that kind of instrument at all.

   Read by every pre-trade check — see services/pre_trade.go, which is what
   actually enforces a cell. */

export type SuitabilityOutcome = "PASS" | "WARN" | "BLOCK";

export interface SuitabilityRule {
  /** "Conservative", "Moderate", "Aggressive" — as the client file spells it. */
  risk_tolerance: string;
  /** CA/FD/UT/SK/EQ/PR, the same abbreviations the security master uses. */
  instrument_type: string;
  outcome: SuitabilityOutcome;
  notes: string;
  updated_by_name: string;
  updated_at: string;
}

/* ---- Contract notes and settlements -------------------------------------
   Conduct of Business reg 14: a contract note confirms an executed trade to
   the client and must not be issued later than the end of the next trading
   day. Both dates on a note come off the business calendar — the deadline
   from the next trading day, the settlement date from the asset class's own
   cycle — so neither is a date this screen works out for itself. */

export type ContractNoteStatus = "DRAFT" | "ISSUED" | "DELIVERED" | "FAILED";
export type ContractNoteDeliveryMethod = "EMAIL" | "PORTAL" | "POST" | "HAND";

export interface ContractNote {
  id: string;
  reference: string;
  order_id: string;
  order_number: string;
  portfolio_id: string;
  client_id: string;

  instrument_id: string;
  asset_class: string;
  side: string;
  amount: number;
  currency: string;
  price_rate: number;
  counterparty: string;

  trade_date: string;
  /** Reg 14's deadline: the end of the next trading day after the trade. */
  due_date: string;
  settlement_date: string;
  /** No settlement rule was on file, so the trade was treated as same-day. */
  settlement_assumed: boolean;

  status: ContractNoteStatus;

  issued_at?: string | null;
  issued_by_user_id?: number | null;

  delivered_at?: string | null;
  delivered_by_user_id?: number | null;
  delivery_method?: ContractNoteDeliveryMethod | string;
  delivery_to?: string;
  delivery_reference?: string;
  delivery_note?: string;
}

export interface ContractNoteLine extends ContractNote {
  portfolio_name?: string;
  client_name?: string;
  issued_by_name?: string;
  /** Issued after the deadline, or not issued and the deadline already past. */
  late: boolean;
  /** Still to be issued, with the deadline falling today. */
  due_today: boolean;
}

export interface SettlementsView {
  from: string;
  to: string;
  total: number;
  awaiting_issue: number;
  awaiting_delivery: number;
  late: number;
  pending_settlement: number;
  lines: ContractNoteLine[];
}

export interface ContractNoteUnraisable {
  order_id: string;
  order_number: string;
  reason: string;
}

export interface ContractNoteGenerationResult {
  as_of: string;
  raised: number;
  skipped: number;
  unraisable?: ContractNoteUnraisable[];
}

/* ---- The CMA returns calendar -------------------------------------------
   Licensing Regulations 2025 reg 40: when each of the six returns it lists
   is due, who owns it, and whether it has gone. Capital Adequacy is the one
   return type this system files in full — see CMAReport above, which an
   obligation of this type links to by cma_report_id. The other five are
   tracked as an obligation only: owed, by when, by whom. */

export type CMAReturnFrequency = "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "ANNUAL";

export interface CMAReturnType {
  code: string;
  name: string;
  frequency: CMAReturnFrequency;
  due_days?: number;
  due_months?: number;
  linked_report?: string;
  active: boolean;
  sort_order: number;
}

export type CMAReturnStatus = "NOT_STARTED" | "IN_PROGRESS" | "PREPARED" | "SUBMITTED";

export interface CMAReturnLine {
  id: string;
  return_type_code: string;
  return_type_name: string;
  frequency: CMAReturnFrequency;
  period_label: string;
  period_end: string;
  due_date: string;
  status: CMAReturnStatus;

  owner_user_id?: number;
  owner_name?: string;

  cma_report_id?: string;

  submitted_at?: string;
  submitted_by_name?: string;
  submission_reference?: string;

  signed_off_at?: string;
  signed_off_by_name?: string;

  /** Past its due date with no SUBMITTED status. */
  overdue: boolean;
}

export interface CMAReturnsCalendar {
  from: string;
  to: string;
  total: number;
  overdue: number;
  upcoming: number;
  lines: CMAReturnLine[];
}

export interface CMACalendarRebuildResult {
  created: number;
  linked: number;
}

/* ---- Governance registers ---------------------------------------------
   Complaints (Conduct of Business reg 16) and conflicts of interest
   (reg 12). Both carry fields the server works out on every read — how long
   a file has been open, whether it is behind on an obligation — so the
   screens never recompute a date the backend already decided. */

export type ComplaintChannel =
  | "EMAIL"
  | "PHONE"
  | "LETTER"
  | "IN_PERSON"
  | "REGULATOR"
  | "OTHER";

export type ComplaintCategory =
  | "SERVICE"
  | "FEES"
  | "PERFORMANCE"
  | "STATEMENT"
  | "UNAUTHORISED_TRANSACTION"
  | "DATA_PRIVACY"
  | "MISSELLING"
  | "STAFF_CONDUCT"
  | "OTHER";

export type ComplaintStatus =
  | "OPEN"
  | "INVESTIGATING"
  | "AWAITING_COMPLAINANT"
  | "RESOLVED"
  | "CLOSED"
  | "WITHDRAWN";

export type GovernanceSeverity = "LOW" | "MEDIUM" | "HIGH" | "MATERIAL";

export interface ComplaintUpdate {
  id: string;
  complaint_id: string;
  update_type: string;
  note: string;
  sent_to_complainant: boolean;
  sent_on?: string | null;
  channel?: string;
  recorded_by_user_id: number;
  recorded_by_name: string;
  created_at: string;
}

export interface Complaint {
  id: string;
  reference: string;
  client_id?: string | null;
  client_name?: string;
  complainant_name: string;
  complainant_email?: string;
  complainant_phone?: string;
  channel: ComplaintChannel | string;
  category: ComplaintCategory | string;
  severity: GovernanceSeverity | string;
  summary: string;
  portfolio_id?: string | null;
  transaction_id?: string | null;
  order_id?: string | null;
  received_on: string;
  acknowledged_on?: string | null;
  owner_user_id: number;
  owner_name: string;
  status: ComplaintStatus | string;
  next_update_due?: string | null;
  outcome?: string;
  outcome_sent_on?: string | null;
  resolved_on?: string | null;
  closed_by_user_id?: number | null;
  closed_at?: string | null;
  escalation_due_at?: string | null;
  escalated_at?: string | null;
  escalated_by_user_id?: number | null;
  escalation_note?: string;
  notifiable_breach: boolean;
  created_by_user_id: number;
  created_at: string;
  updated_at: string;
  updates?: ComplaintUpdate[];

  /** Worked out by the server on every read — see services/complaints.go. */
  days_open: number;
  update_overdue: boolean;
  days_to_next_update: number;
  /** Past the reg 16 threshold and not yet reported to the CMA. */
  escalation_due: boolean;
  hours_to_escalate: number;
  open: boolean;
}

export interface ComplaintsOverview {
  total: number;
  open: number;
  resolved: number;
  closed: number;
  updates_overdue: number;
  awaiting_cma_report: number;
  reported_to_cma: number;
  update_interval_days: number;
  escalation_days: number;
  notify_hours: number;
}

export type ConflictCategory =
  | "RELATED_PARTY"
  | "PERSONAL_INTEREST"
  | "GIFT_HOSPITALITY"
  | "OUTSIDE_BUSINESS"
  | "CROSS_CLIENT"
  | "REMUNERATION"
  | "DIRECTORSHIP"
  | "OTHER";

export type ConflictPartyType =
  | "STAFF"
  | "DIRECTOR"
  | "CLIENT"
  | "COUNTERPARTY"
  | "RELATED_COMPANY";

export type ConflictStatus = "IDENTIFIED" | "MITIGATED" | "DISCLOSED" | "CLOSED";

export interface ConflictOfInterest {
  id: string;
  reference: string;
  title: string;
  description: string;
  category: ConflictCategory | string;
  severity: GovernanceSeverity | string;
  party_type: ConflictPartyType | string;
  party_name: string;
  staff_user_id?: number | null;
  client_id?: string | null;
  portfolio_id?: string | null;
  counterparty?: string;
  identified_on: string;
  identified_by_user_id: number;
  identified_by_name: string;
  status: ConflictStatus | string;
  mitigation_measure?: string;
  mitigated_on?: string | null;
  disclosed_to?: string;
  disclosed_on?: string | null;
  disclosure_method?: string;
  disclosure_note?: string;
  reviewed_by_user_id?: number | null;
  reviewed_by_name?: string;
  reviewed_at?: string | null;
  review_note?: string;
  review_due?: string | null;
  closed_on?: string | null;
  closure_note?: string;
  closed_by_user_id?: number | null;
  created_at: string;
  updated_at: string;

  /** Which of reg 12's three requirements this entry has actually met. */
  mitigated: boolean;
  disclosed: boolean;
  open: boolean;
  review_overdue: boolean;
  days_to_review: number;
  days_on_file: number;
}

export interface ConflictsOverview {
  total: number;
  identified: number;
  mitigated: number;
  disclosed: number;
  closed: number;
  awaiting_mitigation: number;
  awaiting_disclosure: number;
  reviews_overdue: number;
  review_interval_days: number;
}

/* ---- Security master and business calendar -----------------------------
   Phase 1 of docs/PHASE_3_4_SPEC.md. The master answers what an instrument
   is, who issued it, what it pays and whether it may be traded — the thing
   docs/GAP_ANALYSIS.md §3.1 named as blocking every other gap. */

export type UniverseStatus = "PENDING" | "APPROVED" | "SUSPENDED" | "RETIRED";
export type ShariahStatus = "APPROVED" | "UNDER_REVIEW" | "EXCLUDED";
export type InstrumentType = "CA" | "FD" | "UT" | "SK" | "EQ" | "PR";
export type PriceQuotation = "UNIT" | "PCT_PAR" | "YIELD";
export type IFRSClassification = "FVTPL" | "FVOCI" | "AMORTISED_COST";
export type DayCountConvention = "ACT_365" | "ACT_360" | "D30_360" | "ACT_ACT";

export interface Issuer {
  id: string;
  name: string;
  lei?: string;
  country_code: string;
  sector?: string;
  /** Input to the Licensing Regs 2025 reg 39 cap: 10% of AUM in a related company. */
  is_related_party: boolean;
  related_party_note?: string;
  active: boolean;
  created_by_user_id?: number;
  created_at: string;
  updated_at: string;
  /** How much of the master this issuer stands behind. */
  securities?: number;
}

export interface Security {
  id: string;
  code: string;
  isin?: string | null;
  name: string;
  issuer_id: string;
  issuer?: Issuer | null;
  asset_class_id: string;
  asset_class_code: string;
  asset_class?: { id: string; code: string; name: string } | null;
  instrument_type: InstrumentType | string;
  market_code: string;
  currency: string;

  face_value?: number | null;
  profit_rate_pct?: number | null;
  distribution_frequency?: number | null;
  first_distribution_date?: string | null;
  last_distribution_date?: string | null;
  maturity_date?: string | null;
  day_count_convention?: string;
  withholding_rate_pct: number;

  price_quotation: PriceQuotation | string;
  ifrs_classification: IFRSClassification | string;

  shariah_status: ShariahStatus | string;
  shariah_note?: string;

  universe_status: UniverseStatus | string;
  approved_by_user_id?: number | null;
  approved_by_name?: string;
  approved_at?: string | null;
  status_note?: string;
  created_by_user_id?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;

  /** Worked out by the server: both gates passed, and the cycle in force. */
  tradeable: boolean;
  settlement_days: number;
  settlement_note?: string;
  days_to_maturity?: number | null;
}

export interface HolidayDate {
  calendar_code: string;
  holiday_date: string;
  description: string;
  gazetted: boolean;
  created_at?: string;
}

export interface SettlementRule {
  id: string;
  asset_class_code: string;
  market_code: string;
  settlement_days: number;
  calendar_code: string;
  effective_from: string;
  effective_to?: string | null;
  notes?: string;
}

export interface BusinessCalendar {
  code: string;
  name: string;
  timezone: string;
  /** Bitmask over time.Weekday: bit 0 Sunday to bit 6 Saturday. 65 = Sat+Sun. */
  weekend_mask: number;
  active: boolean;
  holidays?: HolidayDate[];
  settlement_rules: SettlementRule[];
}

export interface SettlementCycle {
  asset_class_code: string;
  market_code: string;
  settlement_days: number;
  calendar_code: string;
  trade_date: string;
  settlement_date: string;
  rule_id?: string;
  /** True when no cycle is configured for the class, so it settles same-day. */
  assumed: boolean;
}

/* ---- The client-portfolio ledger ---------------------------------------
   Positions and cash are derived from posted entries, never stored beside
   them — so nothing here is a balance somebody has to keep in step. Money
   arrives as decimal strings, because a JSON number is a float as soon as a
   browser parses it. */

export type PositionBasis = "TRADE_DATE" | "SETTLEMENT_DATE";

export interface DerivedPosition {
  portfolio_id: string;
  security_id: string;
  security_code?: string;
  security_name?: string;
  asset_class_code?: string;
  currency?: string;
  as_of: string;
  basis: PositionBasis | string;
  quantity: string;
  cost_base: string;
  average_cost: string;
  realised_pnl: string;
  /** How many ledger lines the figure was replayed from. */
  lines: number;
}

export interface LedgerCashPosition {
  currency: string;
  settled_cash: string;
  /** Trades done but not yet settled: money that has not moved. */
  unsettled_receivable: string;
  unsettled_payable: string;
  projected_cash: string;
}

export interface TrialBalanceAccount {
  account_code: string;
  account_name: string;
  account_role: string;
  debits: string;
  credits: string;
  net: string;
}

export interface LedgerTrialBalance {
  portfolio_id?: string;
  as_of: string;
  accounts: TrialBalanceAccount[];
  total_debits: string;
  total_credits: string;
  difference: string;
  balanced: boolean;
}

/* ---- Client cash flows (CoB reg 26) ------------------------------------ */

export type CashFlowDirection = "DEPOSIT" | "WITHDRAWAL";

export type CashFlowSource =
  | "SALARY"
  | "BUSINESS_INCOME"
  | "INVESTMENT_INCOME"
  | "INHERITANCE_GIFT"
  | "SHAREHOLDERS_FUNDS"
  | "LOAN_BORROWING"
  | "ASSET_DISPOSAL"
  | "PENSION_CONTRIBUTION"
  | "OTHER";

export type CashFlowAMLOutcome = "CLEARED" | "ESCALATED" | "BLOCKED";

export interface ClientCashFlow {
  id: string;
  reference: string;
  portfolio_id: string;
  client_id?: string | null;
  direction: CashFlowDirection | string;
  currency: string;
  amount: string;
  value_date: string;
  /** The segregated trust account the money moved through — regs 28 to 30. */
  cash_account_id?: string | null;
  bank_reference?: string;
  source_of_funds_category: CashFlowSource | string;
  source_of_funds_description: string;
  source_document_id?: string | null;
  aml_outcome: CashFlowAMLOutcome | string;
  aml_risk_level?: string;
  aml_note?: string;
  draft_id?: string | null;
  created_by_user_id: number;
  created_by_name: string;
  created_at: string;
  updated_at: string;

  /** Added by the server on read. */
  portfolio_name?: string;
  client_name?: string;
  /** Names the trust account without ever carrying the full number. */
  cash_account_label?: string;
  draft_state?: string;
  ledger_reference?: string;
  ledger_transaction_id?: string;
  posted: boolean;
}

/* ---- Trust accounts (CoB regs 28 to 30) -------------------------------- */

export type CashAccountKind = "TRUST" | "CUSTODY" | "SETTLEMENT";

/**
 * One bank account a portfolio's cash moves through.
 *
 * There is no account_number field, and that is deliberate: the server never
 * serialises it. `last4` is what screens show, and the full number comes only
 * from the reveal endpoint, which needs its own permission and writes an
 * audit entry for every read.
 */
export interface PortfolioCashAccount {
  id: string;
  portfolio_id: string;
  currency: string;
  account_kind: CashAccountKind | string;
  bank_name: string;
  account_name: string;
  last4: string;
  swift_bic_code?: string;
  custodian_id?: string | null;
  is_segregated_trust: boolean;
  is_primary: boolean;
  opened_on: string;
  closed_on?: string | null;
  notes?: string;
  created_by_user_id?: number;
  created_at: string;
  updated_at: string;

  custodian_name?: string;
  open: boolean;
  cash_flows: number;
}

/* ---- The price master ---------------------------------------------------
 * What each security was worth on each date, and where that figure came
 * from. Prices cross the wire as decimal strings for the same reason money
 * does: a JSON number is a float the moment the browser parses it.
 */

export type PriceStatus = "ACTIVE" | "SUPERSEDED";

export type PriceType = "CLOSE" | "MID" | "CLEAN" | "DIRTY" | "NAV" | "VALUATION";

export type PriceSource =
  | "FEED_NSE"
  | "FEED_CBK"
  | "CUSTODIAN"
  | "COUNTERPARTY"
  | "MANUAL_OVERRIDE"
  | "MODEL"
  | "INDEPENDENT_VALUER";

/**
 * One security's value on one date from one source.
 *
 * A price is never overwritten. Correcting one supersedes it — the old row
 * stays, flagged, pointing at its replacement — so a valuation signed off
 * last month can still be shown the figure it was actually struck on.
 */
export interface Price {
  id: string;
  security_id: string;
  price_date: string;
  price_type: PriceType | string;
  price: string;
  currency: string;
  source: PriceSource | string;
  source_reference?: string;
  status: PriceStatus | string;
  superseded_by_price_id?: string | null;
  /** Set when the figure came from an approved override. */
  override_request_id?: string | null;
  ingested_by_user_id?: number | null;
  ingested_at: string;
}

/** A price with how old it is and whether that is acceptable for its class. */
export interface PriceView extends Price {
  security_code?: string;
  asset_class_code?: string;
  /** Business days, not calendar days: a Friday price is one day old on Monday. */
  age_business_days: number;
  stale: boolean;
  severity?: "HARD" | "SOFT" | string;
  /** True when the figure is standing in for a date it was not struck on. */
  carried_forward: boolean;
}

/**
 * How old a price may be, per asset class.
 *
 * HARD means a valuation cannot be signed off on a price this old; SOFT means
 * it is reported and the reader decides. Both the window and the severity are
 * the firm's to set, which is why they are rows rather than constants.
 */
export interface PriceStalenessRule {
  asset_class_code: string;
  max_age_business_days: number;
  severity: "HARD" | "SOFT" | string;
  /** False where an instrument is valued on a schedule rather than a price. */
  carry_forward_allowed: boolean;
  notes?: string;
  updated_at?: string;
}

export type PriceOverrideState = "PENDING" | "APPROVED" | "REJECTED";

export type PriceOverrideReason =
  | "NO_FEED"
  | "STALE_FEED"
  | "FEED_ERROR"
  | "CORPORATE_ACTION_ADJUSTMENT"
  | "ILLIQUID"
  | "VALUER_REPORT";

/**
 * Somebody asking for a price to be set by hand.
 *
 * Not a ledger entry: an override changes an input, and the valuation that
 * reads it is what moves money. The authority record is this row, and the
 * approval is written to the audit trail as PRICE_OVERRIDE_APPROVAL. The
 * approver is never the requester.
 */
export interface PriceOverrideRequest {
  id: string;
  security_id: string;
  price_date: string;
  price_type: PriceType | string;
  previous_price?: string | null;
  previous_price_id?: string | null;
  proposed_price: string;
  currency: string;
  reason_code: PriceOverrideReason | string;
  reason: string;
  evidence_document_id?: string | null;
  state: PriceOverrideState | string;
  resulting_price_id?: string | null;
  requested_by_user_id: number;
  requested_by_name?: string;
  decided_by_user_id?: number | null;
  decided_by_name?: string;
  decided_at?: string | null;
  decision_note?: string;
  created_at: string;
  updated_at: string;
}

/** One holding the book cannot value on an acceptable price. */
export interface PriceException {
  portfolio_id: string;
  security_id: string;
  security_code: string;
  asset_class_code: string;
  kind: "STALE" | "MISSING" | string;
  severity: "HARD" | "SOFT" | string;
  age_business_days?: number;
  last_price_date?: string;
  detail: string;
}

/** The morning report: what a valuation run would be unable to price. */
export interface PriceExceptionReport {
  as_of: string;
  ran_at: string;
  holdings: number;
  priced: number;
  stale: number;
  missing: number;
  /** Exceptions whose class is HARD, which a day close cannot pass. */
  hard_blocks: number;
  exceptions: PriceException[];
}

/** One row's outcome from a load, so a bad line does not fail the file. */
export interface PriceIngestResult {
  security_code: string;
  price_date: string;
  price_type: string;
  accepted: boolean;
  superseded: boolean;
  unchanged: boolean;
  price_id?: string;
  problem?: string;
}

export interface PriceIngestReport {
  ran_at: string;
  submitted: number;
  accepted: number;
  superseded: number;
  unchanged: number;
  rejected: number;
  results: PriceIngestResult[];
}

/** A layout a delimited price file can be loaded as. */
export interface PriceFeedLayout {
  layout: string;
  source: string;
  price_type: string;
  code_column: string;
  price_column: string;
  /** "true" when the file carries no date of its own. */
  needs_price_date: string;
}

/**
 * An index a portfolio's performance is measured against.
 *
 * Captured from now rather than when the performance reporting is built: a
 * benchmark is only useful as a series, and a level nobody recorded on the
 * day cannot be recovered later.
 */
export interface Benchmark {
  id: string;
  code: string;
  name: string;
  currency: string;
  notes?: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BenchmarkLevel {
  benchmark_id: string;
  level_date: string;
  level: string;
  source: string;
  ingested_at: string;
}

/**
 * The rate a valuation on a past date must convert at.
 *
 * Distinct from the live rates on /fx/rates: re-running last quarter's
 * valuation at today's rate would move a figure that has already been
 * reported.
 */
export interface DatedRate {
  currency: string;
  rate_date: string;
  as_of: string;
  kes_per_unit: string;
  source: string;
  age_days: number;
  stale: boolean;
}

/* ---- Valuation ----------------------------------------------------------
 * One portfolio's NAV on one date, and every input it was worked out from.
 *
 * Distinct from ValuationResult, which is the firm's own control totals. A
 * valuation is never edited: a re-run supersedes it, so the figure a client
 * statement was printed from stays readable.
 */

export type PortfolioValuationStatus = "DRAFT" | "FINAL" | "SUPERSEDED";

export interface PortfolioValuationLine {
  valuation_id: string;
  security_id: string;
  security_code: string;
  asset_class_code: string;
  quantity: string;
  /** Null where nothing could be priced — an exception the header counts. */
  price_id?: string | null;
  market_price: string;
  price_date?: string | null;
  /** Business days, not calendar days. */
  price_age_days: number;
  price_stale: boolean;
  /** UNIT multiplies the quantity; PCT_PAR is a percentage of nominal. */
  quotation: string;
  market_value: string;
  accrued_profit: string;
  currency: string;
  fx_rate: string;
  fx_rate_date?: string | null;
  market_value_base: string;
  cost_base: string;
  unrealised_pnl: string;
}

export interface PortfolioValuation {
  id: string;
  portfolio_id: string;
  as_of: string;
  base_currency: string;
  status: PortfolioValuationStatus | string;

  settled_cash: string;
  unsettled_receivable: string;
  unsettled_payable: string;
  investments_market_value: string;
  /** Added from the ledger's own accrual, because a clean price excludes it. */
  accrued_profit: string;
  /** Earned and not yet invoiced. The NAV is after it. */
  accrued_fees: string;
  other_assets: string;
  other_liabilities: string;
  net_asset_value: string;

  /** Only where the mandate is invested through a fund that issues units. */
  units_in_issue?: string | null;
  nav_per_unit?: string | null;

  price_exception_count: number;
  /** Exceptions on a class whose rule is hard. A NAV with any cannot be
   *  signed off. */
  hard_price_exceptions: number;

  engine_version: string;
  /** Equal hashes mean equal NAVs; a changed hash is how a re-run says
   *  something underneath moved. */
  inputs_sha256: string;

  revaluation_transaction_id?: string | null;
  superseded_by_valuation_id?: string | null;

  computed_at: string;
  computed_by_user_id?: number | null;
  finalised_by_user_id?: number | null;
  finalised_by_name?: string;
  finalised_at?: string | null;

  lines?: PortfolioValuationLine[];
}

export interface ValuationRunResult {
  portfolio_id: string;
  portfolio_name?: string;
  valuation_id?: string;
  net_asset_value?: string;
  nav_per_unit?: string;
  holdings: number;
  price_exceptions: number;
  hard_price_exceptions: number;
  /** The inputs hash matched what was already on file, so nothing was
   *  written — the idempotency a nightly run depends on. */
  unchanged: boolean;
  revaluation_posted: boolean;
  revaluation_delta?: string;
  problem?: string;
}

export interface ValuationRunReport {
  as_of: string;
  ran_at: string;
  dry_run: boolean;
  portfolios: number;
  valued: number;
  failed: number;
  unchanged: number;
  results: ValuationRunResult[];
}

/* ---- Fees --------------------------------------------------------------- */

export interface MandateFeeTier {
  fee_terms_id: string;
  tier_no: number;
  lower_bound: string;
  /** Null on the top band, which has no ceiling. */
  upper_bound?: string | null;
  rate_bps: number;
}

/**
 * One fee schedule, in force over a period.
 *
 * Never edited. Changing a fee closes the current row and opens a new one,
 * because a fee charged last month was charged under the terms in force then.
 */
export interface MandateFeeTerms {
  id: string;
  scope: "FIRM" | "FUND" | "PORTFOLIO" | string;
  portfolio_id?: string | null;
  fund_id?: string | null;
  fee_type: "MANAGEMENT" | "PERFORMANCE" | "ADMIN" | string;
  fee_base: "CLOSING_NAV" | "AVERAGE_DAILY_NAV" | "COMMITTED_CAPITAL" | string;
  /** Basis points a year: 125 bps is 1.25%. */
  annual_rate_bps?: number | null;
  day_count_convention: string;
  accrual_frequency: string;
  invoice_frequency: string;
  hurdle_rate_bps?: number | null;
  high_water_mark: boolean;
  effective_from: string;
  effective_to?: string | null;
  notes?: string;
  created_by_user_id?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
  tiers?: MandateFeeTier[];
}

/** How far a portfolio's fee has been accrued, and on what terms. */
export interface FeeAccrualState {
  portfolio_id: string;
  fee_type: string;
  period_start: string;
  period_end: string;
  currency: string;
  accrued_to: string;
  /** What has actually been posted, which the next delta is measured against. */
  cumulative_posted: string;
  cumulative_exact: string;
  fee_terms_id: string;
  annual_rate_bps: number;
  convention: string;
  fee_base: string;
  updated_at: string;
}

export interface FeeAccrualResult {
  portfolio_id: string;
  portfolio_name?: string;
  fee_type: string;
  period_start: string;
  period_end: string;
  accrued_from: string;
  accrued_to: string;
  days: number;
  annual_rate_bps: number;
  day_count_convention: string;
  fee_base: string;
  /** The base the last day was charged on, so the arithmetic can be checked
   *  against the valuation. */
  last_base: string;
  cumulative: string;
  delta: string;
  reference?: string;
  problem?: string;
}

export interface FeeAccrualRunReport {
  as_of: string;
  committed: boolean;
  ran_at: string;
  portfolios: number;
  posted: number;
  nothing_to_accrue: number;
  skipped: number;
  accruals: FeeAccrualResult[];
}

/* ---- The day close ------------------------------------------------------
 * What makes a day's figures final. A lock is earned: ten gates are
 * evaluated and recorded, and a hard failure refuses it with the list of what
 * to fix. Every attempt is kept.
 */

export type DayLockStatus = "OPEN" | "PREFLIGHT_FAILED" | "LOCKED" | "REOPENED";

export interface DayLock {
  business_date: string;
  status: DayLockStatus | string;
  attempts: number;
  preflight_at?: string | null;
  locked_by_user_id?: number | null;
  locked_by_name?: string;
  locked_at?: string | null;
  reopened_by_user_id?: number | null;
  reopened_by_name?: string;
  reopened_at?: string | null;
  reopen_reason?: string;
  reopen_request_id?: string | null;
  /** Stamped at the lock, so the figures the day closed on read back without
   *  re-deriving them from a book that has since moved on. */
  portfolios_valued: number;
  aum_base?: string | null;
  base_currency?: string;
  created_at: string;
  updated_at: string;
}

export interface GateResult {
  code: string;
  severity: "HARD" | "SOFT" | string;
  passed: boolean;
  /** What was wrong, in words a reader can act on. Never just "failed". */
  detail: string;
  item_count: number;
}

export interface DayClosePreflight {
  business_date: string;
  attempt_no: number;
  can_lock: boolean;
  status: string;
  gates: GateResult[];
  portfolios_valued: number;
  aum_base?: string;
  base_currency?: string;
}

export interface DayCloseGateResult extends GateResult {
  business_date: string;
  attempt_no: number;
  gate_code: string;
  evaluated_at: string;
}

export type DayReopenState = "PENDING" | "APPROVED" | "REJECTED" | "USED";

/** Somebody asking for a locked day to be opened again. Consumed when used,
 *  so one approval cannot reopen a day twice. */
export interface DayReopenRequest {
  id: string;
  business_date: string;
  reason: string;
  state: DayReopenState | string;
  requested_by_user_id: number;
  requested_by_name?: string;
  decided_by_user_id?: number | null;
  decided_by_name?: string;
  decided_at?: string | null;
  decision_note?: string;
  created_at: string;
  updated_at: string;
}

/* ---- Reconciliation ----------------------------------------------------- */

export interface BankStatementLine {
  id: string;
  statement_id: string;
  line_no: number;
  value_date: string;
  description: string;
  reference?: string;
  /** Signed, as the bank states it: positive in, negative out. */
  amount: string;
  currency: string;
  matched_transaction_id?: string | null;
  matched_expected_income_id?: string | null;
  match_state: "UNMATCHED" | "AUTO_MATCHED" | "MANUAL_MATCHED" | "DISPUTED" | string;
  matched_by_user_id?: number | null;
  matched_at?: string | null;
  match_note?: string;
}

export interface BankStatement {
  id: string;
  cash_account_id: string;
  statement_date: string;
  opening_balance: string;
  closing_balance: string;
  currency: string;
  file_document_id?: string | null;
  file_sha256?: string;
  source: string;
  uploaded_by_user_id: number;
  uploaded_by_name?: string;
  uploaded_at: string;
  lines?: BankStatementLine[];
}

/**
 * One comparison: the book against an external record.
 *
 * The preparer cannot sign it off — Conduct of Business regs 28 to 30 put the
 * reconciliation and the authority to move client money on different desks.
 */
export interface Reconciliation {
  id: string;
  recon_type: "CASH_DAILY" | "SECURITIES_MONTHLY" | string;
  scope_ref: string;
  as_of: string;
  status: "OPEN" | "COMPLETE" | "SIGNED_OFF" | string;
  matched_count: number;
  break_count: number;
  internal_total: string;
  external_total: string;
  currency?: string;
  prepared_by_user_id: number;
  prepared_by_name?: string;
  signed_off_by_user_id?: number | null;
  signed_off_by_name?: string;
  signed_off_at?: string | null;
  created_at: string;
  updated_at: string;
  breaks?: ReconciliationBreak[];
}

/** One disagreement, with somebody's name against it. Closing one needs a
 *  written resolution of at least ten characters. */
export interface ReconciliationBreak {
  id: string;
  reconciliation_id: string;
  portfolio_id?: string | null;
  security_id?: string | null;
  statement_line_id?: string | null;
  break_type: string;
  internal_value?: string | null;
  external_value?: string | null;
  difference: string;
  currency: string;
  description?: string;
  owner_user_id: number;
  owner_name?: string;
  status: "OPEN" | "INVESTIGATING" | "RESOLVED" | "WRITTEN_OFF" | string;
  resolution_note?: string;
  resolved_by_user_id?: number | null;
  resolved_by_name?: string;
  resolved_at?: string | null;
  /** Computed on read: a stored age is wrong by the next morning. */
  age_business_days: number;
  created_at: string;
  updated_at: string;
}

/* ---- Mandate rules ------------------------------------------------------ */

export interface MandateRule {
  id: string;
  scope: "PORTFOLIO" | "FUND" | "FIRM" | string;
  portfolio_id?: string | null;
  fund_id?: string | null;
  ips_document_id?: string | null;
  rule_type: string;
  measure: string;
  scope_key?: string;
  operator: string;
  threshold_min?: string | null;
  threshold_max?: string | null;
  /** Where set, the threshold is read from the Board's risk-appetite register
   *  under this code rather than from the rule — so moving it there moves it
   *  here. */
  limit_code?: string;
  severity: "HARD" | "SOFT" | string;
  window: string;
  applies_pre_trade: boolean;
  applies_post_trade: boolean;
  source_clause?: string;
  notes?: string;
  effective_from: string;
  effective_to?: string | null;
  created_by_user_id?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface RuleEvaluation {
  rule_id: string;
  rule_type: string;
  scope: string;
  scope_key?: string;
  measure: string;
  severity: string;
  operator: string;
  measured_value?: string;
  threshold_min?: string;
  threshold_max?: string;
  excess?: string;
  passed: boolean;
  detail: string;
  /** Where the threshold came from, so a reader can see a figure is the
   *  Board's rather than something typed into the rule. */
  threshold_source?: string;
}

export interface MandateEvaluation {
  portfolio_id: string;
  portfolio_name?: string;
  as_of: string;
  net_asset_value?: string;
  rules: RuleEvaluation[];
  failed: number;
  hard_failed: number;
}

/**
 * One rule failing on one date.
 *
 * An ACTIVE breach is somebody having placed a trade that broke a rule; a
 * PASSIVE one is the market having moved the percentage — the holding did not
 * change, its share of the portfolio did. Both are breaches and only one is
 * anybody's fault.
 */
export interface MandateBreach {
  id: string;
  mandate_rule_id: string;
  portfolio_id?: string | null;
  as_of: string;
  rule_type: string;
  scope_key?: string;
  measure: string;
  severity: string;
  measured_value: string;
  threshold_min?: string | null;
  threshold_max?: string | null;
  excess: string;
  origin: "ACTIVE" | "PASSIVE" | string;
  status: "OPEN" | "REVIEWED" | "CORRECTED" | "ACCEPTED" | string;
  description?: string;
  review_note?: string;
  reviewed_by_user_id?: number | null;
  reviewed_by_name?: string;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MandateSweepReport {
  as_of: string;
  ran_at: string;
  portfolios: number;
  rules_evaluated: number;
  breaches_raised: number;
  breaches_already_open: number;
  results: MandateEvaluation[];
}
