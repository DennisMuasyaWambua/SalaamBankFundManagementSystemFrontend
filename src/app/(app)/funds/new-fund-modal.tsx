"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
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
import { HoldingsGrid, seedLines } from "@/components/funds/holdings-grid";
import {
  CURRENCIES,
  amount,
  figuresFor,
  instrumentRule,
  lineProblem,
  lineTouched,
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
  const [currency, setCurrency] = useState("USD");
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
            : seedLines(3, { assetClassCode: rows[0]?.code ?? "", currency }),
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
        size="full"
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

        <HoldingsGrid
          title="Securities"
          description="A fund holds as many securities as its statement lists — settlement accounts, certificates of deposit, fixed deposits at several banks, unit trusts — across both regions. Add a row for each. Market value, book value and accrued profit follow the figures; type over any of them to match the statement, and key its own % Mkt Val so the two can be compared once every line is in."
          lines={lines}
          setLines={setLines}
          classes={classes}
          custodians={custodians}
          currency={currency}
          datalistID="new-fund-custodian-register"
        >
          <Select
            aria-label="Finalise the valuation"
            className="w-auto"
            value={finalise ? "yes" : "no"}
            onChange={(event) => setFinalise(event.target.value === "yes")}
          >
            <option value="yes">Finalise the valuation on save</option>
            <option value="no">Leave the valuation as a draft</option>
          </Select>
          <span className="muted">
            Once saved, the holdings report exports to Excel from the fund&apos;s page.
          </span>
        </HoldingsGrid>

      </Modal>
    </>
  );
}
