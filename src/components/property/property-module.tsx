import { AddLeaseAction, AddPropertyAction } from "@/components/property/property-actions";
import { PropertyWorkspace } from "@/components/property/property-workspace";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, formatNumber } from "@/lib/format";
import type {
  Custodian,
  LeaseRow,
  Portfolio,
  PropertyDocumentRow,
  PropertyExpenseRow,
  PropertyRow,
  PropertySummary,
  RentInvoiceRow,
  TenantRow,
  ValuationRow,
} from "@/lib/types";

/**
 * The whole property module: the figures, the actions that add to it, and
 * the tabbed workspace over its registers.
 *
 * Property is the one investment class that is not raised on the order
 * blotter. A building is acquired, let to a tenant, revalued by a valuer and
 * billed quarterly — tenants, leases, rent invoices, expenses and valuation
 * history that an order ticket has nowhere to put. So the class is
 * originated here instead, and the investment universe opens straight into
 * this rather than into a list of placements that would always be empty.
 *
 * Lives in one component because two screens render it — the universe's
 * Property class, and the module's own page — and they must not drift apart.
 */
export async function PropertyModule() {
  // Every register is fetched at once: the data is small, and the tabs
  // switch without a round trip. A register that fails to load reports
  // itself and leaves the others standing.
  const [
    summary,
    properties,
    tenants,
    leases,
    documents,
    invoices,
    expenses,
    valuations,
    portfolios,
    custodians,
  ] = await Promise.all([
    getFromBackend<PropertySummary>(BACKEND_ROUTES.property.summary),
    getFromBackend<PropertyRow[]>(BACKEND_ROUTES.property.properties),
    getFromBackend<TenantRow[]>(BACKEND_ROUTES.property.tenants),
    getFromBackend<LeaseRow[]>(BACKEND_ROUTES.property.leases),
    getFromBackend<PropertyDocumentRow[]>(BACKEND_ROUTES.property.documents),
    getFromBackend<RentInvoiceRow[]>(BACKEND_ROUTES.property.rentInvoices),
    getFromBackend<PropertyExpenseRow[]>(BACKEND_ROUTES.property.expenses),
    getFromBackend<ValuationRow[]>(BACKEND_ROUTES.property.valuations),
    // For the mandate a property is allocated to. A desk without
    // portfolios:read simply registers it at fund level.
    getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list),
    // Where a lease's rent is received. The register is the only source
    // of custodian names, so a receipt can be matched to its statement.
    getFromBackend<Custodian[]>(BACKEND_ROUTES.custodians.list),
  ]);

  if (summary.forbidden || !summary.data) {
    return <ApiErrorPanel error={summary.error ?? "No property data"} forbidden={summary.forbidden} />;
  }

  const figures = summary.data;
  const loadErrors = [properties, tenants, leases, documents, invoices, expenses, valuations]
    .map((result) => result.error)
    .filter((error): error is string => Boolean(error));

  const data = {
    properties: properties.data ?? [],
    tenants: tenants.data ?? [],
    leases: leases.data ?? [],
    documents: documents.data ?? [],
    invoices: invoices.data ?? [],
    expenses: expenses.data ?? [],
    valuations: valuations.data ?? [],
    portfolios: (portfolios.data ?? []).map(({ id, name }) => ({ id, name })),
    custodians: (custodians.data ?? [])
      .filter((custodian) => custodian.active)
      .map(({ id, name }) => ({ id, name })),
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2 mb-3.5">
        <DataSourceNote live endpoint="GET /api/property/…" />
        <AddLeaseAction
          properties={data.properties}
          tenants={data.tenants}
          custodians={data.custodians}
        />
        <AddPropertyAction properties={data.properties} portfolios={data.portfolios} />
      </div>

      <Grid cols={3}>
        <KpiCard
          label="Property Investment Balance"
          value={formatKsh(figures.investment_balance)}
          hint={`${formatNumber(figures.properties)} ${figures.properties === 1 ? "property" : "properties"} · acquired at ${formatKsh(figures.acquisition_value)}`}
        />
        <KpiCard
          label="Tenants"
          value={formatNumber(figures.tenants)}
          hint={`${formatNumber(figures.active_leases)} active ${figures.active_leases === 1 ? "lease" : "leases"} · rent roll ${formatKsh(figures.annual_rent_roll)} a year`}
          tone={figures.active_leases > 0 ? "positive" : "neutral"}
        />
        <KpiCard
          label="Net Rental Income YTD"
          value={formatKsh(figures.net_rental_income_ytd)}
          hint={`Billed ${formatKsh(figures.rent_billed_ytd)} · collected ${formatKsh(figures.rent_collected_ytd)} · costs ${formatKsh(figures.expenses_ytd)} · owing ${formatKsh(figures.rent_outstanding)}`}
          tone={figures.rent_outstanding > 0 ? "negative" : "neutral"}
        />
      </Grid>

      <Card className="mt-3.5">
        {loadErrors.map((error) => (
          <ApiErrorPanel key={error} error={error} />
        ))}
        <PropertyWorkspace data={data} />
      </Card>
    </>
  );
}
