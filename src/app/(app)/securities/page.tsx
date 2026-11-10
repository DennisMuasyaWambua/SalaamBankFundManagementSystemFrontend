import type { Metadata } from "next";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { AddIssuerModal } from "@/components/market-data/add-issuer-modal";
import { AddSecurityModal } from "@/components/market-data/add-security-modal";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AssetClassRegister, BusinessCalendar, Issuer, Security } from "@/lib/types";
import { IssuersTable } from "./issuers-table";
import { SecuritiesTable } from "./securities-table";

export const metadata: Metadata = { title: "Securities & Issuers | Salaam Fund Management" };

/**
 * The security master and the issuer register.
 *
 * This is the gap docs/GAP_ANALYSIS.md §3.1 named as blocking every other
 * one: until an instrument is a row with an issuer, a currency and a set of
 * terms, there is nothing for a price, an accrual, an issuer concentration
 * limit or the reg 39 related-party cap to hang off.
 *
 * The headline figures are therefore not counts of instruments but counts of
 * what is not yet usable: instruments awaiting approval, and instruments the
 * Shariah screen has not cleared. Both are gates on trading.
 */
export default async function SecuritiesPage() {
  const [securities, issuers, assetClasses, calendar] = await Promise.all([
    getFromBackend<Security[]>(BACKEND_ROUTES.securities.list),
    getFromBackend<Issuer[]>(BACKEND_ROUTES.issuers.list),
    // An object — { asset_classes, feasibility } — not a bare array. Typed
    // as an array this type-checks and then throws on .filter at runtime,
    // which in a server component is a bare 500 with nothing to catch it.
    getFromBackend<AssetClassRegister>(BACKEND_ROUTES.assetClasses.list),
    getFromBackend<BusinessCalendar>(BACKEND_ROUTES.calendars.detail("KE")),
  ]);

  if (securities.forbidden) {
    return (
      <>
        <PageHeader
          title="Securities & Issuers"
          description="The security master: what can be held, who issued it, and whether it may be traded."
        />
        <ApiErrorPanel error={securities.error} forbidden />
      </>
    );
  }

  const rows = securities.data ?? [];
  const issuerRows = issuers.data ?? [];
  const classes = (assetClasses.data?.asset_classes ?? []).filter(
    (assetClass) => assetClass.active,
  );

  const pending = rows.filter((row) => row.universe_status === "PENDING").length;
  const tradeable = rows.filter((row) => row.tradeable).length;
  const shariahOutstanding = rows.filter(
    (row) => row.shariah_status !== "APPROVED" && row.universe_status !== "RETIRED",
  ).length;
  const relatedParties = issuerRows.filter((issuer) => issuer.is_related_party).length;

  return (
    <>
      <PageHeader
        title="Securities & Issuers"
        description="Every instrument the firm can hold, with its issuer and its terms. An instrument is not tradeable until the firm has approved it into the universe and the Shariah screen has cleared it — and whoever adds one cannot be the person who approves it."
        actions={<DataSourceNote live endpoint="GET /api/securities" />}
      />

      <ApiErrorPanel error={securities.error} />

      <Grid cols={4}>
        <KpiCard
          label="Tradeable"
          value={tradeable}
          hint={`${rows.length} on the master`}
        />
        <KpiCard
          label="Awaiting approval"
          value={pending}
          tone={pending > 0 ? "negative" : "positive"}
          hint="Cannot be traded until approved"
        />
        <KpiCard
          label="Shariah not cleared"
          value={shariahOutstanding}
          tone={shariahOutstanding > 0 ? "negative" : "positive"}
          hint="Under review or excluded"
        />
        <KpiCard
          label="Related-party issuers"
          value={relatedParties}
          hint="Licensing Regs 2025 reg 39 caps these at 10% of AUM"
        />
      </Grid>

      <Card
        title="Securities"
        className="mt-3.5"
        action={<AddSecurityModal issuers={issuerRows} assetClasses={classes} />}
      >
        <SecuritiesTable securities={rows} />
      </Card>

      <Card title="Issuers" className="mt-3.5" action={<AddIssuerModal />}>
        <IssuersTable issuers={issuerRows} />
      </Card>

      {calendar.data ? (
        <Card title="Settlement cycles" className="mt-3.5">
          <p className="muted mt-0">
            How long after a trade the money moves, counted in working days on the{" "}
            {calendar.data.name} calendar ({calendar.data.holidays?.length ?? 0} holidays on file).
            A cycle is superseded rather than edited, so a trade dated before a change still
            produces the date it actually settled on. Confirm these with the business owner before
            the ledger relies on them.
          </p>
          <ul className="list-none p-0 m-0 text-xs">
            {calendar.data.settlement_rules
              .filter((rule) => !rule.effective_to)
              .map((rule) => (
                <li key={rule.id} className="py-1 border-b border-border last:border-0">
                  <strong>{rule.asset_class_code}</strong>
                  <span className="muted"> · {rule.market_code} · </span>
                  T+{rule.settlement_days}
                  {rule.notes ? <span className="muted"> — {rule.notes}</span> : null}
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
