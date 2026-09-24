"use client";

import { type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { formatMoney } from "@/lib/format";
import {
  CURRENCIES,
  INSTRUMENTS,
  amount,
  emptyLine,
  figuresFor,
  instrumentRule,
  lineTouched,
  sharesFor,
  statedShareGap,
  type HoldingLine,
} from "@/lib/funds/holding-maths";
import type { AssetClass, Custodian } from "@/lib/types";

/**
 * A custodian statement, keyed row by row.
 *
 * The columns are the report's own, in its order, because the job is copying
 * a printed statement across: a settlement account, the certificates of
 * deposit, a bank's worth of fixed deposits, the unit trusts, in both regions.
 * Market value, book value and accrued profit follow the figures as they are
 * typed and stay editable, since the statement that rounds differently is the
 * statement of record.
 *
 * The two share columns need every line to mean anything, so they are shown
 * here and nowhere a single holding is added: the statement prints its own
 * % Mkt Val, which is keyed beside the computed one, and a disagreement past
 * rounding is usually a mistyped holding or price.
 */

let nextLineID = 0;
export function newLineID(): string {
  nextLineID += 1;
  return `line-${nextLineID}`;
}

/** Blank rows to start a statement on. */
export function seedLines(count: number, defaults: Partial<HoldingLine> = {}): HoldingLine[] {
  return Array.from({ length: count }, () => emptyLine(newLineID(), defaults));
}

export function HoldingsGrid({
  title,
  description,
  lines,
  setLines,
  classes,
  custodians,
  currency,
  datalistID = "holdings-custodian-register",
  children,
}: {
  title: string;
  description: ReactNode;
  lines: HoldingLine[];
  setLines: Dispatch<SetStateAction<HoldingLine[]>>;
  classes: AssetClass[];
  custodians: Custodian[];
  /** The fund's own currency, which the totals are struck in. */
  currency: string;
  /** Unique per grid on a page, since a datalist is addressed by id. */
  datalistID?: string;
  /** Controls that belong beside the grid's own, e.g. whether to finalise. */
  children?: ReactNode;
}) {
  const kept = lines.filter(lineTouched);
  const shares = sharesFor(kept);
  const totals = kept.reduce(
    (running, line) => {
      const figures = figuresFor(line);
      const rate = amount(line.exchangeRate) || 1;
      return {
        market: running.market + figures.marketBase,
        book: running.book + figures.book * rate,
        accrued: running.accrued + figures.accrued * rate,
      };
    },
    { market: 0, book: 0, accrued: 0 },
  );

  // What the statement's own share column adds up to. A figure short of 100
  // usually means a line has not been keyed yet.
  const statedLines = kept.filter((line) => line.statedPct.trim() !== "");
  const statedTotal = statedLines.length
    ? Math.round(statedLines.reduce((sum, line) => sum + amount(line.statedPct), 0) * 100) / 100
    : null;

  function patch(id: string, changes: Partial<HoldingLine>) {
    setLines((rows) => rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }

  function addLine() {
    const previous = lines[lines.length - 1];
    setLines((rows) => [
      ...rows,
      emptyLine(newLineID(), {
        // Keying a statement means the same class and bank line after line.
        assetClassCode: previous?.assetClassCode ?? classes[0]?.code ?? "",
        instrument: previous?.instrument ?? "FD",
        custodian: previous?.custodian ?? "",
        currency: previous?.currency ?? currency,
        exchangeRate: previous?.exchangeRate ?? "1",
        region: previous?.region ?? "DOMESTIC",
        clientID: previous?.clientID ?? "",
      }),
    ]);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 mt-4 mb-1">
        <h4 className="font-semibold m-0">
          {title}
          {kept.length ? ` — ${kept.length} on this statement` : ""}
        </h4>
        <button type="button" className="btn-primary" onClick={addLine}>
          ＋ Add a row
        </button>
      </div>
      <p className="muted mt-0 mb-2">{description}</p>

      <div className="overflow-x-auto">
        <table className="table">
          {/* A statement's own proportions: the names it prints are long and
              its figures are short, so the columns are not all one width. */}
          <colgroup>
            <col style={{ width: 110 }} />
            <col style={{ width: 260 }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 110 }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 70 }} />
            <col style={{ width: 120 }} />
            <col style={{ width: 100 }} />
            <col style={{ width: 120 }} />
            <col style={{ width: 120 }} />
            <col style={{ width: 110 }} />
            <col style={{ width: 90 }} />
            <col style={{ width: 90 }} />
            <col style={{ width: 80 }} />
            <col style={{ width: 80 }} />
            <col style={{ width: 80 }} />
            <col style={{ width: 90 }} />
            <col style={{ width: 40 }} />
          </colgroup>
          <thead>
            <tr>
              <th>Security code</th>
              <th>Security name</th>
              <th>Instrument</th>
              <th>Asset class</th>
              <th>Custodian bank</th>
              <th>Region</th>
              <th>Maturity</th>
              <th className="text-right">Profit %</th>
              <th className="text-right">Holding</th>
              <th className="text-right">Market price</th>
              <th className="text-right">Market value</th>
              <th className="text-right">Book value</th>
              <th className="text-right">Accrued profit</th>
              <th className="text-right">Average cost</th>
              <th>Currency</th>
              <th className="text-right">Exch rate</th>
              <th className="text-right">% Mkt Val</th>
              <th className="text-right">% by class</th>
              <th className="text-right">Computed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const figures = figuresFor(line);
              const rule = instrumentRule(line.instrument);
              const share = shares.get(line.id);
              const gap = share ? statedShareGap(line, share.ofTotal) : null;
              return (
                <tr key={line.id}>
                  <td>
                    <Input
                      aria-label="Security code"
                      value={line.securityCode}
                      onChange={(event) => patch(line.id, { securityCode: event.target.value })}
                      placeholder="FDGA215B"
                    />
                  </td>
                  <td>
                    <Input
                      aria-label="Security name"
                      value={line.securityName}
                      onChange={(event) => patch(line.id, { securityName: event.target.value })}
                    />
                  </td>
                  <td>
                    <Select
                      aria-label="Instrument type"
                      value={line.instrument}
                      onChange={(event) => patch(line.id, { instrument: event.target.value })}
                    >
                      {INSTRUMENTS.map((option) => (
                        <option key={option.code} value={option.code}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    <Select
                      aria-label="Asset class"
                      value={line.assetClassCode}
                      onChange={(event) => patch(line.id, { assetClassCode: event.target.value })}
                    >
                      {classes.map((assetClass) => (
                        <option key={assetClass.id} value={assetClass.code}>
                          {assetClass.name}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    <Input
                      aria-label="Custodian bank"
                      list={datalistID}
                      value={line.custodian}
                      onChange={(event) => patch(line.id, { custodian: event.target.value })}
                    />
                  </td>
                  <td>
                    <Select
                      aria-label="Region"
                      value={line.region}
                      onChange={(event) => patch(line.id, { region: event.target.value })}
                    >
                      <option value="DOMESTIC">Domestic</option>
                      <option value="GLOBAL">Global</option>
                    </Select>
                  </td>
                  <td>
                    <Input
                      type="date"
                      aria-label="Maturity date"
                      value={line.maturity}
                      onChange={(event) => patch(line.id, { maturity: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Profit rate"
                      disabled={!rule.perHundred}
                      value={line.profitRate}
                      onChange={(event) => patch(line.id, { profitRate: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Holding"
                      value={line.holding}
                      onChange={(event) => patch(line.id, { holding: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Market price"
                      value={line.marketPrice}
                      onChange={(event) => patch(line.id, { marketPrice: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Market value"
                      value={
                        line.marketValue === ""
                          ? figures.impliedMarket === 0
                            ? ""
                            : String(figures.impliedMarket)
                          : line.marketValue
                      }
                      onChange={(event) => patch(line.id, { marketValue: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Book value"
                      value={
                        line.bookValue === ""
                          ? figures.impliedBook === 0
                            ? ""
                            : String(figures.impliedBook)
                          : line.bookValue
                      }
                      onChange={(event) => patch(line.id, { bookValue: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Accrued profit"
                      disabled={!rule.perHundred}
                      value={
                        !rule.perHundred
                          ? ""
                          : line.accruedProfit === ""
                            ? figures.impliedAccrued === 0
                              ? ""
                              : String(figures.impliedAccrued)
                            : line.accruedProfit
                      }
                      onChange={(event) => patch(line.id, { accruedProfit: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Average cost"
                      value={line.averageCost}
                      onChange={(event) => patch(line.id, { averageCost: event.target.value })}
                    />
                  </td>
                  <td>
                    <Select
                      aria-label="Currency"
                      value={line.currency}
                      onChange={(event) => patch(line.id, { currency: event.target.value })}
                    >
                      {CURRENCIES.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Exchange rate"
                      value={line.exchangeRate}
                      onChange={(event) => patch(line.id, { exchangeRate: event.target.value })}
                    />
                  </td>
                  <td className="text-right">
                    <Input
                      inputMode="decimal"
                      aria-label="Share of the fund"
                      value={line.statedPct}
                      placeholder={share ? share.ofTotal.toFixed(2) : ""}
                      onChange={(event) => patch(line.id, { statedPct: event.target.value })}
                    />
                  </td>
                  <td className="text-right">{share ? `${share.ofClass.toFixed(2)}%` : "—"}</td>
                  <td className="text-right">
                    {share ? (
                      gap !== null ? (
                        <Pill tone="amber">{`${share.ofTotal.toFixed(2)}% (${gap > 0 ? "+" : ""}${gap.toFixed(2)})`}</Pill>
                      ) : (
                        <span className="muted">{share.ofTotal.toFixed(2)}%</span>
                      )
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right">
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        className="btn-secondary"
                        aria-label="Remove this line"
                        onClick={() => setLines((rows) => rows.filter((row) => row.id !== line.id))}
                      >
                        ✕
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            <tr>
              <td colSpan={10} className="font-semibold">
                Total — {kept.length} securit{kept.length === 1 ? "y" : "ies"} in {currency}
              </td>
              <td className="text-right font-semibold">{formatMoney(totals.market, currency)}</td>
              <td className="text-right font-semibold">{formatMoney(totals.book, currency)}</td>
              <td className="text-right font-semibold">{formatMoney(totals.accrued, currency)}</td>
              <td colSpan={3} />
              <td className="text-right font-semibold">
                {statedTotal === null ? "—" : `${statedTotal.toFixed(2)}%`}
              </td>
              <td />
              <td className="text-right font-semibold">{kept.length ? "100.00%" : "—"}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>

      <datalist id={datalistID}>
        {custodians.map((custodian) => (
          <option key={custodian.id} value={custodian.name} />
        ))}
      </datalist>

      <div className="flex gap-2 items-center flex-wrap mt-3">
        <button type="button" className="btn-secondary" onClick={addLine}>
          ＋ Add a row
        </button>
        {children}
        {kept.some((line) => figuresFor(line).overridden) ? (
          <Pill tone="amber">Some figures are typed over the arithmetic</Pill>
        ) : null}
      </div>
    </>
  );
}
