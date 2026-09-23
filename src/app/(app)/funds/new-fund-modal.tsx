"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import {
  addHolding,
  admitClientToFund,
  createFund,
  finaliseValuation,
  listAssetClasses,
  startValuation,
} from "@/lib/api/funds";
import { ApiError, api } from "@/lib/api/http";
import { listCustodians } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney } from "@/lib/format";
import {
  CURRENCIES,
  INSTRUMENTS,
  amount,
  emptyLine,
  figuresFor,
  instrumentRule,
  lineProblem,
  lineTouched,
  sharesFor,
  statedShareGap,
  type HoldingLine,
} from "@/lib/funds/holding-maths";
import type { AssetClass, ClientSummary, Custodian, IPSDocument } from "@/lib/types";

/**
 * Opening a fund and keying its holdings, in one pass.
 *
 * This is how the work actually arrives: a custodian statement for a scheme,
 * to be typed up in one sitting. Splitting it across a create-fund step, a
 * start-valuation step and a holding-at-a-time dialog made five screens of
 * one job, so the whole statement is entered here.
 *
 * A line's share of the fund and of its class need the whole statement to be
 * knowable at all, which is why they can be shown here and not in a dialog
 * that adds one holding to a valuation already made. The statement prints its
 * own % Mkt Val, so that column is keyed rather than computed, and the two are
 * shown side by side: where they disagree by more than rounding, a holding or
 * a price is usually wrong.
 */

const FUND_TYPES = [
  { value: "PENSION", label: "Pension scheme" },
  { value: "UMBRELLA", label: "Umbrella fund" },
  { value: "SEGREGATED", label: "Segregated mandate" },
  { value: "DISCRETIONARY", label: "Discretionary mandate" },
];

let nextLineID = 0;
function newLineID(): string {
  nextLineID += 1;
  return `line-${nextLineID}`;
}

/** What became of one line once the fund existed. */
interface LineOutcome {
  code: string;
  message: string;
}

export function NewFundModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.fundsWrite);

  const [open, setOpen] = useState(false);

  // The fund itself.
  const [clientID, setClientID] = useState("");
  const [fundType, setFundType] = useState("PENSION");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("KES");
  const [custodianID, setCustodianID] = useState("");
  const [inception, setInception] = useState("");
  const [valuationDate, setValuationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ipsID, setIpsID] = useState("");
  const [benchmark, setBenchmark] = useState("");
  const [finalise, setFinalise] = useState(true);

  // What it holds.
  const [lines, setLines] = useState<HoldingLine[]>([]);

  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [classes, setClasses] = useState<AssetClass[]>([]);
  const [policies, setPolicies] = useState<IPSDocument[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [refused, setRefused] = useState<LineOutcome[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => setClients(rows ?? []))
      .catch(() => setError("Could not load clients"));
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
      .catch(() => undefined);
    listAssetClasses()
      .then((register) => {
        const rows = register?.asset_classes ?? [];
        setClasses(rows);
        setLines((current) =>
          current.length
            ? current
            : [1, 2, 3].map(() =>
                emptyLine(newLineID(), { assetClassCode: rows[0]?.code ?? "", currency }),
              ),
        );
      })
      .catch(() => setError("Could not load the investment universe"));
    api
      .get<IPSDocument[]>(APP_ROUTES.proxy(`${BACKEND_ROUTES.ips.list}?scope=FIRM`))
      .then((rows) => setPolicies((rows ?? []).filter((row) => row.status === "PUBLISHED")))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.fundsWrite} permission`}
      >
        ＋ New fund
      </button>
    );
  }

  const kept = lines.filter(lineTouched);
  const shares = sharesFor(kept);
  const totals = kept.reduce(
    (running, line) => {
      const figures = figuresFor(line);
      return {
        market: running.market + figures.marketBase,
        book: running.book + figures.book * (amount(line.exchangeRate) || 1),
        accrued: running.accrued + figures.accrued * (amount(line.exchangeRate) || 1),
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

  async function submit() {
    setError(null);
    setOutcome(null);
    setRefused([]);

    if (!code.trim()) return setError("The fund needs a code");
    if (!name.trim()) return setError("The fund needs a name");
    if (!valuationDate) return setError("Give the date these holdings are valued at");

    const broken = kept.map((line) => ({ line, problem: lineProblem(line) })).filter((row) => row.problem);
    if (broken.length) {
      return setError(
        `${broken[0].line.securityCode || "A holding line"} ${broken[0].problem}` +
          (broken.length > 1 ? ` (and ${broken.length - 1} other line${broken.length > 2 ? "s" : ""})` : ""),
      );
    }

    setSaving(true);
    const notes: string[] = [];
    try {
      const fund = await createFund({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        fund_type: fundType,
        base_currency: currency,
        inception_date: inception || undefined,
        custodian_id: custodianID || undefined,
        ips_document_id: ipsID || undefined,
        benchmark: benchmark.trim() || undefined,
      });

      // Admitting the client runs the eligibility gate. A client who cannot
      // yet be admitted must not cost the operator the statement they just
      // typed, so it is reported and the holdings are recorded as pooled.
      let admitted = false;
      if (clientID) {
        try {
          await admitClientToFund(fund.id, { client_id: clientID, joined_on: inception || undefined });
          admitted = true;
        } catch (cause) {
          notes.push(
            cause instanceof ApiError
              ? `${cause.message} The holdings are recorded as pooled; admit them once they clear.`
              : "The client could not be admitted; the holdings are recorded as pooled.",
          );
        }
      }

      const valuation = await startValuation(fund.id, valuationDate);

      const failures: LineOutcome[] = [];
      let saved = 0;
      for (const line of kept) {
        const figures = figuresFor(line);
        const rule = instrumentRule(line.instrument);
        try {
          await addHolding(fund.id, valuation.id, {
            security_code: line.securityCode.trim(),
            security_name: line.securityName.trim(),
            instrument_type: line.instrument,
            asset_class_code: line.assetClassCode,
            client_id: admitted && line.clientID ? line.clientID : undefined,
            region: line.region,
            maturity_date: line.maturity || undefined,
            profit_rate_pct: rule.perHundred ? amount(line.profitRate) : 0,
            holding: amount(line.holding),
            market_price: amount(line.marketPrice),
            // Sent only where a figure was typed over the arithmetic: the
            // server derives the rest the same way, and a market value of
            // nought means a holding written down to nothing.
            market_value: line.marketValue.trim() === "" ? undefined : figures.market,
            book_value: line.bookValue.trim() === "" ? undefined : figures.book,
            accrued_profit: line.accruedProfit.trim() === "" ? undefined : figures.accrued,
            average_cost: amount(line.averageCost),
            currency: line.currency,
            exchange_rate: amount(line.exchangeRate) || undefined,
            stated_pct_of_market_value:
              line.statedPct.trim() === "" ? undefined : amount(line.statedPct),
            counterparty: line.custodian.trim() || undefined,
          });
          saved += 1;
        } catch (cause) {
          failures.push({
            code: line.securityCode.trim() || "A line",
            message: cause instanceof ApiError ? cause.message : "could not be recorded",
          });
        }
      }

      if (finalise && failures.length === 0 && saved > 0) {
        try {
          await finaliseValuation(fund.id, valuation.id, 0);
          notes.push("The valuation is finalised and the fund's AUM is written back.");
        } catch (cause) {
          notes.push(
            cause instanceof ApiError
              ? `The valuation stayed a draft: ${cause.message}`
              : "The valuation stayed a draft.",
          );
        }
      } else if (failures.length > 0) {
        notes.push("The valuation stayed a draft so the refused lines can be added before it is fixed.");
      }

      setRefused(failures);
      setOutcome(
        `${fund.code} created with ${saved} of ${kept.length} holding${kept.length === 1 ? "" : "s"}. ` +
          notes.join(" "),
      );
      router.push(`/funds/${fund.id}`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The fund could not be created");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ New fund
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="wide"
        title="New fund"
        description="The scheme and every security on its statement, in one pass. A deposit or sukuk is quoted per 100 of nominal and carries the profit rate it earns; a cash account or certificate of deposit is not priced at all and is worth what was put in plus what it earned; a unit trust, equity or property holding is quoted per unit and earns a return rather than a rate."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Close
            </button>
            <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
              {saving
                ? "Saving…"
                : `Create the fund and ${kept.length} securit${kept.length === 1 ? "y" : "ies"}`}
            </button>
          </>
        }
      >
        <FormError message={error} />
        <FormSuccess message={outcome} />

        {refused.length ? (
          <div className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 my-2">
            <strong>The fund was created, but these lines were refused.</strong> Add them from the
            fund&apos;s page once they are corrected.
            <ul className="m-0 mt-1 pl-4">
              {refused.map((row) => (
                <li key={row.code}>
                  {row.code} — {row.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <h4 className="font-semibold mt-0 mb-2">The fund</h4>
        <FormGrid>
          <Field label="Client" hint="Admitted as the fund's participant; the gate applies.">
            <Select
              value={clientID}
              onChange={(event) => {
                setClientID(event.target.value);
                const picked = clients.find((row) => row.client_id === event.target.value);
                if (picked && !name.trim()) setName(`${picked.client_name} Pension Scheme`);
                setLines((rows) => rows.map((row) => ({ ...row, clientID: event.target.value })));
              }}
            >
              <option value="">No client yet</option>
              {clients.map((client) => (
                <option key={client.client_id} value={client.client_id}>
                  {client.client_name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Fund">
            <Select value={fundType} onChange={(event) => setFundType(event.target.value)}>
              {FUND_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Fund code" hint="Short and stable; statements name it.">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="TAUF"
            />
          </Field>

          <Field label="Fund name">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Taifa Umbrella Pension Scheme"
            />
          </Field>

          <Field label="Base currency" hint="What the report totals in.">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {CURRENCIES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label="Custodian" hint="Who holds the assets overall.">
            <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
              <option value="">No custodian</option>
              {custodians.map((custodian) => (
                <option key={custodian.id} value={custodian.id}>
                  {custodian.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Inception date">
            <Input
              type="date"
              value={inception}
              onChange={(event) => setInception(event.target.value)}
            />
          </Field>

          <Field label="Holdings valued at" hint="The date this statement is as at.">
            <Input
              type="date"
              value={valuationDate}
              onChange={(event) => setValuationDate(event.target.value)}
            />
          </Field>

          <Field label="Policy" hint="Its bands replace the firm universe for this fund.">
            <Select value={ipsID} onChange={(event) => setIpsID(event.target.value)}>
              <option value="">Firm investment universe</option>
              {policies.map((policy) => (
                <option key={policy.id} value={policy.id}>
                  {policy.title} (v{policy.version})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Benchmark">
            <Input
              value={benchmark}
              onChange={(event) => setBenchmark(event.target.value)}
              placeholder="91-day T-bill equivalent profit rate"
            />
          </Field>
        </FormGrid>

        <div className="flex items-center justify-between gap-3 flex-wrap mt-5 mb-1">
          <h4 className="font-semibold m-0">
            Securities{kept.length ? ` — ${kept.length} on this statement` : ""}
          </h4>
          <button type="button" className="btn-primary" onClick={addLine}>
            ＋ Add a security
          </button>
        </div>
        <p className="muted mt-0 mb-2">
          A fund holds as many securities as its statement lists — settlement accounts,
          certificates of deposit, fixed deposits at several banks, unit trusts — across both
          regions. Add a row for each. Market value, book value and accrued profit follow the
          figures; type over any of them to match the statement, and key its own % Mkt Val so the
          two can be compared once every line is in.
        </p>

        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Security code</th>
                <th>Security name</th>
                <th>Instrument</th>
                <th>Asset class</th>
                <th>Custodian bank</th>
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
                        list="fund-custodian-register"
                        value={line.custodian}
                        onChange={(event) => patch(line.id, { custodian: event.target.value })}
                      />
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
                <td colSpan={9} className="font-semibold">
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

        <datalist id="fund-custodian-register">
          {custodians.map((custodian) => (
            <option key={custodian.id} value={custodian.name} />
          ))}
        </datalist>

        <div className="flex gap-2 items-center flex-wrap mt-3">
          <button type="button" className="btn-secondary" onClick={addLine}>
            ＋ Add a security
          </button>
          <Select
            aria-label="Finalise the valuation"
            className="w-auto"
            value={finalise ? "yes" : "no"}
            onChange={(event) => setFinalise(event.target.value === "yes")}
          >
            <option value="yes">Finalise the valuation on save</option>
            <option value="no">Leave the valuation as a draft</option>
          </Select>
          {kept.some((line) => figuresFor(line).overridden) ? (
            <Pill tone="amber">Some figures are typed over the arithmetic</Pill>
          ) : null}
          <span className="muted">
            Once saved, the holdings report exports to Excel from the fund&apos;s page.
          </span>
        </div>
      </Modal>
    </>
  );
}
