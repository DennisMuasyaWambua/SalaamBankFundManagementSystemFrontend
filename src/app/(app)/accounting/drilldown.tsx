"use client";

import { useCallback, useState, type ReactNode } from "react";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { getDrilldown } from "@/lib/api/accounting";
import { formatDate, formatNumber } from "@/lib/format";
import type { Drilldown, DrilldownEntry } from "@/lib/types";
import { usePanelData } from "./use-panel-data";

/**
 * Drilling into a figure.
 *
 * Every total on a statement is the sum of postings that are already in the
 * ledger, so no figure here needs explaining in prose: clicking it asks the
 * server for the entries behind it and shows them. The filters compound —
 * an account and a period answer "what made up this trial balance row", a
 * client and a period answer "what moved this client's funds", the firm's fee
 * account and a client answer "what did this client earn SIBK".
 *
 * The entries come from the journal, which is what the trial balance and the
 * income statement are netted from, so what is listed always adds up to the
 * figure that was clicked.
 */

export interface DrilldownParams {
  account?: string;
  /** A figure summed across more than one account at once — "Cash by
   *  custodian"'s own total for one bank, say. Ignored once account is set. */
  accounts?: string[];
  side?: string;
  /** Narrows to one posting's own two legs — see CashStatementLine.transaction_id. */
  transaction_id?: string;
  client_id?: string;
  portfolio_id?: string;
  order_id?: string;
  type?: string;
  from?: string;
  to?: string;
}

export interface DrilldownRequest {
  title: string;
  /** The figure drilled into, restated above the entries that make it up. */
  caption?: ReactNode;
  /**
   * The arithmetic behind the figure, where the figure is one the ledger
   * does not hold outright — a profit share after its deductions, say.
   * Shown above the postings, which are then the evidence for it rather
   * than a list the reader has to do the sums on themselves.
   */
  breakdown?: ReactNode;
  params: DrilldownParams;
}

/** Holds whichever figure is currently open. */
export function useDrilldown() {
  const [request, setRequest] = useState<DrilldownRequest | null>(null);
  const close = useCallback(() => setRequest(null), []);
  return { request, open: setRequest, close };
}

/**
 * An amount that opens the postings behind it.
 *
 * A figure of nothing is left as plain text: there is no posting to show, and
 * a control that opens an empty list reads as though something went missing.
 */
export function Figure({
  value,
  onOpen,
  format = formatNumber,
  className = "",
}: {
  value: number;
  onOpen?: () => void;
  format?: (value: number) => string;
  className?: string;
}) {
  const text = value === 0 ? "—" : format(value);
  if (!onOpen || value === 0) {
    return <span className={className}>{text}</span>;
  }
  return (
    <button
      type="button"
      className={`underline decoration-dotted underline-offset-4 hover:text-[#24504a] ${className}`}
      title="Show the postings behind this figure"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      {text}
    </button>
  );
}

export function DrilldownModal({
  request,
  onClose,
}: {
  request: DrilldownRequest | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={request !== null}
      onClose={onClose}
      size="full"
      title={request?.title ?? "Behind this figure"}
      description="Every posting the figure is the sum of, newest first."
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {request ? <DrilldownBody request={request} /> : null}
    </Modal>
  );
}

/** One posting with the balance as it stood once that posting was made. */
interface DrilldownRow extends DrilldownEntry {
  balance: number;
}

/**
 * The running balance, accumulated oldest-first and then read back in the
 * order the entries are listed — a statement's own column, rather than a
 * total that only makes sense at the bottom. The newest row's balance is
 * therefore the net the footer states, which is the figure drilled into.
 */
function withBalances(entries: DrilldownEntry[]): DrilldownRow[] {
  const rows = new Array<DrilldownRow>(entries.length);
  let running = 0;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    running = Math.round((running + entries[index].signed) * 100) / 100;
    rows[index] = { ...entries[index], balance: running };
  }
  return rows;
}

/**
 * Loads once per request. Mounted only while the modal is open and keyed by
 * the request itself, so reopening a different figure refetches rather than
 * showing the last one's entries.
 */
function DrilldownBody({ request }: { request: DrilldownRequest }) {
  const key = JSON.stringify(request.params);
  const load = useCallback(() => getDrilldown(request.params), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = usePanelData<Drilldown>(load);

  const columns: Column<DrilldownRow>[] = [
    { header: "Date", cell: (row) => formatDate(row.date) },
    { header: "JE No.", cell: (row) => row.entry_no },
    { header: "Reference", cell: (row) => row.reference || "—" },
    {
      // An entry whose transaction has since been removed keeps its place in
      // the ledger — and so in this list — but has no movement left to name.
      header: "Type",
      cell: (row) =>
        row.txn_type ? <Pill tone="grey">{row.txn_type}</Pill> : <span className="muted">—</span>,
    },
    {
      header: "Account",
      cell: (row) => (
        <span title={row.account_name}>
          {row.account_code}
          {row.account_name ? ` · ${row.account_name}` : ""}
        </span>
      ),
    },
    { header: "Narrative", cell: (row) => row.narrative || "—" },
    { header: "Client", cell: (row) => row.client_name || "—" },
    {
      header: "Placement",
      cell: (row) => row.order_number || row.counterparty || "—",
    },
    {
      header: "Debit",
      cell: (row) => (row.side === "DEBIT" ? formatNumber(row.amount) : "—"),
      align: "right",
    },
    {
      header: "Credit",
      cell: (row) => (row.side === "CREDIT" ? formatNumber(row.amount) : "—"),
      align: "right",
    },
    {
      header: "Balance",
      cell: (row) => formatNumber(row.balance),
      align: "right",
    },
  ];

  if (state.forbidden) return <ApiErrorPanel error={state.error} forbidden />;

  return (
    <>
      <ApiErrorPanel error={state.error} />

      {request.caption ? <p className="muted mt-0">{request.caption}</p> : null}

      {request.breakdown ? <div className="mb-3.5">{request.breakdown}</div> : null}

      {state.pending && !state.data ? (
        <p className="muted text-center py-10 m-0">Loading…</p>
      ) : state.data ? (
        <>
          {request.breakdown ? <p className="label mt-0 mb-2">The postings behind it</p> : null}
          <DataTable
            columns={columns}
            rows={withBalances(state.data.entries)}
            rowKey={(row, index) => `${row.entry_no}-${row.account_code}-${index}`}
            empty="Nothing was posted against this figure in the period."
          />

          {/*
            The totals sit against the columns they total, on the right, and
            the count stays on the left where it reads as a caption rather
            than as another figure.

            The last of them is the one that answers "and so what do these
            come to" — which of the two sides that is depends on how the
            list was narrowed, so the server says both which figure and what
            to call it (see movementOf). Debits less credits is deliberately
            not shown: both legs of every transaction are listed unless an
            account or a side was named, and netting them is then always
            nought, which is what made this footer read as though the figure
            above it had nothing to do with the postings below.
          */}
          <div className="flex flex-wrap items-end justify-between gap-3 mt-3.5 pt-3 border-t border-line">
            <span className="muted">
              {state.data.count} posting{state.data.count === 1 ? "" : "s"} ·{" "}
              {state.data.currency}
            </span>
            <div className="flex gap-6 text-right">
              <span>
                <span className="label block">Total debit</span>
                <b className="block">{formatNumber(state.data.total_debit)}</b>
              </span>
              <span>
                <span className="label block">Total credit</span>
                <b className="block">{formatNumber(state.data.total_credit)}</b>
              </span>
              <span>
                <span className="label block">{state.data.movement_label}</span>
                <b className="block">{formatNumber(state.data.movement)}</b>
              </span>
            </div>
          </div>

          {/* Not a footnote: when a list is capped, the totals printed
              directly above it are of what is listed and not of the figure
              the reader clicked to get here. Saying that quietly is how a
              drill-down comes to be trusted for a number it never had. */}
          {state.data.truncated ? (
            <p className="alert-line mt-3 mb-0 text-negative">
              <span>
                Showing the first {state.data.limit.toLocaleString()} postings only — there are
                more behind this figure. The totals above are of what is listed here, not of the
                figure this was opened from. Narrow the dates or the account to see the rest.
              </span>
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
