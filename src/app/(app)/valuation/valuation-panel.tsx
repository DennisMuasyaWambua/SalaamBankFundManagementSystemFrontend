"use client";

import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { CheckLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { runValuation } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatKsh } from "@/lib/format";
import type { ValuationResult } from "@/lib/types";

export function ValuationPanel() {
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosRead);
  const [result, setResult] = useState<ValuationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onRun() {
    setError(null);
    setPending(true);
    try {
      setResult(await runValuation());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Valuation failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Valuation & NAV"
        description="Total the book and check the controls that gate a final NAV."
        actions={
          <>
            <DataSourceNote live endpoint="POST /api/valuation/run" />
            <button
              type="button"
              className="btn-primary"
              onClick={allowed ? onRun : undefined}
              disabled={!allowed || pending}
              title={allowed ? undefined : `Requires the ${PERMISSIONS.portfoliosRead} permission`}
            >
              {pending ? "Running…" : "Run Valuation"}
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
            <KpiCard label="Gross Assets" value={formatKsh(result.gross_assets)} />
            <KpiCard
              label="Invested"
              value={formatKsh(result.invested)}
              hint={`${formatKsh(result.cash_balance)} in cash`}
            />
            <KpiCard label="Net Asset Value" value={formatKsh(result.net_asset_value)} />
          </Grid>

          <Card title="Valuation Controls" className="mt-3.5">
            {result.controls.map((control) => (
              <CheckLine key={control.label} tone={control.passed ? "ok" : "warn"}>
                {control.label} — <span className="muted">{control.detail}</span>
              </CheckLine>
            ))}
          </Card>
        </>
      ) : (
        <Card>
          <p className="muted py-10 text-center m-0">
            Run the valuation to total portfolio balances and check the pre-conditions for signing
            off a NAV.
          </p>
        </Card>
      )}
    </>
  );
}
