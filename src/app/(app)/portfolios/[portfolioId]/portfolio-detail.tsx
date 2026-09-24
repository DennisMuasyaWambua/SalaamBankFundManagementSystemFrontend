"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AllocationBreakdown,
  buildClassColors,
} from "@/components/portfolios/allocation-breakdown";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, FormSuccess } from "@/components/ui/form";
import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { activatePortfolio } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh, shortId } from "@/lib/format";
import type {
  AllocationSlice,
  PortfolioAllocationBreakdowns,
  PortfolioSummary,
} from "@/lib/types";

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

/** A portfolio may be activated from any state except these. */
const NOT_ACTIVATABLE = new Set(["ACTIVE", "CLOSED"]);

export function PortfolioDetail({
  portfolio,
  breakdown,
  book,
}: {
  portfolio: PortfolioSummary;
  breakdown: AllocationSlice[];
  /** Every portfolio's mix, for the book-wide asset class colouring. */
  book: PortfolioAllocationBreakdowns;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);

  const status = portfolio.status ?? "DRAFT";
  const canActivate = can(PERMISSIONS.portfoliosActivate) && !NOT_ACTIVATABLE.has(status);

  async function onActivate() {
    setError(null);
    setActivating(true);
    try {
      const result = await activatePortfolio(portfolio.id);
      setMessage(`${result.name} is now active.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The portfolio could not be activated");
      setMessage(null);
    } finally {
      setActivating(false);
    }
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Status" value={<StatusPill status={status} />} />
        <KpiCard label="AUM" value={formatKsh(portfolio.aum)} />
        <KpiCard label="Placed" value={formatKsh(portfolio.placement_amount ?? 0)} />
        <KpiCard
          label="Risk at opening"
          value={
            <Pill tone={RATING_TONES[portfolio.overall_risk_at_creation ?? ""] ?? "grey"}>
              {portfolio.overall_risk_at_creation || "—"}
            </Pill>
          }
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        className="mt-3.5"
        title="Portfolio"
        action={
          canActivate ? (
            <button type="button" className="btn-primary" onClick={onActivate} disabled={activating}>
              {activating ? "Activating…" : "Activate portfolio"}
            </button>
          ) : null
        }
      >
        <Grid cols={2}>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[12px] content-start">
            <Detail label="Client" value={portfolio.client_name || shortId(portfolio.client_id)} />
            <Detail label="Manager" value={portfolio.manager_name || "—"} />
            <Detail label="Mandate" value={portfolio.mandate_type || "—"} />
            <Detail label="Custodian" value={portfolio.custodian || "—"} />
            <Detail label="Currency" value={portfolio.currency || "KES"} />
            <Detail
              label="Allocation"
              value={
                portfolio.current_allocation_version
                  ? `v${portfolio.current_allocation_version}`
                  : "Not set"
              }
            />
            {portfolio.is_legacy ? (
              <Detail
                label="Historical"
                value={portfolio.legacy_reference || "Captured as it stands"}
              />
            ) : null}
            <Detail
              label={portfolio.is_legacy ? "Captured on" : "Created"}
              value={formatDate(portfolio.created_at)}
            />
            {portfolio.activated_at ? (
              <Detail label="Activated" value={formatDate(portfolio.activated_at)} />
            ) : null}
          </dl>

          <div>
            <div className="label mb-2">Asset class mix</div>
            <AllocationBreakdown
              slices={breakdown}
              aum={portfolio.aum}
              colors={buildClassColors(book)}
            />
          </div>
        </Grid>
      </Card>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="muted">{label}</dt>
      <dd className="m-0">{value}</dd>
    </>
  );
}
