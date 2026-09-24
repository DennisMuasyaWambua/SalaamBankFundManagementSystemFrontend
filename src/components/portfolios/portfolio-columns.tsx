"use client";

import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import type { Column } from "@/components/ui/table";
import { formatKsh, shortId } from "@/lib/format";
import type { PortfolioSummary } from "@/lib/types";

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

export const portfolioColumns: Column<PortfolioSummary>[] = [
  {
    header: "Portfolio",
    cell: (row) => (
      <>
        <span className="font-semibold">{row.name}</span>
        {row.is_legacy ? (
          <div className="muted">
            Historical{row.legacy_reference ? ` · ${row.legacy_reference}` : ""}
          </div>
        ) : null}
      </>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Mandate", cell: (row) => row.mandate_type || "—" },
  { header: "Status", cell: (row) => <StatusPill status={row.status ?? "DRAFT"} /> },
  {
    header: "Risk at opening",
    cell: (row) => (
      <Pill tone={RATING_TONES[row.overall_risk_at_creation ?? ""] ?? "grey"}>
        {row.overall_risk_at_creation || "—"}
      </Pill>
    ),
  },
  { header: "Placed", cell: (row) => formatKsh(row.placement_amount ?? 0), align: "right" },
  { header: "AUM", cell: (row) => formatKsh(row.aum), align: "right" },
  { header: "Custodian", cell: (row) => row.custodian || "—" },
  {
    header: "Allocation",
    cell: (row) =>
      row.current_allocation_version ? `v${row.current_allocation_version}` : "Not set",
  },
];