import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AssetClassRegister as AssetClassRegisterResponse } from "@/lib/types";
import { AssetClassRegister } from "./asset-class-register";

export const metadata: Metadata = { title: "Investment Universe | Salaam Fund Management" };

/**
 * The firm investment universe: the asset classes a portfolio or fund may
 * hold, and the band each is allowed. Everything downstream — the IPS bands,
 * a fund's permitted classes, an allocation — starts from this list.
 */
export default async function AssetClassesPage() {
  const classes = await getFromBackend<AssetClassRegisterResponse>(
    `${BACKEND_ROUTES.assetClasses.list}?include_inactive=true`,
  );

  if (classes.forbidden) {
    return (
      <>
        <PageHeader
          title="Investment Universe"
          description="The asset classes the firm may hold."
        />
        <ApiErrorPanel error={classes.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Investment Universe"
        description="Every asset class the firm may hold, with the minimum, strategic target and maximum it is allowed. The bands have to admit an allocation that reaches exactly 100%, so the register refuses a change that would make one impossible."
        actions={<DataSourceNote live endpoint="GET /api/asset-classes" />}
      />
      <ApiErrorPanel error={classes.error} />
      <AssetClassRegister
        classes={classes.data?.asset_classes ?? []}
        feasibility={classes.data?.feasibility ?? null}
      />
      <UniverseSegments segments={classes.data?.segments ?? []} />
    </>
  );
}

/**
 * The universe's segments that are not classes on the register above.
 *
 * Cash Control is the one today, and it is listed separately rather than as
 * a row in the table on purpose: it is the account every class draws its
 * cash from, not a class a portfolio may hold, so it carries no minimum,
 * target or maximum and takes no part in the 100% feasibility arithmetic the
 * table's footer is read against. Giving it a band to fill those columns
 * would start refusing allocations that are perfectly valid.
 *
 * Driven by the register response's own `segments`, so a segment added to
 * the universe appears here without this page being touched.
 */
function UniverseSegments({
  segments,
}: {
  segments: NonNullable<AssetClassRegisterResponse["segments"]>;
}) {
  if (segments.length === 0) return null;

  return (
    <Card className="mt-3.5" title="Other segments of the universe">
      <p className="muted mt-0">
        Not asset classes, so they carry no allocation band and none of the bands above answers for
        them — but part of the universe all the same, since this is where what the classes do to the
        book is read.
      </p>
      <div className="flex flex-col gap-3">
        {segments.map((segment) => (
          <div key={segment.key}>
            <Link className="font-semibold" href={`/asset-classes/${segment.key}`}>
              {segment.name}
            </Link>
            <p className="muted mt-1 mb-0">{segment.description}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
