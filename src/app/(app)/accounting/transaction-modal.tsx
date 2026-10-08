"use client";

import { useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { createTransaction } from "@/lib/api/accounting";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { LedgerAccount, TransactionType } from "@/lib/types";
import type { PortfolioOption } from "./funds-panels";

const TYPES: TransactionType[] = [
  "RECEIPT",
  "INVESTMENT",
  "PROFIT",
  "PROFIT_RECEIVED",
  "FEE",
  "WITHDRAWAL",
  "TRANSFER",
  "JOURNAL",
];

const CURRENCIES = ["USD", "KES", "GBP", "EUR"];

const ASSET_CLASSES = [
  "Sukuk",
  "Wakala Fixed Deposit",
  "Property",
  "Special Fund",
  "Private Financing",
  "Other",
];

/**
 * The posting each type produces, shown to the maker before they save. The
 * authority is services.postingRules on the Go side; this is the same mapping
 * stated in words so a capture is never a guess about where it lands.
 */
const POSTING_NARRATIVE: Record<string, string> = {
  RECEIPT: "Debit 1000 Cash · Credit 2100 Client Funds",
  INVESTMENT: "Debit the asset class's investment account · Credit 1000 Cash",
  PROFIT: "Debit 1100 Profit Receivable · Credit 2100 Client Funds",
  FEE: "Debit 2100 Client Funds · Credit 4400 Management Fee Income",
  WITHDRAWAL: "Debit 2100 Client Funds · Credit 1000 Cash",
  TRANSFER: "Debit and credit 2100 Client Funds — the movement is between two portfolios",
  JOURNAL: "You name both sides below",
};

export function TransactionModal({
  open,
  initialType,
  portfolios,
  accounts,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialType?: TransactionType;
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
  onClose: () => void;
  onSaved: () => void;
}) {
  // Seeded from initialType. Opening the form from a tab that names its type
  // ("Add Journal Entry") remounts this component — the workspace keys it on
  // the type — so the seed is re-applied without syncing state in an effect.
  const [type, setType] = useState<TransactionType>(initialType ?? "RECEIPT");
  const [txnDate, setTxnDate] = useState(new Date().toISOString().slice(0, 10));
  const [portfolioId, setPortfolioId] = useState(portfolios[0]?.id ?? "");
  const [counterPortfolioId, setCounterPortfolioId] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [fxRate, setFxRate] = useState("1");
  const [reference, setReference] = useState("");
  const [assetClass, setAssetClass] = useState(ASSET_CLASSES[0]);
  const [debitAccount, setDebitAccount] = useState("");
  const [creditAccount, setCreditAccount] = useState("");
  const [narration, setNarration] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const isJournal = type === "JOURNAL";
  const isTransfer = type === "TRANSFER";
  const isInvestment = type === "INVESTMENT";
  const isForeign = currency !== "USD";

  const counterOptions = portfolios.filter((option) => option.id !== portfolioId);

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      await createTransaction({
        txn_type: type,
        txn_date: txnDate,
        reference: reference.trim() || undefined,
        portfolio_id: isJournal ? portfolioId || undefined : portfolioId,
        counter_portfolio_id: isTransfer ? counterPortfolioId : undefined,
        asset_class: isInvestment ? assetClass : undefined,
        currency,
        amount: Number(amount),
        fx_rate: Number(fxRate) || 1,
        debit_account: isJournal ? debitAccount : undefined,
        credit_account: isJournal ? creditAccount : undefined,
        narration: narration.trim() || undefined,
      });
      setAmount("");
      setReference("");
      setNarration("");
      onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not capture the transaction");
    } finally {
      setPending(false);
    }
  }

  const incomplete =
    !amount ||
    Number(amount) <= 0 ||
    (!isJournal && !portfolioId) ||
    (isTransfer && !counterPortfolioId) ||
    (isJournal && (!debitAccount || !creditAccount));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Transaction"
      description="One capture creates the client-funds movement, the sub-ledger link and the audit entry. A checker posts it, which is when the journal entries are written."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={pending || incomplete}
          >
            {pending ? "Saving…" : "Save & Route for Posting"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Transaction type">
          <Select value={type} onChange={(event) => setType(event.target.value as TransactionType)}>
            {TYPES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field label="Transaction date">
          <Input
            type="date"
            value={txnDate}
            onChange={(event) => setTxnDate(event.target.value)}
          />
        </Field>

        <Field
          label={isJournal ? "Portfolio (optional)" : "Portfolio"}
          hint={
            isJournal
              ? "Leave unset for a house journal that touches no client money."
              : portfolios.find((option) => option.id === portfolioId)?.clientName
          }
        >
          <Select value={portfolioId} onChange={(event) => setPortfolioId(event.target.value)}>
            {isJournal ? <option value="">House journal — no portfolio</option> : null}
            {portfolios.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>

        {isTransfer ? (
          <Field label="Transfer to portfolio" hint="A transfer has two sides; this is the receiving one.">
            <Select
              value={counterPortfolioId}
              onChange={(event) => setCounterPortfolioId(event.target.value)}
            >
              <option value="">Select a portfolio…</option>
              {counterOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {isInvestment ? (
          <Field label="Asset class" hint="Decides which investment account the cost is capitalised in.">
            <Select value={assetClass} onChange={(event) => setAssetClass(event.target.value)}>
              {ASSET_CLASSES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Currency">
          <Select
            value={currency}
            onChange={(event) => {
              setCurrency(event.target.value);
              if (event.target.value === "USD") setFxRate("1");
            }}
          >
            {CURRENCIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field label="Amount">
          <AmountInput
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
          />
        </Field>

        <Field
          label="FX rate to KES"
          hint={isForeign ? "The ledger is kept in KES; this restates the amount." : "KES needs no conversion."}
        >
          <Input
            type="number"
            min="0"
            step="0.000001"
            value={fxRate}
            onChange={(event) => setFxRate(event.target.value)}
            disabled={!isForeign}
          />
        </Field>

        <Field label="Reference" hint="Left blank, the service allocates the next in sequence.">
          <Input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="RCT- / INV- / PRF- / FEE- / WDL-"
          />
        </Field>

        {isJournal ? (
          <>
            <Field label="Debit account">
              <Select
                value={debitAccount}
                onChange={(event) => setDebitAccount(event.target.value)}
              >
                <option value="">Select an account…</option>
                {accounts.map((account) => (
                  <option key={account.code} value={account.code}>
                    {account.code} · {account.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Credit account">
              <Select
                value={creditAccount}
                onChange={(event) => setCreditAccount(event.target.value)}
              >
                <option value="">Select an account…</option>
                {accounts.map((account) => (
                  <option key={account.code} value={account.code}>
                    {account.code} · {account.name}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        ) : null}

        <Field label="Narration" full>
          <Textarea
            rows={3}
            value={narration}
            onChange={(event) => setNarration(event.target.value)}
            placeholder="Describe the movement and the source document reference…"
          />
        </Field>
      </FormGrid>

      <div className="mt-4 rounded-lg border border-[#dce9e6] bg-[#f7faf9] px-3 py-2.5">
        <span className="label">Posting this will make</span>
        <p className="m-0 mt-1 font-semibold text-[#24504a]">{POSTING_NARRATIVE[type]}</p>
        {isForeign && Number(fxRate) > 0 && Number(amount) > 0 ? (
          <p className="muted m-0 mt-1.5">
            {currency} {Number(amount).toLocaleString("en-KE")} × {fxRate} = KES{" "}
            {(Number(amount) * Number(fxRate)).toLocaleString("en-KE", {
              maximumFractionDigits: 2,
            })}{" "}
            in the ledger.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** The button that opens the capture form, disabled where the role cannot write. */
export function NewTransactionButton({
  label = "＋ New Transaction",
  variant = "primary",
  onOpen,
}: {
  label?: string;
  variant?: "primary" | "secondary";
  onOpen: () => void;
}) {
  const { can } = useAuth();

  if (!can(PERMISSIONS.accountingWrite)) {
    return (
      <button
        type="button"
        className={`btn-${variant}`}
        disabled
        title={`Requires the ${PERMISSIONS.accountingWrite} permission`}
      >
        {label}
      </button>
    );
  }

  return (
    <button type="button" className={`btn-${variant}`} onClick={onOpen}>
      {label}
    </button>
  );
}
