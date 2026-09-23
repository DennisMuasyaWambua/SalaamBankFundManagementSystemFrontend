import type { Metadata } from "next";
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
    </>
  );
}
