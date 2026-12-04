"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import {
  correctFixedDepositRate,
  createOrder,
  fetchOrder,
  listCustodians,
  listOrderCaptureSpecs,
  setOpeningAccruedProfit,
  updateOrder,
} from "@/lib/api/operations";
import { listLedgerAccounts } from "@/lib/api/accounting";
import { useAuth } from "@/lib/auth/auth-context";
import { dateOnly, formatKsh } from "@/lib/format";
import { computeCounterpartPrice } from "@/lib/sukuk-pricing";
import type {
  AccountOption,
  Custodian,
  OrderCaptureField,
  OrderCaptureSpec,
  PortfolioSummary,
} from "@/lib/types";

/** What an order can be placed in. The books are kept in shillings; an
 *  instrument is bought in whatever it is denominated in. */
const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

/** The two classes whose custody fee is a detail on the order itself — see
 *  custody_fee_pct on the fixed deposit and private credit specs in
 *  services/order_capture.go. */
const CUSTODY_FEE_CLASSES = new Set(["fixed deposit", "private credit"]);

/** The exact option text services/order_capture.go offers for a fixed
 *  deposit's custody fee basis — must match verbatim, since the field
 *  renders as a plain &lt;select&gt; with no value distinct from its label. */
const CUSTODY_BASIS_PRINCIPAL = "Principal (% p.a.)";
const CUSTODY_BASIS_PROFIT = "Profit (% of profit earned)";

/**
 * The terms a bank actually charges, where the firm has negotiated them —
 * Absa and BOA quote their own rather than the firm's standard terms, so
 * picking either one as the custodian carries its own terms onto the order.
 * Matched the same way the ledger itself resolves a custody cash account —
 * see cashAccountFor in services/accounting.go — so a name that posts to
 * Absa's or BOA's account also prices at their terms.
 *
 * Only a fixed deposit carries a basis and a withholding treatment of its
 * own — a facility's custody fee is always a share of the profit it earns,
 * never a rate on its principal, and it carries no withholding concept at
 * all — so those are left unset for a class that has no field to carry them.
 */
interface CustodyTerms {
  pct: number;
  basis?: typeof CUSTODY_BASIS_PRINCIPAL | typeof CUSTODY_BASIS_PROFIT;
  withholdingTaxPct?: number;
  finalWithholdingTaxPct?: number;
}

const CUSTODY_TERMS_BY_BANK: Array<{ matches: (name: string) => boolean; terms: CustodyTerms }> = [
  { matches: (name) => name.includes("absa"), terms: { pct: 0.1, basis: CUSTODY_BASIS_PRINCIPAL } },
  {
    matches: (name) => name.includes("boa") || name.includes("bank of africa"),
    // BOA prices its own custody fee on the profit a month actually earns,
    // not a twelfth of an annual rate on the principal, and carries no
    // withholding of either kind: what it pays over is already final.
    terms: { pct: 1, basis: CUSTODY_BASIS_PROFIT, withholdingTaxPct: 0, finalWithholdingTaxPct: 0 },
  },
];

function custodyTermsFor(custodianName: string): CustodyTerms | null {
  const name = custodianName.toLowerCase();
  return CUSTODY_TERMS_BY_BANK.find((bank) => bank.matches(name))?.terms ?? null;
}

/** 360 for a USD placement, 365 for everything else — the day-count basis
 *  a fixed deposit's gross profit is struck on; see
 *  services/fixed_deposit_profit.go. */
function dayCountBasisFor(currency: string): number {
  return currency.trim().toUpperCase() === "USD" ? 360 : 365;
}

/** Stands in until the service answers, and for a class it does not describe. */
const NEUTRAL_SPEC: OrderCaptureSpec = {
  asset_class: "",
  sides: ["BUY", "SELL", "PLACE"],
  side_label: "Side",
  instrument_label: "Instrument / reference",
  amount_label: "Amount",
  rate_label: "Price / rate",
  placement_label: "Placement date",
  maturity_label: "Maturity date",
  fields: [],
  in_universe: true,
};

/**
 * The one capture flow behind every "new investment" action in the product.
 * Every asset class is executed as an order against a portfolio, and the
 * terms they share — money, dates, side, counterparty — are the same
 * whatever is being bought. Where they genuinely differ, the service says
 * how: it serves a spec per class naming that class's own fields and what
 * the shared ones are called in it, and this form renders itself from that.
 * So a sukuk asks for an issuer and a clean price, a placement for its bank,
 * a facility for its repayment frequency — from one form, against one
 * blotter, without a screen per class.
 */
export function OrderCaptureModal({
  label,
  title,
  assetClass,
  lockAssetClass = false,
  mode = "create",
  orderID,
  className = "btn-primary",
}: {
  label: string;
  title?: string;
  /** Pre-set the class, for a page that only deals in one. */
  assetClass?: string;
  lockAssetClass?: boolean;
  /**
   * "edit" seeds every field from the order named by `orderID` and PATCHes
   * instead of POSTing — the same form, correcting instead of raising. The
   * asset class and side can never change this way; see UpdateOrder on the
   * Go side for why.
   */
  mode?: "create" | "edit";
  /** Required when mode is "edit". */
  orderID?: string;
  className?: string;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.ordersCreate);
  const isEdit = mode === "edit";

  const [open, setOpen] = useState(false);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[]>([]);
  const [portfoliosLoaded, setPortfoliosLoaded] = useState(false);
  const [portfolioID, setPortfolioID] = useState("");
  const [specs, setSpecs] = useState<OrderCaptureSpec[]>([]);
  const [selectedAsset, setSelectedAsset] = useState(assetClass ?? "");
  const [selectedSide, setSelectedSide] = useState("");
  const [instrument, setInstrument] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(CURRENCIES[0]);
  const [priceRate, setPriceRate] = useState("");
  const [placementDate, setPlacementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maturityDate, setMaturityDate] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [chartAccounts, setChartAccounts] = useState<AccountOption[]>([]);
  // An explicit choice of which ledger account the principal posts to,
  // overriding the asset class's own automatic resolution. Blank leaves it
  // to resolve itself exactly as it always has — see services/orders.go.
  const [accountCode, setAccountCode] = useState("");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [rationale, setRationale] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [orderNumber, setOrderNumber] = useState("");
  const [loadingOrder, setLoadingOrder] = useState(isEdit);
  // Once anything has posted against the order, its financial terms can no
  // longer move through this form — see UpdateOrder on the Go side. Greyed
  // out here rather than left to submit and be refused, so a correction to
  // the counterparty or the rationale is not blocked by fields nobody is
  // actually trying to change.
  const [termsLocked, setTermsLocked] = useState(false);
  // The rate as it stood when the form opened — the one locked field this
  // form still lets move, on a fixed deposit, since a rate wrong from the
  // placement's own start cannot be fixed by a dated change going forward
  // either. Kept so a change can be detected and routed through the
  // correction endpoint instead of the locked general one — see onSubmit.
  const [originalPriceRate, setOriginalPriceRate] = useState("");
  const [rateCorrectionReason, setRateCorrectionReason] = useState("");
  // Whether any profit has actually moved against this order yet — pushed,
  // or seeded already — which is exactly what SetOpeningAccruedProfit on
  // the Go side also refuses on, so the cutover control is offered only
  // while it would actually be accepted.
  const [profitReceivedToDate, setProfitReceivedToDate] = useState(0);
  const [openingAccrued, setOpeningAccrued] = useState("");
  const [openingAccruedReason, setOpeningAccruedReason] = useState("");
  const [openingAccruedError, setOpeningAccruedError] = useState<string | null>(null);
  const [openingAccruedNote, setOpeningAccruedNote] = useState<string | null>(null);
  const [seedingOpeningAccrued, setSeedingOpeningAccrued] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    api
      .get<PortfolioSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.list))
      .then((rows) => {
        if (cancelled) return;
        const list = rows ?? [];
        setPortfolios(list);
        if (list.length && !isEdit) setPortfolioID((current) => current || list[0].id);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load portfolios");
      })
      .finally(() => {
        if (!cancelled) setPortfoliosLoaded(true);
      });

    listOrderCaptureSpecs()
      .then((rows) => {
        if (cancelled) return;
        const list = rows ?? [];
        setSpecs(list);
        if (list.length && !isEdit) setSelectedAsset((current) => current || list[0].asset_class);
      })
      .catch(() => undefined);

    listCustodians()
      .then((rows) => {
        if (!cancelled) setCustodians((rows ?? []).filter((row) => row.active));
      })
      .catch(() => undefined);

    listLedgerAccounts()
      .then((rows) => {
        if (cancelled) return;
        setChartAccounts(
          (rows ?? [])
            .filter((row) => row.level === "ACCOUNT")
            .map((row) => ({ code: row.code, name: row.name })),
        );
      })
      .catch(() => undefined);

    if (isEdit && orderID) {
      fetchOrder(orderID)
        .then((order) => {
          if (cancelled) return;
          setOrderNumber(order.order_number ?? "");
          setTermsLocked(Boolean(order.terms_locked));
          setProfitReceivedToDate(order.profit_received_to_date ?? 0);
          setPortfolioID(order.portfolio_id);
          setSelectedAsset(order.asset_class ?? "");
          setSelectedSide(order.side);
          setInstrument(order.instrument_id);
          setAmount(String(order.amount));
          setCurrency(order.currency ?? CURRENCIES[0]);
          setPriceRate(order.price_rate ? String(order.price_rate) : "");
          setOriginalPriceRate(order.price_rate ? String(order.price_rate) : "");
          setRateCorrectionReason("");
          setPlacementDate(dateOnly(order.placement_date));
          setMaturityDate(dateOnly(order.maturity_date));
          setCounterparty(order.counterparty ?? "");
          setAccountCode(order.account_code ?? "");
          setDetails(order.details ?? {});
          setRationale(order.rationale ?? "");
          setError(null);
        })
        .catch((cause) => {
          if (!cancelled) setError(cause instanceof ApiError ? cause.message : "The order could not be loaded");
        })
        .finally(() => {
          if (!cancelled) setLoadingOrder(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, isEdit, orderID]);

  if (!allowed) {
    return (
      <button
        type="button"
        className={className}
        disabled
        title={`Requires the ${PERMISSIONS.ordersCreate} permission`}
      >
        {label}
      </button>
    );
  }

  const spec = specs.find((row) => row.asset_class === selectedAsset) ?? {
    ...NEUTRAL_SPEC,
    asset_class: selectedAsset,
  };
  // Derived rather than stored: a side left over from the previous class may
  // not be one this class deals in at all.
  const side = spec.sides.includes(selectedSide) ? selectedSide : spec.sides[0];

  /** The fields a custodian's own terms touch on the class actually
   *  selected — a facility has no basis or withholding fields to set, a
   *  deposit has both. */
  function custodyFieldsFor(assetClass: string, terms: CustodyTerms): Record<string, string> {
    const fields: Record<string, string> = { custody_fee_pct: String(terms.pct) };
    if (assetClass.trim().toLowerCase() !== "fixed deposit") return fields;
    if (terms.basis) fields.custody_fee_basis = terms.basis;
    if (terms.withholdingTaxPct !== undefined) fields.withholding_tax_pct = String(terms.withholdingTaxPct);
    if (terms.finalWithholdingTaxPct !== undefined) {
      fields.final_withholding_tax_pct = String(terms.finalWithholdingTaxPct);
    }
    return fields;
  }

  function onAssetChange(next: string) {
    setSelectedAsset(next);
    // The detail belongs to the class it was captured under; carrying it
    // across would submit one class's terms against another's order.
    setDetails({});
    // A custodian already chosen still prices the same way under the new
    // class, where that class even has a custody fee of its own to price.
    if (counterparty && CUSTODY_FEE_CLASSES.has(next.trim().toLowerCase())) {
      const terms = custodyTermsFor(counterparty);
      if (terms) {
        setDetails((current) => ({ ...current, ...custodyFieldsFor(next, terms) }));
      }
    }
  }

  /** Setting the custodian also prices the custody fee — and, on a fixed
   *  deposit, its basis and withholding treatment — at whatever that bank
   *  actually charges; see custodyTermsFor. Picking a custodian with no
   *  terms on file leaves the fields as they stood, so anything typed by
   *  hand for an unlisted bank is never overwritten. */
  function chooseCustodian(name: string) {
    setCounterparty(name);
    if (!CUSTODY_FEE_CLASSES.has(selectedAsset.trim().toLowerCase())) return;
    const terms = custodyTermsFor(name);
    if (terms) {
      setDetails((current) => ({ ...current, ...custodyFieldsFor(selectedAsset, terms) }));
    }
  }

  const isFixedDepositEdit = isEdit && selectedAsset.trim().toLowerCase() === "fixed deposit";
  const rateChanged =
    isFixedDepositEdit && priceRate.trim() !== "" && Number(priceRate) !== Number(originalPriceRate);

  async function onSubmit() {
    setError(null);

    const parsedAmount = Number(amount.replace(/,/g, ""));
    if (!isEdit && !portfolioID) return setError("Select a portfolio");
    if (!instrument.trim()) return setError(`Enter the ${spec.instrument_label}`);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return setError("Enter a valid amount");
    if (!placementDate) return setError("Give the date the money is placed");
    if (maturityDate && maturityDate < placementDate) {
      return setError("The maturity date falls before the placement date");
    }
    const missing = spec.fields.find((field) => field.required && !details[field.key]?.trim());
    if (missing) return setError(`${missing.label} is required on a ${spec.asset_class} order`);
    if (termsLocked && rateChanged && !rateCorrectionReason.trim()) {
      return setError("Say why the original rate was wrong — recorded on the audit trail.");
    }

    setPending(true);
    try {
      // On a locked fixed deposit, the rate is the one financial term this
      // form still lets move — see CorrectFixedDepositRate on the Go side.
      // Routed through its own endpoint first, so the order's own rate is
      // already corrected by the time updateOrder runs below and sees the
      // same value coming back, rather than a locked field appearing to
      // change under it.
      if (termsLocked && rateChanged && orderID) {
        await correctFixedDepositRate(orderID, Number(priceRate), rateCorrectionReason.trim());
      }
      if (isEdit && orderID) {
        await updateOrder(orderID, {
          portfolio_id: portfolioID || undefined,
          instrument_id: instrument.trim(),
          amount: parsedAmount,
          currency,
          price_rate: Number(priceRate) || 0,
          placement_date: placementDate,
          maturity_date: maturityDate || undefined,
          counterparty: counterparty.trim() || undefined,
          account_code: accountCode || undefined,
          rationale: spec.hide_rationale ? undefined : rationale.trim() || undefined,
          details,
        });
      } else {
        await createOrder({
          portfolio_id: portfolioID,
          instrument_id: instrument.trim(),
          asset_class: selectedAsset,
          side,
          amount: parsedAmount,
          currency,
          price_rate: Number(priceRate) || 0,
          placement_date: placementDate,
          maturity_date: maturityDate || undefined,
          counterparty: counterparty.trim() || undefined,
          account_code: accountCode || undefined,
          // A term this class does not ask for is never submitted, whatever a
          // previously selected class left in the field.
          rationale: spec.hide_rationale ? undefined : rationale.trim() || undefined,
          details,
        });
      }
      setOpen(false);
      if (!isEdit) {
        setInstrument("");
        setAmount("");
        setPriceRate("");
        setMaturityDate("");
        setCounterparty("");
        setAccountCode("");
        setRationale("");
        setDetails({});
      }
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError ? cause.message : isEdit ? "Could not save changes" : "Could not submit for approval",
      );
    } finally {
      setPending(false);
    }
  }

  const noPortfolios = !isEdit && portfoliosLoaded && portfolios.length === 0;

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title ?? (isEdit ? `Edit Order — ${orderNumber || "…"}` : "New Investment — Pre-Trade Capture")}
        description={
          isEdit
            ? "Corrects this order's own terms. Refused once anything has posted against it or it has rolled over — use a dated rate or split change for the split or rate going forward instead."
            : "Submitting raises the order and executes it immediately."
        }
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onSubmit}
              disabled={pending || noPortfolios || loadingOrder}
            >
              {pending ? "Saving…" : isEdit ? "Save changes" : "Submit for Approval"}
            </button>
          </>
        }
      >
        {isEdit && loadingOrder ? <p className="muted mt-0">Loading the order…</p> : null}
        {noPortfolios ? (
          <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
            No portfolios exist yet. Create a portfolio against a client first — an investment is
            always captured against a mandate.
          </p>
        ) : null}

        {!spec.in_universe && spec.asset_class ? (
          <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
            The investment universe carries no class called {spec.asset_class}. The order executes
            normally, but nothing will be reported against a class for it until one of that exact
            name is added to the register.
          </p>
        ) : null}

        {termsLocked ? (
          <p className="text-[11px] text-muted bg-[#f4f6f7] border border-line rounded-md px-3 py-2 mb-3">
            This order has money posted against it in the ledger, so its portfolio, currency, amount{" "}
            {isFixedDepositEdit ? null : "and rate "}and placement date can no longer move — greyed out
            below. The instrument label, custodian, maturity date, rationale and the class&rsquo;s own
            detail fields can still be corrected
            {isFixedDepositEdit
              ? " — and, for a fixed deposit, the rate itself, but only to correct one that was wrong from the start; a dated rate change in Profit schedule reprices it going forward instead."
              : "."}
          </p>
        ) : null}

        <FormGrid>
          <Field label="Client / Portfolio" full>
            <Select
              value={portfolioID}
              disabled={termsLocked}
              onChange={(event) => setPortfolioID(event.target.value)}
            >
              {portfolios.length === 0 ? <option value="">No portfolios available</option> : null}
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name} — {portfolio.client_name} ({formatKsh(portfolio.aum)})
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Asset class"
            hint={isEdit ? "Cannot change on an order already raised." : "Sets which terms this order is captured on."}
          >
            <Select
              value={selectedAsset}
              disabled={lockAssetClass || isEdit}
              onChange={(event) => onAssetChange(event.target.value)}
            >
              {specs.length === 0 ? <option value={selectedAsset}>{selectedAsset}</option> : null}
              {specs.map((option) => (
                <option key={option.asset_class} value={option.asset_class}>
                  {option.asset_class}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={spec.side_label}
            hint={isEdit ? "Cannot change on an order already raised." : undefined}
          >
            <Select value={side} disabled={isEdit} onChange={(event) => setSelectedSide(event.target.value)}>
              {spec.sides.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field
            label="Currency"
            hint={termsLocked ? "Money has posted against this order — the currency can no longer move." : "What the amount below is denominated in."}
          >
            <Select value={currency} disabled={termsLocked} onChange={(event) => setCurrency(event.target.value)}>
              {CURRENCIES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label={`${spec.amount_label} (${currency})`}>
            <AmountInput
              placeholder="100,000,000"
              value={amount}
              disabled={termsLocked}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>

          <Field
            label={spec.rate_label}
            hint={
              termsLocked && isFixedDepositEdit
                ? "Money has posted at the rate above. A dated rate change (in the placement's own Profit schedule) reprices it going forward only — edit here only to correct a rate that was wrong from the start, and say why below."
                : termsLocked
                  ? "Money has posted against this order at this rate — it can no longer move."
                  : undefined
            }
          >
            <Input
              inputMode="decimal"
              placeholder="98.42"
              value={priceRate}
              disabled={termsLocked && !isFixedDepositEdit}
              onChange={(event) => setPriceRate(event.target.value)}
            />
          </Field>

          {termsLocked && rateChanged ? (
            <Field label="Why the original rate was wrong" full>
              <Input
                placeholder="e.g. cutover import stored the rate as a fraction instead of a percentage"
                value={rateCorrectionReason}
                onChange={(event) => setRateCorrectionReason(event.target.value)}
              />
            </Field>
          ) : null}

          <Field label={spec.instrument_label} full>
            <Input
              placeholder={spec.instrument_label}
              value={instrument}
              onChange={(event) => setInstrument(event.target.value)}
            />
          </Field>

          <Field
            label="Custodian bank"
            hint={
              CUSTODY_FEE_CLASSES.has(selectedAsset.trim().toLowerCase())
                ? "Absa and BOA price their own custody fee onto the order below; any other custodian keeps the class's standard rate."
                : "From the custodian register, or any account in the chart of accounts."
            }
          >
            <Select value={counterparty} onChange={(event) => chooseCustodian(event.target.value)}>
              <option value="">Not stated</option>
              {custodians.length ? (
                <optgroup label="Custodian register">
                  {custodians.map((custodian) => (
                    <option key={custodian.id} value={custodian.name}>
                      {custodian.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {chartAccounts.length ? (
                <optgroup label="Chart of accounts">
                  {chartAccounts.map((account) => (
                    <option key={account.code} value={`${account.code} - ${account.name}`}>
                      {account.code} - {account.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </Select>
          </Field>

          <Field
            label="Ledger account affected"
            hint={
              termsLocked
                ? "Money has posted against this order — the account it posted to can no longer move."
                : "Leave unset to resolve automatically from the asset class, the same as every order placed before this field existed. Pick one here only to post this placement's principal to a specific account instead."
            }
          >
            <Select value={accountCode} onChange={(event) => setAccountCode(event.target.value)} disabled={termsLocked}>
              <option value="">Resolve automatically from asset class</option>
              {chartAccounts.map((account) => (
                <option key={account.code} value={account.code}>
                  {account.code} · {account.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={spec.placement_label}
            hint={
              termsLocked
                ? "Money has posted against this order on this date — it can no longer move."
                : "The day the money goes out; today unless agreed otherwise."
            }
          >
            <Input
              type="date"
              value={placementDate}
              disabled={termsLocked}
              onChange={(event) => setPlacementDate(event.target.value)}
            />
          </Field>

          <Field
            label={spec.maturity_label}
            hint="Dated instruments only — drives the maturity ladder."
          >
            <Input
              type="date"
              value={maturityDate}
              onChange={(event) => setMaturityDate(event.target.value)}
            />
          </Field>

          {spec.fields.length ? (
            <div className="sm:col-span-2 label border-t border-line pt-3">
              {spec.asset_class} terms
            </div>
          ) : null}

          {selectedAsset.trim().toLowerCase() === "fixed deposit" ? (
            <p className="sm:col-span-2 text-[11px] text-gray-600 bg-[#f7faf9] border border-[#dce9e6] rounded-md px-3 py-2 -mt-2 mb-0">
              Gross profit = principal × rate × days held ÷ day-count basis — struck on{" "}
              <b>{dayCountBasisFor(currency)} days</b> for a placement in {currency}
              {dayCountBasisFor(currency) === 360 ? " (360 for USD)" : " (365 for every other currency)"}.
              Days held is End − Start by default (the day count field below); choosing Inclusive adds
              one more day for the end date itself. Choosing Monthly instead windows by the calendar —
              a stub to the end of the placement month, a full calendar month at a time after, and a
              final stub from the 1st to maturity — rather than from the placement's own anniversary.
              A deposit rolling over monthly from its own start
              date — 13 December to 13 January, say — reads as one period, its whole profit credited to
              the month it ends in, not split across the two calendar months it spans. The custody fee
              above follows the custodian: Absa prices on the principal, a twelfth of the annual rate
              each month; BOA prices on the profit each month actually earns and carries no
              withholding, at source or final.
            </p>
          ) : null}

          {spec.fields.flatMap((field) => {
            const rows = [
              <DetailField
                key={field.key}
                field={withPricingBasisHint(field, details)}
                value={details[field.key] ?? ""}
                onChange={(value) => setDetails((current) => ({ ...current, [field.key]: value }))}
              />,
            ];
            // Only one price is ever entered; the other basis's price is
            // worked out from it live, the way the prototype's own preview
            // does, rather than asked for twice.
            if (field.key === "price_pct_nominal") {
              rows.push(
                <SukukCounterpartPrice
                  key="sukuk-counterpart-price"
                  amount={amount}
                  priceRate={priceRate}
                  tradeDate={placementDate}
                  details={details}
                />,
              );
            }
            return rows;
          })}

          {!spec.hide_rationale ? (
            <Field label="Investment rationale" full>
              <Textarea
                rows={3}
                placeholder="Purpose, expected return, liquidity and strategic rationale"
                value={rationale}
                onChange={(event) => setRationale(event.target.value)}
              />
            </Field>
          ) : null}
        </FormGrid>

        <FormError message={error} />

        {isEdit &&
        orderID &&
        selectedAsset.trim().toLowerCase() === "fixed deposit" &&
        profitReceivedToDate === 0 ? (
          <div className="border-t border-line pt-3 mt-3">
            <div className="label mb-1">Opening accrued profit at cutover</div>
            <p className="muted mt-0 mb-2">
              For a historical placement captured into this system after it had already been
              earning for a while — the amount receivable its early months already earned and
              collected under the old book, before this one existed. Seeding this stops the
              accrual engine from re-accruing those months as this period&rsquo;s own income. A
              one-time figure: refused once any profit has actually moved through this system.
            </p>
            <FormGrid>
              <Field label="Amount already accrued" hint={`In ${currency}, the placement's own currency.`}>
                <AmountInput
                  placeholder="0.00"
                  value={openingAccrued}
                  onChange={(event) => setOpeningAccrued(event.target.value)}
                />
              </Field>
              <Field label="Reason" full hint="Recorded on the audit trail.">
                <Input
                  placeholder="Carried over from the old book at cutover"
                  value={openingAccruedReason}
                  onChange={(event) => setOpeningAccruedReason(event.target.value)}
                />
              </Field>
            </FormGrid>
            <FormError message={openingAccruedError} />
            {openingAccruedNote ? <p className="text-[#1f7a5c] text-xs mt-1">{openingAccruedNote}</p> : null}
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={seedingOpeningAccrued || !openingAccrued}
              onClick={() => {
                setOpeningAccruedError(null);
                setOpeningAccruedNote(null);
                const amount = Number(openingAccrued);
                if (!Number.isFinite(amount) || amount < 0) {
                  setOpeningAccruedError("Enter the amount already accrued");
                  return;
                }
                setSeedingOpeningAccrued(true);
                void setOpeningAccruedProfit(orderID, amount, openingAccruedReason)
                  .then((order) => {
                    setProfitReceivedToDate(order.profit_received_to_date ?? amount);
                    setOpeningAccruedNote(
                      `Seeded. This placement now reads as ${amount.toLocaleString()} ${currency} already accrued.`,
                    );
                  })
                  .catch((cause) => {
                    setOpeningAccruedError(
                      cause instanceof ApiError ? cause.message : "Could not seed the opening accrued amount",
                    );
                  })
                  .finally(() => setSeedingOpeningAccrued(false));
              }}
            >
              {seedingOpeningAccrued ? "Seeding…" : "Seed opening accrued profit"}
            </button>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/**
 * A sukuk's price means something different depending on which basis it was
 * quoted on, so the field has to say which — the same way the prototype
 * relabels it live as the Pricing Basis is picked: clean price excludes
 * accrued profit, dirty price already carries it. Anything other than
 * "Dirty Price" (including nothing picked yet) reads as clean, the same
 * default the pricing breakdown itself falls back to.
 */
function withPricingBasisHint(
  field: OrderCaptureField,
  details: Record<string, string>,
): OrderCaptureField {
  if (field.key !== "price_pct_nominal") return field;
  const dirty = details.pricing_basis === "Dirty Price";
  return {
    ...field,
    label: dirty ? "Dirty Price (% of nominal)" : "Clean Price (% of nominal)",
    hint: dirty
      ? "Dirty price: accrued profit is already included in this figure."
      : "Clean price: accrued profit is excluded from this figure, and added separately.",
  };
}

/**
 * The other basis's price, worked out live from whichever one was entered —
 * the counterpart to withPricingBasisHint above. Silent until there is
 * enough to compute from: a face value, a coupon rate, a price, a trade
 * date and a last coupon date, the same gate the prototype's own live
 * preview uses.
 */
function SukukCounterpartPrice({
  amount,
  priceRate,
  tradeDate,
  details,
}: {
  amount: string;
  priceRate: string;
  tradeDate: string;
  details: Record<string, string>;
}) {
  const result = computeCounterpartPrice({
    face: Number(amount.replace(/,/g, "")) || 0,
    rate: Number(priceRate) || 0,
    price: Number(details.price_pct_nominal) || 0,
    pricingBasis: details.pricing_basis ?? "",
    dayCountBasis: details.day_count_basis ?? "",
    lastCouponDate: details.last_coupon_date ?? "",
    tradeDate,
    accruedOverride: Number(details.accrued_profit_override) || 0,
  });
  if (!result) return null;

  return (
    <p className="sm:col-span-2 muted text-[11px] -mt-2 mb-0">
      Works out to a {result.basis.toLowerCase()} of {result.pricePct.toFixed(3)}% of nominal — {result.days}{" "}
      day{result.days === 1 ? "" : "s"}&apos; accrued profit on a {Number(priceRate).toFixed(2)}% coupon.
    </p>
  );
}

/** One asset-class-specific term, rendered as the spec describes it. */
function DetailField({
  field,
  value,
  onChange,
}: {
  field: OrderCaptureField;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={field.required ? `${field.label} *` : field.label} hint={field.hint}>
      {field.type === "select" ? (
        <Select value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Not stated</option>
          {(field.options ?? []).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </Select>
      ) : (
        <Input
          type={field.type === "date" ? "date" : "text"}
          inputMode={field.type === "number" ? "decimal" : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
