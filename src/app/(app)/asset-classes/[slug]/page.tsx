import type { Metadata } from "next";
import Link from "next/link";
import { PropertyModule } from "@/components/property/property-module";
import { slugForAssetClassCode } from "@/config/asset-classes";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AssetClassRegister, AssetClassSummary } from "@/lib/types";
import { AssetClassDetail } from "./asset-class-detail";

/** The register class this slug names, resolved by code — stable across a
 *  rename, unlike matching on the name itself. */
async function resolveAssetClassLabel(slug: string): Promise<string | undefined> {
  const register = await getFromBackend<AssetClassRegister>(
    `${BACKEND_ROUTES.assetClasses.list}?include_inactive=true`,
  );
  return register.data?.asset_classes.find(
    (assetClass) => slugForAssetClassCode(assetClass.code) === slug,
  )?.name;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const label = (await resolveAssetClassLabel(slug)) ?? "Asset class";
  return { title: `${label} | Salaam Fund Management` };
}

export default async function AssetClassDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const label = await resolveAssetClassLabel(slug);

  if (!label) {
    return (
      <>
        <PageHeader
          title="Asset class"
          description="Not one of the classes an order can be raised in."
          actions={
            <Link className="btn-secondary no-underline" href="/asset-classes">
              ← Investment universe
            </Link>
          }
        />
      </>
    );
  }

  // Property is originated in its own register rather than on the order
  // blotter — a building has tenants, leases, rent invoices and a valuation
  // history an order ticket has nowhere to put — so the class opens into
  // that register instead of into a placement list that would always be
  // empty. The module's own page renders exactly the same component.
  if (/propert|real estate/i.test(label)) {
    return (
      <>
        <PageHeader
          title={label}
          description="Acquisition, tenants, leases, rent, expenses and valuations. This class is not raised on the order blotter — a property is registered, let and revalued here."
          actions={
            <Link className="btn-secondary no-underline" href="/asset-classes">
              ← Investment universe
            </Link>
          }
        />
        <PropertyModule />
      </>
    );
  }

  const summary = await getFromBackend<AssetClassSummary>(
    BACKEND_ROUTES.orders.assetClassSummary(label),
  );

  if (summary.forbidden) {
    return (
      <>
        <PageHeader title={label} description="Every approved placement in this asset class." />
        <ApiErrorPanel error={summary.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={label}
        description="Every approved placement in this asset class, book-wide — filterable by client and by custodian."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/orders/asset-class-summary" />
            <Link className="btn-secondary no-underline" href="/asset-classes">
              ← Investment universe
            </Link>
          </>
        }
      />
      <ApiErrorPanel error={summary.error} />
      {summary.data ? (
        <AssetClassDetail summary={summary.data} />
      ) : null}
    </>
  );
}
