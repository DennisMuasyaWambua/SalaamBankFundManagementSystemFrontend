import { Card } from "@/components/ui/card";
import type { FundBlock, FundStatementData, HoldingRow } from "@/lib/reports/fund-statement";
import type { FundUnitHolderStatement } from "@/lib/types";
import {
  Band,
  DynamicTable,
  Fragment,
  Pie,
  PRINT_COLOR,
  Section,
  colorFor,
  fmt,
  pct,
} from "@/components/reports/statement-parts";

/**
 * The fund divided among the people who own it. A fund stands in the book as
 * one client — one name, one set of portfolios — but the money behind it is
 * its unit holders', in proportion to the units each of them holds. This is
 * the table that says who holds what, what a unit is worth, and whose share
 * of the fund's profit is whose.
 *
 * The firm's own share comes off before any of this: what is divided here is
 * what the fund distributes, not what it grossed.
 */
function UnitHolderTable({ statement }: { statement: FundUnitHolderStatement }) {
  if (statement.holders.length === 0) {
    return <p className="muted">No unit holder is recorded against this fund.</p>;
  }

  const units = (value: number) =>
    value.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 6 });

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-4">
        <div>
          <div className="label">Unit price</div>
          <div className="font-medium">
            {fmt(statement.unit_price)}
            {statement.indicative ? <span className="muted"> · indicative</span> : null}
          </div>
        </div>
        <div>
          <div className="label">Units in issue</div>
          <div className="font-medium">{units(statement.total_units)}</div>
        </div>
        <div>
          <div className="label">Net asset value</div>
          <div className="font-medium">{fmt(statement.net_asset_value)}</div>
        </div>
        <div>
          <div className="label">Profit to divide</div>
          <div className="font-medium">{fmt(statement.distributable)}</div>
        </div>
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>Unit holder</th>
            <th className="text-right">Units</th>
            <th className="text-right">% of fund</th>
            <th className="text-right">Unit price</th>
            <th className="text-right">Value</th>
            <th className="text-right">Share of profit</th>
            <th className="text-right">Earned to date</th>
            <th>Joined</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {statement.holders.map((holder) => (
            <tr key={holder.client_id}>
              <td>{holder.client_name || holder.client_id}</td>
              <td className="text-right">{units(holder.units)}</td>
              <td className="text-right">{pct(holder.participation_pct)}</td>
              <td className="text-right">{fmt(holder.unit_price)}</td>
              <td className="text-right">{fmt(holder.value)}</td>
              <td className="text-right font-medium">{fmt(holder.profit_share)}</td>
              <td className="text-right">{fmt(holder.profit_share_to_date)}</td>
              <td>
                {holder.joined_on}
                {holder.joined_in_period ? <span className="muted"> · new</span> : null}
              </td>
              <td>
                {holder.active
                  ? "Holding"
                  : `Exited ${holder.exited_on ?? ""}`.trim()}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td>Total — {statement.holder_count} holder(s)</td>
            <td className="text-right">{units(statement.total_units)}</td>
            <td className="text-right">{pct(100)}</td>
            <td />
            <td className="text-right">{fmt(statement.net_asset_value)}</td>
            <td className="text-right">{fmt(statement.distributable)}</td>
            <td className="text-right">{fmt(statement.distributable_to_date)}</td>
            <td />
            <td />
          </tr>
        </tfoot>
      </table>

      <p className="muted mt-2 text-[11px]">
        Units and value are in {statement.currency}, priced at the valuation of{" "}
        {statement.valuation_date || "no final valuation yet"}. Profit is in{" "}
        {statement.profit_currency} and is each holder&rsquo;s share of what the fund distributes
        after the firm&rsquo;s own share — projected over the placements&rsquo; full terms, with
        &ldquo;earned to date&rdquo; the part already run as at {statement.as_of}.
      </p>
    </>
  );
}

function HoldingsTable({ holdings, fundName, total }: { holdings: HoldingRow[]; fundName: string; total: number }) {
  const groups = new Map<string, HoldingRow[]>();
  for (const h of holdings) {
    const bucket = groups.get(h.assetClass);
    if (bucket) bucket.push(h);
    else groups.set(h.assetClass, [h]);
  }

  const some = (test: (h: HoldingRow) => boolean) => holdings.some(test);
  const showCode = some((h) => h.code !== "");
  const showMaturity = some((h) => h.maturity !== "");
  const showRate = some((h) => h.rate !== null);
  const showHolding = some((h) => h.holding !== null);
  const showPrice = some((h) => h.price !== null);
  const showBook = some((h) => h.bookValue !== null);
  const showAccrued = some((h) => h.accrued !== null);
  const lead = 1 + [showCode, showMaturity, showRate, showHolding, showPrice].filter(Boolean).length;

  const sum = (rows: HoldingRow[], pick: (h: HoldingRow) => number | null) =>
    rows.reduce((s, h) => s + (pick(h) ?? 0), 0);
  const share = (n: number, of: number) => (of > 0 ? pct((n / of) * 100) : "—");

  return (
    <table className="table">
      <thead>
        <tr>
          {showCode ? <th>Security code</th> : null}
          <th>Security name</th>
          {showMaturity ? <th>Maturity</th> : null}
          {showRate ? <th className="text-right">Rate %</th> : null}
          {showHolding ? <th className="text-right">Holding</th> : null}
          {showPrice ? <th className="text-right">Market price</th> : null}
          <th className="text-right">Market value</th>
          {showBook ? <th className="text-right">Book value</th> : null}
          {showAccrued ? <th className="text-right">Accrued interest</th> : null}
          <th className="text-right">% of fund</th>
          <th className="text-right">% of class</th>
        </tr>
      </thead>
      <tbody>
        {Array.from(groups.entries()).map(([cls, rows]) => {
          const classTotal = sum(rows, (h) => h.marketValue);
          return (
            <Fragment key={cls}>
              {rows.map((h, i) => (
                <tr key={`${cls}-${i}`}>
                  {showCode ? <td>{h.code}</td> : null}
                  <td>{h.name}</td>
                  {showMaturity ? <td>{h.maturity || "—"}</td> : null}
                  {showRate ? <td className="text-right">{h.rate !== null ? fmt(h.rate, 2) : ""}</td> : null}
                  {showHolding ? <td className="text-right">{h.holding !== null ? fmt(h.holding, 2) : ""}</td> : null}
                  {showPrice ? <td className="text-right">{h.price !== null ? fmt(h.price, 4) : ""}</td> : null}
                  <td className="text-right">{fmt(h.marketValue)}</td>
                  {showBook ? <td className="text-right">{h.bookValue !== null ? fmt(h.bookValue) : ""}</td> : null}
                  {showAccrued ? <td className="text-right">{h.accrued !== null ? fmt(h.accrued) : ""}</td> : null}
                  <td className="text-right">{share(h.marketValue, total)}</td>
                  <td className="text-right">{share(h.marketValue, classTotal)}</td>
                </tr>
              ))}
              <tr className="font-semibold" style={{ background: "#eef3f8", ...PRINT_COLOR }}>
                <td colSpan={lead}>Total for class - {cls}</td>
                <td className="text-right">{fmt(classTotal)}</td>
                {showBook ? <td className="text-right">{fmt(sum(rows, (h) => h.bookValue))}</td> : null}
                {showAccrued ? <td className="text-right">{fmt(sum(rows, (h) => h.accrued))}</td> : null}
                <td className="text-right">{share(classTotal, total)}</td>
                <td className="text-right">100.00%</td>
              </tr>
            </Fragment>
          );
        })}
        <tr className="font-semibold">
          <td colSpan={lead}>Total for {fundName}</td>
          <td className="text-right">{fmt(total)}</td>
          {showBook ? <td className="text-right">{fmt(sum(holdings, (h) => h.bookValue))}</td> : null}
          {showAccrued ? <td className="text-right">{fmt(sum(holdings, (h) => h.accrued))}</td> : null}
          <td className="text-right">100.00%</td>
          <td />
        </tr>
        <tr className="font-semibold">
          <td colSpan={lead}>TOTAL ASSETS</td>
          <td className="text-right">{fmt(total)}</td>
          {showBook ? <td /> : null}
          {showAccrued ? <td /> : null}
          <td />
          <td />
        </tr>
      </tbody>
    </table>
  );
}

function FundSection({ fund, scoped }: { fund: FundBlock; scoped: boolean }) {
  const slices = fund.mix.map((m, i) => ({ ...m, color: colorFor(m.label, i) }));
  return (
    <Section
      title={`Fund Name: ${fund.name}`}
      sub={`Currency: Kenyan Shillings${fund.valuationDate ? ` · Valuation date: ${fund.valuationDate}` : ""}`}
    >
      {fund.details.length ? (
        <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-4">
          {fund.details.map((d) => (
            <div key={d.label}>
              <div className="label">{d.label}</div>
              <div className="font-medium break-words">{d.value}</div>
            </div>
          ))}
        </div>
      ) : null}

      <h4 className="mb-2 text-[12px] font-semibold">
        {scoped ? "Your unit holding" : "Unit holders"}
      </h4>
      <div className="mb-4 break-inside-avoid">
        {fund.unitHolders ? (
          <UnitHolderTable statement={fund.unitHolders} />
        ) : (
          <DynamicTable rows={fund.participants} empty="No participating clients recorded." />
        )}
      </div>

      <h4 className="mb-2 text-[12px] font-semibold">Holdings</h4>
      {fund.holdings.length ? (
        <HoldingsTable holdings={fund.holdings} fundName={fund.name} total={fund.total} />
      ) : (
        <p className="muted">No holdings recorded for this fund yet.</p>
      )}
      {scoped && fund.holdings.length ? (
        <p className="muted mt-2">Holdings shown are the fund&apos;s as a whole.</p>
      ) : null}

      {slices.length ? (
        <div className="mt-4 break-inside-avoid">
          <h4 className="mb-2 text-[12px] font-semibold">Asset mix</h4>
          <div className="flex flex-wrap items-center justify-center gap-8">
            <Pie slices={slices} />
            <ul className="min-w-[220px] space-y-1.5 text-[12px]">
              {slices.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-6">
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: s.color, ...PRINT_COLOR }}
                    />
                    {s.label}
                  </span>
                  <span className="font-medium">{fund.total > 0 ? pct((s.value / fund.total) * 100) : "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </Section>
  );
}

export function FundStatementView({ data }: { data: FundStatementData }) {
  if (!data.funds.length) {
    return (
      <Card title="Funds" className="mt-3.5">
        <p className="muted">
          {data.scope ? "This client does not participate in any fund." : "No funds yet."}
        </p>
      </Card>
    );
  }
  return (
    <>
      {data.scope ? (
        <Band className="mt-3.5">
          Client Name: {data.scope.clientName}
          <span className="ml-3 font-normal">Currency: Kenyan Shillings</span>
        </Band>
      ) : null}
      {data.funds.map((fund) => (
        <FundSection key={fund.id} fund={fund} scoped={data.scope !== null} />
      ))}
    </>
  );
}