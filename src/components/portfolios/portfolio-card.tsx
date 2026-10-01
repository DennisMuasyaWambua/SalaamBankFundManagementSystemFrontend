"use client";

import Link from "next/link";
import { MiniDonut } from "./mini-donut";
import { StatusPill } from "@/components/ui/pill";
import { formatKsh } from "@/lib/format";
import type { PortfolioSummary } from "@/lib/types";

interface PortfolioCardProps {
  portfolio: PortfolioSummary;
  /** Shown as a rank badge in Rank View; omitted in Card View. */
  rank?: number;
}

/**
 * The Go service's portfolio summary doesn't carry an asset-class split yet —
 * only `overall_risk_at_creation`, `aum`, `placement_amount`, etc. This reads
 * an optional `fixed_deposit_pct` field so the donut lights up the moment the
 * backend adds it, and shows an honest "not set" state until then rather than
 * inventing a percentage.
 */
function fixedDepositShare(portfolio: PortfolioSummary): number | null {
  const value = (portfolio as { fixed_deposit_pct?: number }).fixed_deposit_pct;
  return typeof value === "number" ? value : null;
}

export function PortfolioCard({ portfolio, rank }: PortfolioCardProps) {
  const fixedPct = fixedDepositShare(portfolio);

  return (
    <Link
      href={`/clients/${portfolio.client_id}`}
      className="group relative flex rounded-lg border border-line bg-white no-underline transition hover:-translate-y-0.5 hover:border-gold hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
    >
      {rank !== undefined ? (
        <span className="absolute -left-2.5 -top-2.5 grid h-6 w-6 place-items-center rounded-full bg-nav text-xs font-semibold text-white">
          {rank}
        </span>
      ) : null}

      {/* Left half — the facts a reviewer scans first. */}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div>
          <div className="text-[15px] font-semibold leading-tight">{portfolio.name}</div>
          <div className="muted text-[13px]">{portfolio.client_name || "Unnamed client"}</div>
        </div>

        <div>
          <StatusPill status={portfolio.status ?? "DRAFT"} />
        </div>

        <div className="mt-auto grid grid-cols-2 gap-x-3 text-[13px]">
          <div>
            <div className="muted">Placed</div>
            <div className="font-medium">{formatKsh(portfolio.placement_amount ?? 0)}</div>
          </div>
          <div>
            <div className="muted">AUM</div>
            <div className="font-medium">{formatKsh(portfolio.aum)}</div>
          </div>
        </div>
      </div>

      {/* Center divider */}
      <div className="w-px shrink-0 bg-line" />

      {/* Right half — the shape of the book at a glance. */}
      <div className="flex w-[136px] shrink-0 flex-col items-center justify-center gap-2 p-4">
        <MiniDonut fixedDepositPct={fixedPct} />
        {fixedPct !== null ? (
          <div className="w-full space-y-1 text-[11px]">
            <LegendRow color="#B8862F" label="Fixed deposits" value={`${fixedPct}%`} />
            <LegendRow color="#1F3B36" label="Other assets" value={`${100 - fixedPct}%`} />
          </div>
        ) : (
          <div className="muted text-center text-[11px] leading-snug">
            Allocation not set
          </div>
        )}
      </div>
    </Link>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-1.5">
      <span className="flex min-w-0 items-center gap-1">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="muted truncate">{label}</span>
      </span>
      <span className="shrink-0 font-medium">{value}</span>
    </div>
  );
}
