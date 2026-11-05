"use client";

import { useCallback, useState, type ReactNode } from "react";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { DataTable, type Column } from "@/components/ui/table";
import { getDashboardDrilldown } from "@/lib/api/dashboard";
import { formatNumber } from "@/lib/format";
import type { DashboardDrilldown, DashboardDrilldownLine } from "@/lib/types";
import { usePanelData } from "../accounting/use-panel-data";

/**
 * Drilling into the executive dashboard.
 *
 * Every figure up there is read live off the book rather than typed in once
 * (see the backend's bookAUM) — so clicking one asks the server for the
 * portfolios or approved orders it was summed from, the same rows the figure
 * above it came from, and lists them. Nothing here is a second opinion on
 * the number; it is the number's own working.
 */

export interface DashboardDrilldownRequest {
  title: string;
  /** The figure drilled into, restated above the rows that make it up. */
  caption?: ReactNode;
  metric: string;
  value?: string;
}

/** Holds whichever dashboard figure is currently open. */
export function useDashboardDrilldown() {
  const [request, setRequest] = useState<DashboardDrilldownRequest | null>(null);
  const close = useCallback(() => setRequest(null), []);
  return { request, open: setRequest, close };
}

/**
 * A clickable wrapper around whatever a KPI already renders — usually a
 * <Money> figure, which keeps its own currency-switching untouched. A figure
 * with nothing to open (no handler given) renders exactly as it would on its
 * own, so the KPIs this module leaves alone are no different from before.
 */
export function FigureButton({
  children,
  onOpen,
  title = "Show what this figure is made up of",
  className = "",
}: {
  children: ReactNode;
  onOpen?: () => void;
  title?: string;
  className?: string;
}) {
  if (!onOpen) return <>{children}</>;
  return (
    <button
      type="button"
      className={`underline decoration-dotted underline-offset-4 hover:text-[#24504a] text-left ${className}`}
      title={title}
      onClick={onOpen}
    >
      {children}
    </button>
  );
}

export function DashboardDrilldownModal({
  request,
  onClose,
}: {
  request: DashboardDrilldownRequest | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={request !== null}
      onClose={onClose}
      size="full"
      title={request?.title ?? "Behind this figure"}
      description="Every portfolio or placement the figure is the sum of, largest first."
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {request ? <DashboardDrilldownBody request={request} /> : null}
    </Modal>
  );
}

function DashboardDrilldownBody({ request }: { request: DashboardDrilldownRequest }) {
  const key = `${request.metric}:${request.value ?? ""}`;
  const load = useCallback(
    () => getDashboardDrilldown({ metric: request.metric, value: request.value }),
    [key], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const state = usePanelData<DashboardDrilldown>(load);

  const columns: Column<DashboardDrilldownLine>[] = [
    { header: "Portfolio", cell: (row) => row.portfolio_name || "—" },
    { header: "Client", cell: (row) => row.client_name || "—" },
    { header: "Custodian", cell: (row) => row.custodian || "—" },
    {
      header: "Placement",
      cell: (row) => row.order_number || "—",
    },
    { header: "Asset class", cell: (row) => row.asset_class || "—" },
    {
      header: "Amount",
      cell: (row) =>
        row.amount ? (
          <span title={row.currency}>
            {formatNumber(row.amount)} {row.currency}
          </span>
        ) : (
          "—"
        ),
      align: "right",
    },
    {
      header: "Contribution (USD)",
      cell: (row) => formatNumber(row.amount_usd),
      align: "right",
    },
  ];

  if (state.forbidden) return <ApiErrorPanel error={state.error} forbidden />;

  return (
    <>
      <ApiErrorPanel error={state.error} />

      {request.caption ? <p className="muted mt-0">{request.caption}</p> : null}
      {state.data?.label ? <p className="muted mt-0">{state.data.label}</p> : null}

      {state.pending && !state.data ? (
        <p className="muted text-center py-10 m-0">Loading…</p>
      ) : state.data ? (
        <>
          <DataTable
            columns={columns}
            rows={state.data.lines}
            rowKey={(row, index) => `${row.portfolio_id}-${row.order_id ?? index}`}
            empty="Nothing behind this figure yet."
          />
          <div className="flex items-center justify-between gap-3 mt-3.5 pt-3 border-t border-line">
            <span className="muted">
              {state.data.lines.length} row{state.data.lines.length === 1 ? "" : "s"}
            </span>
            <span>
              <span className="label block text-right">Total (USD)</span>
              <b className="block text-right">{formatNumber(state.data.total)}</b>
            </span>
          </div>
        </>
      ) : null}
    </>
  );
}
