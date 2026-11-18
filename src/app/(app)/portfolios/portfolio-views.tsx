"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { AllocationBreakdown, buildClassColors } from "@/components/portfolios/allocation-breakdown";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { SearchInput, Toolbar } from "@/components/ui/toolbar";
import { formatMoney, shortId } from "@/lib/format";
import type { PortfolioAllocationBreakdowns, PortfolioSummary } from "@/lib/types";

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

const columns: Column<PortfolioSummary>[] = [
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
  {
    header: "Placed",
    cell: (row) => formatMoney(row.placement_amount ?? 0, row.currency || "USD"),
    align: "right",
  },
  { header: "AUM", cell: (row) => <Money kes={row.aum} />, align: "right" },
  { header: "Custodian", cell: (row) => row.custodian || "—" },
  {
    header: "Allocation",
    cell: (row) =>
      row.current_allocation_version ? `v${row.current_allocation_version}` : "Not set",
  },
];

type ViewMode = "table" | "card";

/**
 * The portfolio register, as a table (dense, sortable-by-eye) or as cards
 * (one donut per client, at a glance). Either way a row or card opens the
 * same detail screen, which is also where a pending portfolio is activated.
 */
export function PortfolioViews({
  portfolios,
  breakdowns,
  error,
}: {
  portfolios: PortfolioSummary[];
  breakdowns: PortfolioAllocationBreakdowns;
  error: string | null;
}) {
  const router = useRouter();
  const [view, setView] = useState<ViewMode>("table");
  const [query, setQuery] = useState("");
  const openDetail = (row: PortfolioSummary) => router.push(`/portfolios/${row.id}`);
  // Assigned once across the whole book, so a class is the same colour on every
  // card and on the detail screen the card opens.
  const classColors = useMemo(() => buildClassColors(breakdowns), [breakdowns]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return portfolios;
    return portfolios.filter((row) =>
      [row.name, row.client_name, row.mandate_type, row.custodian, row.legacy_reference, row.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [portfolios, query]);

  const emptyMessage =
    portfolios.length === 0
      ? "No portfolios yet. Create one against a client to start capturing orders."
      : "No portfolio matches this search.";

  return (
    <Card className="mt-3.5" action={<ViewToggle view={view} onChange={setView} />}>
      <ApiErrorPanel error={error} />
      <Toolbar>
        <SearchInput
          placeholder="Search client or portfolio name, mandate, custodian…"
          value={query}
          onChange={setQuery}
        />
        <span className="muted ml-auto">
          {filtered.length} of {portfolios.length} portfolio{portfolios.length === 1 ? "" : "s"}
        </span>
      </Toolbar>
      {view === "table" ? (
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.id}
          empty={emptyMessage}
          onRowClick={openDetail}
        />
      ) : (
        <PortfolioCardGrid
          portfolios={filtered}
          breakdowns={breakdowns}
          classColors={classColors}
          onOpen={openDetail}
          empty={emptyMessage}
        />
      )}
    </Card>
  );
}

function ViewToggle({ view, onChange }: { view: ViewMode; onChange: (view: ViewMode) => void }) {
  return (
    <div className="flex gap-1" role="tablist" aria-label="Portfolio view">
      <button
        type="button"
        role="tab"
        aria-selected={view === "table"}
        className={view === "table" ? "btn-primary !py-1.5 !px-3" : "btn-secondary !py-1.5 !px-3"}
        onClick={() => onChange("table")}
      >
        ☰ Table
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={view === "card"}
        className={view === "card" ? "btn-primary !py-1.5 !px-3" : "btn-secondary !py-1.5 !px-3"}
        onClick={() => onChange("card")}
      >
        ▦ Cards
      </button>
    </div>
  );
}

function PortfolioCardGrid({
  portfolios,
  breakdowns,
  classColors,
  onOpen,
  empty,
}: {
  portfolios: PortfolioSummary[];
  breakdowns: PortfolioAllocationBreakdowns;
  classColors: Record<string, string>;
  onOpen: (row: PortfolioSummary) => void;
  empty: string;
}) {
  if (portfolios.length === 0) {
    return <p className="py-8 text-center text-muted m-0">{empty}</p>;
  }

  return (
    <div className="grid gap-3.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
      {portfolios.map((row) => (
        <button
          key={row.id}
          type="button"
          className="card !p-4 flex flex-col items-stretch text-left cursor-pointer transition-shadow hover:shadow-md"
          onClick={() => onOpen(row)}
        >
          <div className="flex items-start justify-between gap-2 mb-1">
            <div className="min-w-0">
              <div className="font-semibold truncate">{row.name}</div>
              <div className="muted truncate">{row.client_name || shortId(row.client_id)}</div>
            </div>
            <StatusPill status={row.status ?? "DRAFT"} />
          </div>
          <div className="flex items-center gap-2 muted mb-3">
            <span>{row.mandate_type || "No mandate"}</span>
            <span>·</span>
            <span className="font-semibold">
              <Money kes={row.aum} /> AUM
            </span>
          </div>
          <AllocationBreakdown
            slices={breakdowns[row.id] ?? []}
            aum={row.aum}
            colors={classColors}
            compact
          />
        </button>
      ))}
    </div>
  );
}
