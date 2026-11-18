"use client";

import { useEffect, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { getLedgerCash, getPositions, getTrialBalance } from "@/lib/api/ledger";
import { ApiError } from "@/lib/api/http";
import { formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  DerivedPosition,
  LedgerCashPosition,
  LedgerTrialBalance,
  Portfolio,
} from "@/lib/types";

/**
 * One portfolio's holdings and cash, on either basis, as at a date.
 *
 * Everything is fetched on the client rather than server-rendered because the
 * basis and the as-at date are what a reader changes constantly — the whole
 * use of the screen is comparing one against the other, and a round trip
 * through a server component for each would make that unusable.
 */
export function PositionsWorkspace({ portfolios }: { portfolios: Portfolio[] }) {
  const [portfolioID, setPortfolioID] = useState(portfolios[0]?.id ?? "");
  const [basis, setBasis] = useState("TRADE_DATE");
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));

  // One keyed result rather than a state per figure, and nothing set
  // synchronously in the effect: what is on screen is derived from whether
  // the stored result was fetched for the parameters currently selected.
  // Same shape as global-search.tsx, and it means a stale reply for a
  // portfolio the reader has already moved on from is ignored rather than
  // briefly rendered.
  const [result, setResult] = useState<{
    key: string;
    positions: DerivedPosition[];
    cash: LedgerCashPosition[];
    balance: LedgerTrialBalance | null;
    error: string | null;
  } | null>(null);

  const key = `${portfolioID}|${basis}|${asOf}`;
  const current = result && result.key === key ? result : null;
  const loading = portfolioID !== "" && current === null;
  const positions = current?.positions ?? [];
  const cash = current?.cash ?? [];
  const balance = current?.balance ?? null;
  const error = current?.error ?? null;

  useEffect(() => {
    if (!portfolioID) return;

    let cancelled = false;
    void (async () => {
      try {
        const [derivedPositions, derivedCash, trialBalance] = await Promise.all([
          getPositions(portfolioID, { asOf, basis }),
          getLedgerCash(portfolioID, { asOf, basis }),
          getTrialBalance({ portfolioID, asOf }),
        ]);
        if (cancelled) return;
        setResult({
          key,
          positions: derivedPositions,
          cash: derivedCash,
          balance: trialBalance,
          error: null,
        });
      } catch (cause) {
        if (cancelled) return;
        setResult({
          key,
          positions: [],
          cash: [],
          balance: null,
          error: cause instanceof ApiError ? cause.message : "Could not read the ledger",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [portfolioID, basis, asOf, key]);

  const settled = cash.reduce((total, row) => total + Number(row.settled_cash), 0);
  const projected = cash.reduce((total, row) => total + Number(row.projected_cash), 0);
  const cost = positions.reduce((total, row) => total + Number(row.cost_base), 0);
  const inFlight = projected - settled;

  return (
    <>
      <Card title="What to show" className="mt-3.5">
        <FormGrid>
          <Field label="Portfolio">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">Pick a portfolio…</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Basis"
            hint="Trade date is what is held. Settlement date is what has actually moved — the custodian's own view."
          >
            <Select value={basis} onChange={(event) => setBasis(event.target.value)}>
              <option value="TRADE_DATE">Trade date — what is held</option>
              <option value="SETTLEMENT_DATE">Settlement date — what has moved</option>
            </Select>
          </Field>
          <Field label="As at">
            <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
          </Field>
        </FormGrid>
      </Card>

      <FormError message={error} />

      {portfolioID ? (
        <>
          <Grid cols={4}>
            <KpiCard
              label="Holdings at cost"
              value={formatNumber(cost)}
              hint={`${positions.length} ${
                positions.length === 1 ? "security" : "securities"
              }`}
            />
            <KpiCard
              label="Settled cash"
              value={formatNumber(settled)}
              hint="Money that has actually arrived"
            />
            <KpiCard
              label="In flight"
              value={formatNumber(inFlight)}
              tone={inFlight === 0 ? "neutral" : "negative"}
              hint="Trades done, cash not yet moved"
            />
            <KpiCard
              label="Trial balance"
              value={balance ? (balance.balanced ? "Balanced" : "Out") : "—"}
              tone={balance ? (balance.balanced ? "positive" : "negative") : "neutral"}
              hint={balance ? `Difference ${balance.difference}` : "Reading…"}
            />
          </Grid>

          <Card title={`Holdings — ${basisLabel(basis)}`} className="mt-3.5">
            <p className="muted mt-0">
              Replayed from the ledger on every read, so the quantity and the cost cannot disagree
              with the entries behind them. Cost comes off a disposal in proportion to what was
              carried at that moment, never average cost times quantity.
            </p>
            {loading ? (
              <p className="muted">Replaying the ledger…</p>
            ) : (
              <DataTable
                columns={positionColumns}
                rows={positions}
                rowKey={(row) => row.security_id}
                empty={
                  basis === "SETTLEMENT_DATE"
                    ? "Nothing has settled as at this date. Try the trade-date basis — a trade done but not settled shows there."
                    : "No holdings as at this date."
                }
              />
            )}
          </Card>

          <Card title="Cash" className="mt-3.5">
            <p className="muted mt-0">
              Settled is money that has arrived; the pending columns are trades done whose cash has
              not moved. A withdrawal is checked against settled cash only.
            </p>
            {loading ? (
              <p className="muted">Reading the ledger…</p>
            ) : (
              <DataTable
                columns={cashColumns}
                rows={cash}
                rowKey={(row) => row.currency}
                empty="No cash movements as at this date."
              />
            )}
          </Card>
        </>
      ) : (
        <Card className="mt-3.5">
          <p className="muted m-0">Pick a portfolio to read its holdings and cash.</p>
        </Card>
      )}
    </>
  );
}

const positionColumns: Column<DerivedPosition>[] = [
  {
    header: "Security",
    cell: (row) => (
      <>
        {row.security_code ?? row.security_id.slice(0, 8)}
        {row.security_name ? <span className="muted block">{row.security_name}</span> : null}
      </>
    ),
  },
  { header: "Class", cell: (row) => row.asset_class_code ?? "—" },
  { header: "Ccy", cell: (row) => row.currency ?? "—" },
  { header: "Quantity", align: "right", cell: (row) => formatNumber(Number(row.quantity)) },
  { header: "Cost", align: "right", cell: (row) => formatNumber(Number(row.cost_base)) },
  {
    header: "Average cost",
    align: "right",
    cell: (row) => formatNumber(Number(row.average_cost)),
  },
  {
    header: "Realised",
    align: "right",
    cell: (row) => {
      const realised = Number(row.realised_pnl);
      if (realised === 0) return <span className="muted">—</span>;
      return (
        <span className={realised > 0 ? "text-positive" : "text-negative"}>
          {formatNumber(realised)}
        </span>
      );
    },
  },
  {
    header: "From",
    align: "right",
    cell: (row) => (
      <span className="muted" title="How many ledger lines this figure was replayed from">
        {row.lines} {row.lines === 1 ? "line" : "lines"}
      </span>
    ),
  },
];

const cashColumns: Column<LedgerCashPosition>[] = [
  { header: "Currency", cell: (row) => row.currency },
  {
    header: "Settled",
    align: "right",
    cell: (row) => formatNumber(Number(row.settled_cash)),
  },
  {
    header: "Receivable",
    align: "right",
    cell: (row) => {
      const value = Number(row.unsettled_receivable);
      if (value === 0) return <span className="muted">—</span>;
      return formatNumber(value);
    },
  },
  {
    header: "Payable",
    align: "right",
    cell: (row) => {
      const value = Number(row.unsettled_payable);
      if (value === 0) return <span className="muted">—</span>;
      return <span className="text-negative">{formatNumber(value)}</span>;
    },
  },
  {
    header: "Projected",
    align: "right",
    cell: (row) => (
      <strong title="Settled, plus what is receivable, less what is payable">
        {formatNumber(Number(row.projected_cash))}
      </strong>
    ),
  },
  {
    header: "",
    cell: (row) =>
      Number(row.settled_cash) === Number(row.projected_cash) ? (
        <Pill tone="green">Nothing in flight</Pill>
      ) : (
        <Pill tone="amber">Unsettled trades</Pill>
      ),
  },
];

function basisLabel(basis: string): string {
  return basis === "TRADE_DATE" ? "trade date" : "settlement date";
}

// Kept for the empty-state copy, which names the date a reader chose.
export function asAtLabel(asOf: string): string {
  return formatPeriodDate(asOf);
}
