import type { Metadata } from "next";
import { AddLeaseAction, AddPropertyAction } from "@/components/property/property-actions";
import { PropertyWorkspace } from "@/components/property/property-workspace";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatKsh, formatNumber } from "@/lib/format";
import type {
  LeaseRow,
  PropertyDocumentRow,
  PropertyExpenseRow,
  PropertyRow,
  PropertySummary,
  RentInvoiceRow,
  TenantRow,
  ValuationRow,
} from "@/lib/types";

export const metadata: Metadata = { title: "Property | Salaam Fund Management" };

const TITLE = "Investment Property";
const DESCRIPTION =
  "Manage acquisition, tenants, leases, rent, expenses, valuation and property returns. Every lease is linked to its property and tenant; rent is billed through receivables and costs through payables.";

export default async function PropertyPage() {
  // Every register is fetched at once: the data is small, and the tabs
  // switch without a round trip. A register that fails to load reports
  // itself and leaves the others standing.
  const [summary, properties, tenants, leases, documents, invoices, expenses, valuations] =
    await Promise.all([
      getFromBackend<PropertySummary>(BACKEND_ROUTES.property.summary),
      getFromBackend<PropertyRow[]>(BACKEND_ROUTES.property.properties),
      getFromBackend<TenantRow[]>(BACKEND_ROUTES.property.tenants),
      getFromBackend<LeaseRow[]>(BACKEND_ROUTES.property.leases),
      getFromBackend<PropertyDocumentRow[]>(BACKEND_ROUTES.property.documents),
      getFromBackend<RentInvoiceRow[]>(BACKEND_ROUTES.property.rentInvoices),
      getFromBackend<PropertyExpenseRow[]>(BACKEND_ROUTES.property.expenses),
      getFromBackend<ValuationRow[]>(BACKEND_ROUTES.property.valuations),
    ]);

  if (summary.forbidden || !summary.data) {
    return (
      <>
        <PageHeader title={TITLE} description={DESCRIPTION} />
        <ApiErrorPanel error={summary.error ?? "No property data"} forbidden={summary.forbidden} />
      </>
    );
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
  };

  return (
    <>
      <PageHeader
        title={TITLE}
        description={DESCRIPTION}
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/property/…" />
            <AddLeaseAction properties={data.properties} tenants={data.tenants} />
            <AddPropertyAction />
          </>
        }
      />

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
