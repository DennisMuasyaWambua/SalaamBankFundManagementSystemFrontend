"use client";

import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { ReportLink } from "@/components/ui/gated";
import type { PanelState } from "./use-panel-data";

/**
 * Wraps one accounting panel: its heading, its export controls and the three
 * states every panel shares — loading, a permissions refusal, and a failure.
 */
export function Panel<T>({
  title,
  description,
  state,
  actions,
  toolbar,
  children,
}: {
  title: string;
  description?: string;
  state: PanelState<T>;
  actions?: ReactNode;
  toolbar?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
        <div>
          <h3 className="card-title !mb-0">{title}</h3>
          {description ? <p className="muted mt-1 mb-0">{description}</p> : null}
        </div>
        {actions ? <div className="flex gap-2 flex-wrap no-print">{actions}</div> : null}
      </div>

      {toolbar}

      {state.forbidden ? (
        <ApiErrorPanel error={state.error} forbidden />
      ) : (
        <>
          <ApiErrorPanel error={state.error} />
          {state.pending && !state.data ? (
            <p className="muted text-center py-10 m-0">Loading…</p>
          ) : state.data ? (
            children(state.data)
          ) : null}
        </>
      )}
    </Card>
  );
}

/** Export controls. `reportKind` links to the service's own CSV where one exists. */
export function ExportBar({
  onCsv,
  reportKind,
  extra,
}: {
  onCsv?: () => void;
  reportKind?: string;
  extra?: ReactNode;
}) {
  return (
    <>
      {extra}
      {reportKind ? <ReportLink kind={reportKind} label="Excel" /> : null}
      {!reportKind && onCsv ? (
        <button type="button" className="btn-secondary" onClick={onCsv}>
          Excel
        </button>
      ) : null}
      <button type="button" className="btn-secondary" onClick={() => window.print()}>
        PDF / Print
      </button>
    </>
  );
}

/** The control formula the client-funds screens are built around. */
export function Formula({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-[#dce9e6] bg-[#f7faf9] px-3 py-3 text-center font-semibold text-[#24504a]">
      {children}
    </div>
  );
}

/**
 * A label and its figure, the figure on the right. Only a total is bold: a
 * page where every line is emphasised is a page where nothing is.
 */
export function MetricLine({
  label,
  value,
  total = false,
}: {
  label: ReactNode;
  value: ReactNode;
  total?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3 py-2 border-b border-[#edf1f3] last:border-b-0">
      <span className={total ? "font-semibold" : ""}>{label}</span>
      <span className={`text-right ${total ? "font-semibold" : ""}`}>{value}</span>
    </div>
  );
}
