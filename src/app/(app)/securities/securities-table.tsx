"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  approveSecurity,
  retireSecurity,
  setShariahStatus,
  suspendSecurity,
} from "@/lib/api/market-data";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatNumber, formatPeriodDate } from "@/lib/format";
import type { Security } from "@/lib/types";

/**
 * The master, what can be traded first. The column that matters is Gates:
 * both the firm's approval and the Shariah screen have to pass, and showing
 * them separately is the only way a reader can tell which one is holding an
 * instrument back.
 */
export function SecuritiesTable({ securities }: { securities: Security[] }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);

  const columns: Column<Security>[] = [
    {
      header: "Code",
      cell: (row) => (
        <>
          {row.code}
          {row.isin ? <span className="muted block">{row.isin}</span> : null}
        </>
      ),
    },
    {
      header: "Instrument",
      cell: (row) => (
        <>
          {row.name}
          <span className="muted block">
            {row.asset_class?.name ?? row.asset_class_code} · {row.instrument_type}
          </span>
        </>
      ),
    },
    { header: "Issuer", cell: (row) => row.issuer?.name ?? "—" },
    { header: "Ccy", cell: (row) => row.currency },
    {
      header: "Terms",
      align: "right",
      cell: (row) =>
        row.profit_rate_pct ? (
          <>
            {formatNumber(row.profit_rate_pct)}%
            <span className="muted block">
              {row.distribution_frequency ? `${row.distribution_frequency}x/yr` : "no schedule"}
              {row.day_count_convention ? ` · ${row.day_count_convention}` : ""}
            </span>
          </>
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      header: "Matures",
      cell: (row) =>
        row.maturity_date ? (
          <>
            {formatPeriodDate(row.maturity_date)}
            {typeof row.days_to_maturity === "number" ? (
              <span className="muted block">{row.days_to_maturity}d</span>
            ) : null}
          </>
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      header: "Settles",
      align: "right",
      cell: (row) => (
        <>
          T+{row.settlement_days}
          {row.settlement_note?.includes("no cycle") ? (
            <span className="block">
              <Pill tone="amber">No cycle set</Pill>
            </span>
          ) : null}
        </>
      ),
    },
    {
      header: "Gates",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          <StatusPill status={row.universe_status} />
          <Pill
            tone={
              row.shariah_status === "APPROVED"
                ? "green"
                : row.shariah_status === "EXCLUDED"
                  ? "red"
                  : "amber"
            }
          >
            {row.shariah_status === "APPROVED" ? "Shariah ✓" : `Shariah ${titleCase(row.shariah_status)}`}
          </Pill>
          {row.tradeable ? <Pill tone="green">Tradeable</Pill> : null}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={securities}
      rowKey={(row) => row.id}
      empty="Nothing on the master yet. Add an issuer, then the instruments it issues."
      expandedKey={expanded}
      onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
      renderExpanded={(row) => (
        <SecurityActions
          security={row}
          can={can}
          actorID={user.id}
          onDone={() => router.refresh()}
        />
      )}
    />
  );
}

function SecurityActions({
  security,
  can,
  actorID,
  onDone,
}: {
  security: Security;
  can: (permission: string) => boolean;
  actorID: number;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [shariah, setShariah] = useState(security.shariah_status);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // The separation the service enforces, stated here so a disabled button
  // explains itself rather than looking broken.
  const addedIt = security.created_by_user_id === actorID;
  const canApprove = can(PERMISSIONS.securitiesApprove);
  const mayApprove = canApprove && !addedIt;
  const canScreen = can(PERMISSIONS.shariahReview);

  async function run(label: string, action: () => Promise<unknown>) {
    setError(null);
    setPending(label);
    try {
      await action();
      setNote("");
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="text-xs">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-3 m-0 mb-2">
        <Detail label="Market" value={security.market_code} />
        <Detail label="Quotation" value={quotationLabel(security.price_quotation)} />
        <Detail label="IFRS" value={security.ifrs_classification} />
        <Detail
          label="Face value"
          value={security.face_value ? formatNumber(security.face_value) : "—"}
        />
        <Detail label="Withholding" value={`${formatNumber(security.withholding_rate_pct)}%`} />
        <Detail label="Added by" value={security.created_by_name ?? "—"} />
        <Detail
          label="Approved by"
          value={
            security.approved_by_name
              ? `${security.approved_by_name}${security.approved_at ? ` · ${formatPeriodDate(security.approved_at)}` : ""}`
              : "Not approved"
          }
        />
        <Detail label="Shariah note" value={security.shariah_note || "—"} />
        <Detail label="Status note" value={security.status_note || "—"} />
      </dl>

      <FormError message={error} />

      <FormGrid>
        <Field
          label="Note"
          hint={
            addedIt
              ? "You added this instrument, so you cannot approve it."
              : "Required to suspend or retire; optional on approval."
          }
        >
          <Input value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        {canScreen ? (
          <Field label="Shariah screen" hint="Excluding suspends trading without retiring it.">
            <Select value={shariah} onChange={(event) => setShariah(event.target.value)}>
              <option value="UNDER_REVIEW">Under review</option>
              <option value="APPROVED">Approved</option>
              <option value="EXCLUDED">Excluded</option>
            </Select>
          </Field>
        ) : null}
      </FormGrid>

      <div className="flex gap-2 mt-2 flex-wrap">
        {security.universe_status !== "APPROVED" && security.universe_status !== "RETIRED" ? (
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={!mayApprove || pending !== null}
            title={
              !canApprove
                ? `Requires the ${PERMISSIONS.securitiesApprove} permission`
                : addedIt
                  ? "Whoever added a security cannot also approve it for trading"
                  : undefined
            }
            onClick={() => run("approve the security", () => approveSecurity(security.id, note))}
          >
            {pending === "approve the security" ? "Approving…" : "Approve for trading"}
          </button>
        ) : null}

        {security.universe_status === "APPROVED" ? (
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={!canApprove || pending !== null || note.trim().length < 10}
            onClick={() => run("suspend the security", () => suspendSecurity(security.id, note.trim()))}
          >
            {pending === "suspend the security" ? "Suspending…" : "Suspend"}
          </button>
        ) : null}

        {security.universe_status !== "RETIRED" ? (
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={!canApprove || pending !== null || note.trim().length < 10}
            title="Matured, redeemed or sold down. The row stays on the master."
            onClick={() => run("retire the security", () => retireSecurity(security.id, note.trim()))}
          >
            {pending === "retire the security" ? "Retiring…" : "Retire"}
          </button>
        ) : null}

        {canScreen && shariah !== security.shariah_status ? (
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={pending !== null}
            onClick={() =>
              run("set the Shariah status", () =>
                setShariahStatus(security.id, shariah, note.trim() || undefined),
              )
            }
          >
            {pending === "set the Shariah status" ? "Saving…" : `Record Shariah: ${titleCase(shariah)}`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="m-0 text-xs">{value}</dd>
    </div>
  );
}

function quotationLabel(quotation: string): string {
  if (quotation === "PCT_PAR") return "Percent of par";
  if (quotation === "YIELD") return "Yield";
  return "Per unit";
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}
