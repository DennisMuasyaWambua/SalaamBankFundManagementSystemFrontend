"use client";

import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { runReconciliation } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatKsh } from "@/lib/format";
import type { ReconciliationLine, ReconciliationResult } from "@/lib/types";

const columns: Column<ReconciliationLine>[] = [
  { header: "Portfolio", cell: (row) => row.portfolio_name },
  { header: "Client", cell: (row) => row.client_name || "—" },
  { header: "Custodian", cell: (row) => row.custodian || "—" },
  { header: "Ledger invested", cell: (row) => formatKsh(row.ledger_aum - row.cash_balance), align: "right" },
  { header: "Approved orders", cell: (row) => formatKsh(row.order_position), align: "right" },
  { header: "Difference", cell: (row) => formatKsh(row.difference), align: "right" },
  {
    header: "Result",
    cell: (row) =>
      row.matched ? <Pill tone="green">Matched</Pill> : <Pill tone="amber">Exception</Pill>,
  },
  { header: "Reason", cell: (row) => row.reason || "—" },
];

export function ReconciliationPanel() {
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosRead);
  const [result, setResult] = useState<ReconciliationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onRun() {
    setError(null);
    setPending(true);
    try {
      setResult(await runReconciliation());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Reconciliation failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Custody & Reconciliation"
        description="Reconcile the internal ledger against the positions approved orders imply."
        actions={
          <>
            <DataSourceNote live endpoint="POST /api/reconciliation/run" />
            <button
              type="button"
              className="btn-primary"
              onClick={allowed ? onRun : undefined}
              disabled={!allowed || pending}
              title={allowed ? undefined : `Requires the ${PERMISSIONS.portfoliosRead} permission`}
            >
              {pending ? "Running…" : "Run Reconciliation"}
            </button>
          </>
        }
      />

      {error ? (
        <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
          {error}
        </p>
      ) : null}

      {result ? (
        <>
          <Grid cols={3}>
            <KpiCard label="Matched" value={result.matched} tone="positive" />
            <KpiCard
              label="Exceptions"
              value={result.exceptions}
              tone={result.exceptions > 0 ? "negative" : "positive"}
            />
            <KpiCard
              label="Run at"
              value={new Date(result.run_at).toLocaleTimeString("en-KE")}
              hint="Internal ledger vs approved positions"
            />
          </Grid>

          <Card className="mt-3.5">
            <DataTable
              columns={columns}
              rows={result.lines}
              rowKey={(row) => row.portfolio_id}
              empty="No portfolios to reconcile."
            />
          </Card>
        </>
      ) : (
        <Card>
          <p className="muted py-10 text-center m-0">
            Run the reconciliation to compare each portfolio&apos;s recorded balances against the
            positions its approved orders imply. Reconciling against an external custodian statement
            needs that statement ingested first.
          </p>
        </Card>
      )}
    </>
  );
}
