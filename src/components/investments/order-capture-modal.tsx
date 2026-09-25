"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { createOrder, listCustodians } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatKsh } from "@/lib/format";
import type { Custodian, PortfolioSummary } from "@/lib/types";

export const ASSET_CLASSES = [
  "Sukuk",
  "Fixed Deposit",
  "Property",
  "Special Fund",
  "Private Financing",
];

const SIDES = ["BUY", "SELL", "PLACE"];

/** What an order can be placed in. The books are kept in shillings; an
 *  instrument is bought in whatever it is denominated in. */
const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

/**
 * Single capture flow behind every "new investment" action in the product.
 * The ERD models investments as orders against a portfolio, so Sukuk trades,
 * placements, property acquisitions, special fund subscriptions and financing
 * differ only by asset class and side — this modal is parameterised on those
 * rather than duplicated per screen.
 */
export function OrderCaptureModal({
  label,
  title,
  assetClass,
  side,
  lockAssetClass = false,
  counterpartyLabel = "Instrument / ISIN / counterparty",
}: {
  label: string;
  title?: string;
  assetClass?: string;
  side?: string;
  lockAssetClass?: boolean;
  counterpartyLabel?: string;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.ordersCreate);

  const [open, setOpen] = useState(false);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[]>([]);
  const [portfoliosLoaded, setPortfoliosLoaded] = useState(false);
  const [portfolioID, setPortfolioID] = useState("");
  const [instrument, setInstrument] = useState("");
  const [selectedAsset, setSelectedAsset] = useState(assetClass ?? ASSET_CLASSES[0]);
  const [selectedSide, setSelectedSide] = useState(side ?? SIDES[0]);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(CURRENCIES[0]);
  const [priceRate, setPriceRate] = useState("");
  const [placementDate, setPlacementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maturityDate, setMaturityDate] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [rationale, setRationale] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    api
      .get<PortfolioSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.list))
      .then((rows) => {
        if (cancelled) return;
        const list = rows ?? [];
        setPortfolios(list);
        if (list.length) setPortfolioID((current) => current || list[0].id);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load portfolios");
      })
      .finally(() => {
        if (!cancelled) setPortfoliosLoaded(true);
      });

    listCustodians()
      .then((rows) => {
        if (!cancelled) setCustodians((rows ?? []).filter((row) => row.active));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.ordersCreate} permission`}
      >
        {label}
      </button>
    );
  }

  async function onSubmit() {
    setError(null);

    const parsedAmount = Number(amount.replace(/,/g, ""));
    if (!portfolioID) return setError("Select a portfolio");
    if (!instrument.trim()) return setError("Enter the instrument, issuer or counterparty");
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return setError("Enter a valid amount");
    if (!placementDate) return setError("Give the date the money is placed");
    if (maturityDate && maturityDate < placementDate) {
      return setError("The maturity date falls before the placement date");
    }

    setPending(true);
    try {
      await createOrder({
        portfolio_id: portfolioID,
        instrument_id: instrument.trim(),
        asset_class: selectedAsset,
        side: selectedSide,
        amount: parsedAmount,
        currency,
        price_rate: Number(priceRate) || 0,
        placement_date: placementDate,
        maturity_date: maturityDate || undefined,
        counterparty: counterparty.trim() || undefined,
        rationale: rationale.trim() || undefined,
      });
      setOpen(false);
      setInstrument("");
      setAmount("");
      setPriceRate("");
      setMaturityDate("");
      setCounterparty("");
      setRationale("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not submit for approval");
    } finally {
      setPending(false);
    }
  }

  const noPortfolios = portfoliosLoaded && portfolios.length === 0;

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        {label}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title ?? "New Investment — Pre-Trade Capture"}
        description="Submitting raises an order and opens its approval at the checker stage."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onSubmit}
              disabled={pending || noPortfolios}
            >
              {pending ? "Submitting…" : "Submit for Approval"}
            </button>
          </>
        }
      >
        {noPortfolios ? (
          <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
            No portfolios exist yet. Create a portfolio against a client first — an investment is
            always captured against a mandate.
          </p>
        ) : null}

        <FormGrid>
          <Field label="Client / Portfolio" full>
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              {portfolios.length === 0 ? <option value="">No portfolios available</option> : null}
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name} — {portfolio.client_name} ({formatKsh(portfolio.aum)})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Asset class">
            <Select
              value={selectedAsset}
              disabled={lockAssetClass}
              onChange={(event) => setSelectedAsset(event.target.value)}
            >
              {ASSET_CLASSES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label="Side">
            <Select value={selectedSide} onChange={(event) => setSelectedSide(event.target.value)}>
              {SIDES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label="Currency" hint="What the amount below is denominated in.">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              {CURRENCIES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field label={`Amount (${currency})`}>
            <AmountInput
              placeholder="100,000,000"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>

          <Field label="Price / rate">
            <Input
              inputMode="decimal"
              placeholder="98.42"
              value={priceRate}
              onChange={(event) => setPriceRate(event.target.value)}
            />
          </Field>

          <Field label={counterpartyLabel} full>
            <Input
              placeholder="Enter security, issuer, property or counterparty"
              value={instrument}
              onChange={(event) => setInstrument(event.target.value)}
            />
          </Field>

          <Field
            label="Custodian bank"
            hint={
              custodians.length
                ? "From the custodian register."
                : "No active custodians in the register yet."
            }
          >
            <Select value={counterparty} onChange={(event) => setCounterparty(event.target.value)}>
              <option value="">Not stated</option>
              {custodians.map((custodian) => (
                <option key={custodian.id} value={custodian.name}>
                  {custodian.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Placement date" hint="The day the money goes out; today unless agreed otherwise.">
            <Input
              type="date"
              value={placementDate}
              onChange={(event) => setPlacementDate(event.target.value)}
            />
          </Field>

          <Field label="Maturity date" hint="Dated instruments only — drives the maturity ladder.">
            <Input
              type="date"
              value={maturityDate}
              onChange={(event) => setMaturityDate(event.target.value)}
            />
          </Field>

          <Field label="Investment rationale" full>
            <Textarea
              rows={3}
              placeholder="Purpose, expected return, liquidity and strategic rationale"
              value={rationale}
              onChange={(event) => setRationale(event.target.value)}
            />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
