"use client";

import { useEffect, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  finaliseValuation,
  getValuation,
  listValuations,
  runPortfolioValuation,
} from "@/lib/api/valuation";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  Portfolio,
  PortfolioValuation,
  PortfolioValuationLine,
  ValuationRunReport,
} from "@/lib/types";

/**
 * One portfolio's NAV on a date, and everything it was struck on.
 *
 * Deliberately on the same screen as the firm's control totals above, because
 * the two are easy to mistake for each other and the distinction matters: the
 * panel above totals the firm's own book and checks the pre-conditions for
 * signing anything off, while this is the client's own mandate — one NAV per
 * portfolio per date, which is the figure a statement and the CMA return are
 * both read off.
 *
 * The run is dry by default. A committed run posts the revaluation journal,
 * which moves the book, so it needs a named second signature — and the NAV is
 * signed off separately again, by someone other than whoever ran it.
 */
export function PortfolioNavWorkspace({ portfolios }: { portfolios: Portfolio[] }) {
  const { can, user } = useAuth();
  const canRun = can(PERMISSIONS.valuationRun);
  const canFinalise = can(PERMISSIONS.valuationFinalise);

  const [portfolioID, setPortfolioID] = useState(portfolios[0]?.id ?? "");
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [checkerID, setCheckerID] = useState("");

  const [report, setReport] = useState<ValuationRunReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // The valuations on file for the portfolio, keyed by what was asked for, so
  // a reply for a portfolio the reader has moved on from is ignored rather
  // than briefly rendered.
  const [history, setHistory] = useState<{
    key: string;
    valuations: PortfolioValuation[];
    error: string | null;
  } | null>(null);
  const [opened, setOpened] = useState<PortfolioValuation | null>(null);

  const key = portfolioID;
  const current = history && history.key === key ? history : null;
  const valuations = current?.valuations ?? [];

  useEffect(() => {
    if (!portfolioID) return;

    let cancelled = false;
    void (async () => {
      try {
        const rows = await listValuations({ portfolioId: portfolioID, includeSuperseded: true });
        if (cancelled) return;
        setHistory({ key, valuations: rows, error: null });
      } catch (cause) {
        if (cancelled) return;
        setHistory({
          key,
          valuations: [],
          error: cause instanceof ApiError ? cause.message : "Could not read the valuations",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
    // `note` is in here on purpose: a run or a sign-off sets it, and that is
    // the signal the list on file has changed and should be read again.
  }, [portfolioID, key, note]);

  async function run(dryRun: boolean) {
    setError(null);
    setNote(null);
    setPending(dryRun ? "dry" : "commit");
    try {
      const result = await runPortfolioValuation({
        as_of: asOf,
        portfolio_ids: portfolioID ? [portfolioID] : undefined,
        dry_run: dryRun,
        checker_user_id: dryRun ? undefined : Number(checkerID) || undefined,
      });
      setReport(result);
      setNote(
        dryRun
          ? "Nothing written. This is what a committed run would produce."
          : summariseRun(result),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The valuation could not be run");
    } finally {
      setPending(null);
    }
  }

  const result = report?.results?.[0] ?? null;

  return (
    <>
      <Card title="Portfolio NAV" className="mt-3.5">
        <p className="muted mt-0">
          One NAV per portfolio per date. Every input is stored on the valuation — the quantity
          replayed, the exact price row each holding was struck on, its age, and the FX rate — so
          the figure can be reproduced to the cent next year. A re-run on unchanged inputs writes
          nothing; a re-run after a corrected price supersedes the old valuation and posts only the
          difference.
        </p>

        <FormGrid>
          <Field label="Portfolio">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">Every portfolio with ledger activity</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="As at">
            <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
          </Field>
          {canRun ? (
            <Field
              label="Checked by"
              hint="Needed only to commit: the revaluation journal moves the book, so it carries a second name. Not you."
            >
              <Input
                inputMode="numeric"
                value={checkerID}
                onChange={(event) => setCheckerID(event.target.value)}
                placeholder="User id"
              />
            </Field>
          ) : null}
        </FormGrid>

        <FormError message={error} />
        <FormSuccess message={note} />

        {canRun ? (
          <div className="flex gap-2 mt-2">
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={pending !== null}
              onClick={() => void run(true)}
            >
              {pending === "dry" ? "Valuing…" : "Value it — write nothing"}
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending !== null || checkerID.trim() === ""}
              onClick={() => void run(false)}
            >
              {pending === "commit" ? "Posting…" : "Value it and post the revaluation"}
            </button>
          </div>
        ) : (
          <p className="muted">
            Reading only — running a valuation needs the {PERMISSIONS.valuationRun} permission.
          </p>
        )}
      </Card>

      {result ? (
        <Grid cols={4}>
          <KpiCard
            label="Net asset value"
            value={result.net_asset_value ? formatNumber(Number(result.net_asset_value)) : "—"}
            hint={`${result.holdings} ${result.holdings === 1 ? "holding" : "holdings"} as at ${report?.as_of}`}
          />
          <KpiCard
            label="NAV per unit"
            value={result.nav_per_unit ?? "—"}
            hint={result.nav_per_unit ? "Six decimals" : "No units in issue — a segregated mandate"}
          />
          <KpiCard
            label="Price exceptions"
            value={result.price_exceptions}
            tone={result.hard_price_exceptions > 0 ? "negative" : "neutral"}
            hint={
              result.hard_price_exceptions > 0
                ? `${result.hard_price_exceptions} on a hard class — this NAV cannot be signed off`
                : "Nothing priced outside its window"
            }
          />
          <KpiCard
            label="Revaluation posted"
            value={
              result.revaluation_posted && result.revaluation_delta
                ? formatNumber(Number(result.revaluation_delta))
                : report?.dry_run
                  ? "—"
                  : "Nothing"
            }
            hint={
              result.unchanged
                ? "Unchanged — the inputs hash matched"
                : "The movement since the last valuation, not the whole gain"
            }
          />
        </Grid>
      ) : null}

      <Card title="Valuations on file" className="mt-3.5">
        <p className="muted mt-0">
          Superseded rows are kept, and shown: a client statement printed last month was printed
          from one of them, and it has to stay readable. Open a row to see what each holding was
          struck on.
        </p>
        <FormError message={current?.error ?? null} />
        <DataTable
          columns={valuationColumns}
          rows={valuations}
          rowKey={(row) => row.id}
          empty={portfolioID ? "No valuation on file for this portfolio." : "Pick a portfolio."}
          expandedKey={opened?.id ?? null}
          onRowClick={(row) => {
            if (opened?.id === row.id) {
              setOpened(null);
              return;
            }
            void (async () => {
              try {
                setOpened(await getValuation(row.id));
              } catch {
                setOpened(row);
              }
            })();
          }}
          renderExpanded={(row) => (
            <ValuationDetail
              valuation={opened?.id === row.id ? opened : row}
              canFinalise={canFinalise}
              ranItMyself={row.computed_by_user_id === (user?.id ?? 0)}
              onDone={(message) => setNote(message)}
            />
          )}
        />
      </Card>
    </>
  );
}

function ValuationDetail({
  valuation,
  canFinalise,
  ranItMyself,
  onDone,
}: {
  valuation: PortfolioValuation;
  canFinalise: boolean;
  ranItMyself: boolean;
  onDone: (message: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // The separation the server enforces, stated here so a reader knows why the
  // button is absent rather than guessing at a permissions problem.
  const maySignOff =
    canFinalise && !ranItMyself && valuation.status === "DRAFT" && valuation.hard_price_exceptions === 0;

  return (
    <div>
      <Grid cols={4}>
        <KpiCard label="Investments" value={formatNumber(Number(valuation.investments_market_value))} />
        <KpiCard
          label="Accrued profit"
          value={formatNumber(Number(valuation.accrued_profit))}
          hint="Added from the ledger, not from the price"
        />
        <KpiCard label="Settled cash" value={formatNumber(Number(valuation.settled_cash))} />
        <KpiCard
          label="Accrued fees"
          value={formatNumber(Number(valuation.accrued_fees))}
          hint="Earned, not yet invoiced — the NAV is after it"
        />
      </Grid>

      <p className="muted mt-2">
        Engine {valuation.engine_version} · inputs{" "}
        <span title={valuation.inputs_sha256}>{valuation.inputs_sha256.slice(0, 12)}…</span> · run{" "}
        {formatDateTime(valuation.computed_at)}
        {valuation.finalised_at
          ? ` · signed off by ${valuation.finalised_by_name ?? "—"} on ${formatDateTime(valuation.finalised_at)}`
          : ""}
      </p>

      {valuation.lines && valuation.lines.length > 0 ? (
        <DataTable
          columns={lineColumns}
          rows={valuation.lines}
          rowKey={(row) => row.security_id}
          empty="No holdings."
        />
      ) : (
        <p className="muted">No lines stored.</p>
      )}

      {valuation.status === "DRAFT" && valuation.hard_price_exceptions > 0 ? (
        <p className="muted">
          {valuation.hard_price_exceptions} of these holdings are priced outside their class&apos;s
          window. Price them, or raise an override, then re-run — a NAV struck on a price nobody is
          allowed to value on is not a figure to sign off.
        </p>
      ) : null}

      {valuation.status === "DRAFT" && ranItMyself && canFinalise ? (
        <p className="muted">
          You ran this one, so somebody else has to sign it off. A NAV one person can both produce
          and approve is a NAV nobody checked.
        </p>
      ) : null}

      <FormError message={error} />

      {maySignOff ? (
        <button
          type="button"
          className="btn-primary text-xs mt-2"
          disabled={pending}
          onClick={() => {
            setError(null);
            setPending(true);
            void (async () => {
              try {
                await finaliseValuation(valuation.id);
                onDone(`NAV as at ${valuation.as_of} is now the figure of record.`);
              } catch (cause) {
                setError(
                  cause instanceof ApiError ? cause.message : "Could not sign the valuation off",
                );
              } finally {
                setPending(false);
              }
            })();
          }}
        >
          {pending ? "Signing off…" : "Sign it off as the figure of record"}
        </button>
      ) : null}
    </div>
  );
}

function summariseRun(report: ValuationRunReport): string {
  const parts: string[] = [`${report.valued} valued`];
  if (report.unchanged > 0) parts.push(`${report.unchanged} unchanged`);
  if (report.failed > 0) parts.push(`${report.failed} could not be valued`);
  return parts.join(", ") + ".";
}

const valuationColumns: Column<PortfolioValuation>[] = [
  { header: "As at", cell: (row) => formatPeriodDate(row.as_of) },
  {
    header: "NAV",
    align: "right",
    cell: (row) => <strong>{formatNumber(Number(row.net_asset_value))}</strong>,
  },
  {
    header: "Per unit",
    align: "right",
    cell: (row) => row.nav_per_unit ?? <span className="muted">—</span>,
  },
  {
    header: "Priced on",
    cell: (row) =>
      row.hard_price_exceptions > 0 ? (
        <Pill tone="red">{row.hard_price_exceptions} hard exceptions</Pill>
      ) : row.price_exception_count > 0 ? (
        <Pill tone="amber">{row.price_exception_count} stale</Pill>
      ) : (
        <Pill tone="green">Clean prices</Pill>
      ),
  },
  {
    header: "",
    cell: (row) =>
      row.status === "FINAL" ? (
        <Pill tone="green">Figure of record</Pill>
      ) : row.status === "SUPERSEDED" ? (
        <Pill tone="grey">Superseded</Pill>
      ) : (
        <Pill tone="amber">Draft</Pill>
      ),
  },
];

const lineColumns: Column<PortfolioValuationLine>[] = [
  {
    header: "Security",
    cell: (row) => (
      <>
        {row.security_code || row.security_id.slice(0, 8)}
        <span className="muted block">{row.asset_class_code}</span>
      </>
    ),
  },
  { header: "Quantity", align: "right", cell: (row) => formatNumber(Number(row.quantity)) },
  {
    header: "Price",
    align: "right",
    cell: (row) => (
      <>
        {row.market_price}
        <span className="muted block">
          {row.quotation === "PCT_PAR" ? "per 100 nominal" : "per unit"}
        </span>
      </>
    ),
  },
  {
    header: "Priced",
    cell: (row) =>
      row.price_date ? (
        <>
          {formatPeriodDate(row.price_date)}
          {row.price_age_days > 0 ? (
            <span className="muted block">{row.price_age_days} business days old</span>
          ) : null}
        </>
      ) : (
        <Pill tone="red">No price</Pill>
      ),
  },
  { header: "Market value", align: "right", cell: (row) => formatNumber(Number(row.market_value)) },
  {
    header: "Accrued",
    align: "right",
    cell: (row) => {
      const accrued = Number(row.accrued_profit);
      if (accrued === 0) return <span className="muted">—</span>;
      return formatNumber(accrued);
    },
  },
  {
    header: "FX",
    align: "right",
    cell: (row) =>
      Number(row.fx_rate) === 1 ? <span className="muted">—</span> : row.fx_rate,
  },
  {
    header: "In base",
    align: "right",
    cell: (row) => <strong>{formatNumber(Number(row.market_value_base))}</strong>,
  },
  {
    header: "Unrealised",
    align: "right",
    cell: (row) => {
      const unrealised = Number(row.unrealised_pnl);
      if (unrealised === 0) return <span className="muted">—</span>;
      return (
        <span className={unrealised > 0 ? "text-positive" : "text-negative"}>
          {formatNumber(unrealised)}
        </span>
      );
    },
  },
];
