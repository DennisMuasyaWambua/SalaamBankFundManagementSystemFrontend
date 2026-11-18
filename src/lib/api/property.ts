import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  LeaseRow,
  OrderDocument,
  Property,
  PropertyExpenseRow,
  RentInvoiceRow,
  Tenant,
  ValuationRow,
} from "@/lib/types";

const proxy = (path: string) => APP_ROUTES.proxy(path);

export function createProperty(payload: {
  name: string;
  type?: string;
  location: string;
  title_number?: string;
  lettable_area_sqft?: number;
  /** Required: the cost basis every return on the asset is measured from. */
  acquisition_date: string;
  currency?: string;
  acquisition_value: number;
  /** Legal fees, stamp duty, agency fees — whatever else it cost to get the
   *  property onto the register, over and above acquisition_value. */
  other_costs?: number;
  held_by?: string;
  /** Blank is the fund itself rather than any one mandate. */
  portfolio_id?: string;
  /** Defaults to the acquisition value and date. */
  current_value?: number;
  valuation_date?: string;
  valuer?: string;
  /** Left empty this falls 12 months after the valuation date. */
  next_valuation?: string;
}) {
  return api.post<Property>(proxy(BACKEND_ROUTES.property.properties), payload);
}

/**
 * Corrects every detail on a property already on file — the same fields
 * createProperty captures, including what it currently reads as worth. This
 * moves current_value directly rather than through a new valuation history
 * row: it is a correction, not a new valuation event. Recording an actual
 * new valuation over time still belongs to recordValuation.
 */
export function updateProperty(
  propertyID: string,
  payload: {
    name: string;
    type?: string;
    location: string;
    title_number?: string;
    lettable_area_sqft?: number;
    acquisition_date: string;
    currency?: string;
    acquisition_value: number;
    /** Legal fees, stamp duty, agency fees — whatever else it cost to get
     *  the property onto the register, over and above acquisition_value. */
    other_costs?: number;
    held_by?: string;
    portfolio_id?: string;
    /** Defaults to the acquisition value and date. */
    current_value?: number;
    valuation_date?: string;
    valuer?: string;
    /** Left empty this falls 12 months after the valuation date. */
    next_valuation?: string;
  },
) {
  return api.patch<Property>(proxy(BACKEND_ROUTES.property.property(propertyID)), payload);
}

export function createTenant(payload: {
  name: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  notes?: string;
}) {
  return api.post<Tenant>(proxy(BACKEND_ROUTES.property.tenants), payload);
}

export function createLease(payload: {
  property_id: string;
  /** Either the tenant already on the register, or a name to put on it. */
  tenant_id?: string;
  tenant_name?: string;
  start_date: string;
  /** Either this or term_months is required; given, the term is read off
   *  it. Given term_months instead, the end date is computed from it. */
  end_date?: string;
  term_months?: number;
  /** Derived from the area and rate when left out. */
  annual_rent?: number;
  frequency: string;
  /** The rent-schedule terms. All optional: a lease that states none bills
   *  its flat annual rent on its frequency. See RentSchedule. */
  area_sqft?: number;
  rent_rate_per_sqft?: number;
  service_rate_per_sqft?: number;
  rate_basis?: string;
  escalation_pct?: number;
  escalate_service?: boolean;
  client_share_pct?: number;
  /** Where the rent is received; the custodian comes off the register. */
  rent_custodian_id?: string;
  rent_account?: string;
}) {
  return api.post<LeaseRow>(proxy(BACKEND_ROUTES.property.leases), payload);
}

export function createRentInvoice(payload: {
  lease_id: string;
  period: string;
  amount?: number;
  issue_date?: string;
  due_date?: string;
  description?: string;
  rent_amount?: number;
  service_amount?: number;
  tax_amount?: number;
  client_share?: number;
  sibk_share?: number;
}) {
  return api.post<RentInvoiceRow>(proxy(BACKEND_ROUTES.property.rentInvoices), payload);
}

export function receiveRentPayment(
  invoiceID: string,
  payload: { amount: number; payment_date?: string; bank_account?: string; reference?: string },
) {
  return api.post<RentInvoiceRow>(proxy(BACKEND_ROUTES.property.rentPayment(invoiceID)), payload);
}

export function createPropertyExpense(payload: {
  property_id: string;
  date?: string;
  category: string;
  supplier: string;
  description?: string;
  amount: number;
  due_date?: string;
}) {
  return api.post<PropertyExpenseRow>(proxy(BACKEND_ROUTES.property.expenses), payload);
}

export function recordValuation(payload: {
  property_id: string;
  valuation_date?: string;
  valuer?: string;
  current_value: number;
  next_valuation?: string;
}) {
  return api.post<ValuationRow>(proxy(BACKEND_ROUTES.property.valuations), payload);
}

export function uploadPropertyDocument(
  propertyID: string,
  file: File,
  fields: { category: string; description?: string; version?: string; expires_at?: string },
) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("category", fields.category);
  if (fields.description) form.append("description", fields.description);
  if (fields.version) form.append("version", fields.version);
  if (fields.expires_at) form.append("expires_at", fields.expires_at);
  return api.upload<OrderDocument>(proxy(BACKEND_ROUTES.property.propertyDocuments(propertyID)), form);
}

export function deletePropertyDocument(propertyID: string, documentID: string) {
  return api.delete<void>(proxy(BACKEND_ROUTES.property.propertyDocument(propertyID, documentID)));
}

/** Renegotiates a lease's rent split from the month named onward; earlier
 *  months keep the split they were divided on. See RentScheduleTerms. */
export function addLeaseShareChange(
  leaseID: string,
  payload: { effective_from: string; client_share_pct: number },
) {
  return api.post<LeaseRow>(proxy(BACKEND_ROUTES.property.leaseShareChanges(leaseID)), payload);
}
