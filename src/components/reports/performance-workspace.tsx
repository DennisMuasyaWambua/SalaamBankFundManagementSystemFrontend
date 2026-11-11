"use client";

import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { ApiError } from "@/lib/api/http";
import { fetchPortfolioPerformance } from "@/lib/api/performance";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type {
  Benchmark,
  PerformanceSubPeriod,
  PortfolioPerformance,
  PortfolioSummary,
} from "@/lib/types";

/**
 * What a mandate returned, and how that compares to its benchmark.
 *
 * Two returns, because the guide (§6) requires two and they answer
 * different questions: the time-weighted return measures the manager, since
 * it removes the effect of money the client moved in and out, and the
 * money-weighted return measures the client's own experience, since when
 * they funded it changes what they got.
 *
 * Every figure comes off the server. Nothing is recomputed here — the guide
 * asks that both formulas be confirmed with the business before they are
 * built, and a second implementation in the browser would be a second thing
 * to confirm and a second thing to get wrong.
 */
export function PerformanceWorkspace({
  portfolios,
  benchmarks,
}: {
  portfolios: PortfolioSummary[];
  benchmarks: Benchmark[];
}) {
  const [portfolioID, setPortfolioID] = useState(portfolios[0]?.id ?? "");
  const [benchmarkID, setBenchmarkID] = useState("");
  const [from, setFrom] = useState(() => {
    const start = new Date();
    start.setFullYear(start.getFullYear() - 1);
    return start.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [result, setResult] = useState<PortfolioPerformance | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function measure() {
    if (!portfolioID) {
      setError("Choose a portfolio to measure.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(
        await fetchPortfolioPerformance(portfolioID, {
          from,
          to,
          benchmarkID: benchmarkID || undefined,
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The return could not be measured");
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card title="Measure">
        <FormGrid>
          <Field label="Portfolio">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              {portfolios.length === 0 ? <option value="">No portfolio on file</option> : null}
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                  {portfolio.client_name ? ` · ${portfolio.client_name}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Benchmark"
            hint="Left blank, no comparison is shown — rather than one against an index nobody chose."
          >
            <Select value={benchmarkID} onChange={(event) => setBenchmarkID(event.target.value)}>
              <option value="">No benchmark</option>
              {benchmarks.map((benchmark) => (
                <option key={benchmark.id} value={benchmark.id}>
                  {benchmark.code} — {benchmark.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From">
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </Field>
        </FormGrid>
        <div className="mt-3">
          <button type="button" className="btn-primary" disabled={busy} onClick={measure}>
            {busy ? "Measuring…" : "Measure return"}
          </button>
        </div>
        <FormError message={error} />
      </Card>

      {result ? <PerformanceResult result={result} /> : null}
    </>
  );
}

function PerformanceResult({ result }: { result: PortfolioPerformance }) {
  const computed = result.twr_pct !== null || result.mwr_pct !== null;

  return (
    <>
      <Grid cols={4} className="mt-3.5">
        <KpiCard
          label="Time-weighted"
          value={pct(result.twr_pct)}
          tone={toneFor(result.twr_pct)}
          hint={
            result.twr_annualised_pct !== null
              ? `${pct(result.twr_annualised_pct)} annualised · the manager's measure`
              : "The manager's measure"
          }
        />
        <KpiCard
          label="Money-weighted"
          value={pct(result.mwr_pct)}
          tone={toneFor(result.mwr_pct)}
          hint="Annualised · the client's own experience"
        />
        <KpiCard
          label={`Gain / loss (${result.currency})`}
          value={formatMoney(result.gain_loss, result.currency)}
          tone={result.gain_loss < 0 ? "negative" : "positive"}
          hint="Closing less opening less what the client paid in"
        />
        <KpiCard
          label="Against benchmark"
          value={result.benchmark ? pct(result.benchmark.excess_pct) : "—"}
          tone={result.benchmark ? toneFor(result.benchmark.excess_pct) : "neutral"}
          hint={
            result.benchmark
              ? `${result.benchmark.benchmark_code} returned ${pct(result.benchmark.return_pct)}`
              : "No benchmark chosen"
          }
        />
      </Grid>

      {result.warnings.length > 0 ? (
        <Card className="mt-3.5" title={computed ? "Read this alongside the figures" : "No return could be measured"}>
          <ul className="m-0 pl-5">
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card
        className="mt-3.5"
        title="The window"
        action={
          <span className="muted">
            {formatDate(result.from)} → {formatDate(result.to)}
          </span>
        }
      >
        <Grid cols={4}>
          <KpiCard
            label="Opening value"
            value={formatMoney(result.opening_value, result.currency)}
          />
          <KpiCard
            label="Closing value"
            value={formatMoney(result.closing_value, result.currency)}
          />
          <KpiCard
            label="Client money in / out"
            value={formatMoney(result.net_flows, result.currency)}
            hint={`${formatMoney(result.deposits, result.currency)} in, ${formatMoney(result.withdrawals, result.currency)} out`}
          />
          <KpiCard
            label="Valuation points"
            value={formatNumber(result.valuation_points)}
            hint={
              result.draft_points > 0
                ? `${formatNumber(result.draft_points)} still draft`
                : "All final"
            }
          />
        </Grid>
      </Card>

      {result.sub_periods.length > 0 ? (
        <Card
          className="mt-3.5"
          title="How the time-weighted return was chain-linked"
          action={<span className="muted">One leg per valuation point</span>}
        >
          <p className="muted mt-0">
            Each leg is measured on the capital it opened with, and the legs are multiplied
            together. That is what removes the effect of client money: a deposit joins the next
            leg&rsquo;s opening value rather than counting as a return on the one it landed in.
          </p>
          <DataTable
            columns={legColumns(result.currency)}
            rows={result.sub_periods}
            rowKey={(row) => `${row.from}-${row.to}`}
            empty="No leg to show."
          />
        </Card>
      ) : null}

      <Card className="mt-3.5" title="What these figures were computed on">
        <p className="mt-0">
          <Pill tone="amber">Formulas not yet confirmed</Pill>{" "}
          <span className="muted">
            The guide asks that both return formulas be agreed with the business, with a worked
            example, before they are relied on. The conventions below are the standard ones and are
            covered by worked-example tests, but nobody has signed them off — so treat these as
            provisional until somebody does.
          </span>
        </p>
        <dl className="m-0">
          <dt className="font-semibold">Time-weighted</dt>
          <dd className="muted ml-0 mb-2">{result.twr_basis}</dd>
          <dt className="font-semibold">Money-weighted</dt>
          <dd className="muted ml-0 mb-0">{result.mwr_basis}</dd>
        </dl>
      </Card>
    </>
  );
}

/** A percentage, or a dash where the window could not carry one. */
function pct(value: number | null): string {
  if (value === null || value === undefined) return "—";
  return `${value.toFixed(2)}%`;
}

function toneFor(value: number | null): "neutral" | "positive" | "negative" {
  if (value === null || value === undefined) return "neutral";
  return value < 0 ? "negative" : "positive";
}

const legColumns = (currency: string): Column<PerformanceSubPeriod>[] => [
  {
    header: "Leg",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {formatDate(row.from)} → {formatDate(row.to)}
      </span>
    ),
  },
  {
    header: `Opened on (${currency})`,
    cell: (row) => formatMoney(row.opening_value, currency),
    align: "right",
  },
  {
    header: `Closed on (${currency})`,
    cell: (row) => formatMoney(row.closing_value, currency),
    align: "right",
  },
  {
    header: `Client money (${currency})`,
    cell: (row) =>
      row.net_flow === 0 ? (
        <span className="muted">—</span>
      ) : (
        formatMoney(row.net_flow, currency)
      ),
    align: "right",
  },
  {
    header: "Return",
    cell: (row) => (
      <span className={row.return_pct < 0 ? "text-negative" : ""}>
        {row.return_pct.toFixed(4)}%
      </span>
    ),
    align: "right",
  },
];
