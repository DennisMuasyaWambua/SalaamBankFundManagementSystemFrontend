"use client";

import { useEffect, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { listFunds, updatePortfolio } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import {
  listCustodians,
  listCustodyCashAccounts,
  resolveCustodyCashAccount,
} from "@/lib/api/operations";
import { dateOnly, formatMoney } from "@/lib/format";
import type {
  Custodian,
  CustodyCashAccountOption,
  FundView,
  LedgerAccount,
  PortfolioSummary,
  PortfolioUpdatePayload,
} from "@/lib/types";

/**
 * Editing a portfolio already opened — the descriptive fields, and the
 * currency and placement amount while nothing has been placed against them
 * yet.
 *
 * A blank left in an optional field is not the same as clearing it: the API
 * treats a blank as "leave this alone" so an edit can carry only what
 * changed, so clearing a field is said by name instead — worked out here from
 * what the field held when the dialog opened and holds now.
 */

const MANDATES = ["Balanced Shariah", "Income", "Real Estate", "Growth", "Capital Preservation"];

export function EditPortfolioButton({
  portfolio,
  onSaved,
}: {
  portfolio: PortfolioSummary;
  onSaved: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        Edit
      </button>
      {open ? (
        <EditPortfolioDialog
          portfolio={portfolio}
          onClose={() => setOpen(false)}
          onSaved={(message) => {
            setOpen(false);
            onSaved(message);
          }}
        />
      ) : null}
    </>
  );
}

function EditPortfolioDialog({
  portfolio,
  onClose,
  onSaved,
}: {
  portfolio: PortfolioSummary;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  // The mandate a legacy file carries is not always one of the standard five;
  // it stays selectable rather than being silently replaced on open.
  const mandateOptions = Array.from(
    new Set([portfolio.mandate_type, ...MANDATES].filter((value): value is string => Boolean(value))),
  );

  const [name, setName] = useState(portfolio.name);
  const [mandate, setMandate] = useState(portfolio.mandate_type ?? MANDATES[0]);
  const [custodianID, setCustodianID] = useState(portfolio.custodian_id ?? "");
  const [fundID, setFundID] = useState(portfolio.fund_id ?? "");
  const [legacyReference, setLegacyReference] = useState(portfolio.legacy_reference ?? "");
  const [inceptionDate, setInceptionDate] = useState(dateOnly(portfolio.inception_date));

  // Currency is frozen once an allocation has been saved against it, or the
  // opening cash receipt has already posted in it — a currency change at
  // that point would need every historical FX conversion redone, not one
  // entry. The placement amount is only ever frozen outright by a saved
  // allocation; editing it once the opening receipt has posted (the usual
  // case — it posts in the same transaction as the portfolio's own
  // creation) instead posts a correcting ledger entry for the difference,
  // so it stays editable. Raising an order on its own locks neither — an
  // order carries its own amount, not a share of the portfolio's declared
  // total. Both flags are the server's own authoritative answer (see
  // GetPortfolioSummary) rather than guessed from what else is on record.
  const currencyLocked = Boolean(portfolio.currency_locked);
  const placementLocked = Boolean(portfolio.placement_amount_locked);
  const [currency, setCurrency] = useState(portfolio.currency ?? "USD");
  const [placement, setPlacement] = useState(
    portfolio.placement_amount != null ? String(portfolio.placement_amount) : "",
  );
  // The date a changed placement amount strikes its opening balance (or its
  // correction) on — blank means today. Only sent when the placement is
  // actually being changed.
  const [openingBalanceDate, setOpeningBalanceDate] = useState("");
  // This mandate's own client-share split for a fixed deposit's profit,
  // standing over the asset class's approved default — blank leaves that
  // default in force. See scheduleFor on the Go side.
  const [clientSharePct, setClientSharePct] = useState(
    portfolio.management_fee_client_share_pct != null
      ? String(portfolio.management_fee_client_share_pct)
      : "",
  );

  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [funds, setFunds] = useState<FundView[]>([]);
  const [custodyAccounts, setCustodyAccounts] = useState<CustodyCashAccountOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
      .catch(() => undefined);
    listFunds({ status: "ACTIVE" })
      .then((rows) => setFunds(rows ?? []))
      .catch(() => undefined);
    listCustodyCashAccounts()
      .then((rows) => setCustodyAccounts(rows ?? []))
      .catch(() => undefined);
  }, []);

  // A custodian's name is matched against the same keywords the account
  // lookup itself keys on (see cashAccountFor on the Go side) — not the
  // label's own full text, since the register commonly carries only the
  // abbreviation ("BOA Custody Account") where the label spells the bank
  // out in full ("Bank of Africa").
  const LABEL_KEYWORDS: Record<string, string[]> = {
    Absa: ["absa"],
    "Bank of Africa": ["boa", "bank of africa"],
  };
  function findCustodianByLabel(label: string) {
    const keywords = LABEL_KEYWORDS[label] ?? [label.toLowerCase()];
    return custodians.find((custodian) => {
      const name = custodian.name.toLowerCase();
      return keywords.some((keyword) => name.includes(keyword));
    });
  }

  // Where the placement amount actually sits — the same account the
  // opening receipt and every order's own draw-down already resolve to
  // silently (see cashAccountFor on the Go side). Re-read on every
  // custodian or currency change so the dialog shows the destination that
  // would apply to whatever is about to be saved, not just what was true
  // when it was opened.
  const [cashAccount, setCashAccount] = useState<LedgerAccount | null>(null);
  const [cashAccountError, setCashAccountError] = useState<string | null>(null);

  useEffect(() => {
    if (!custodianID) {
      setCashAccount(null);
      setCashAccountError(null);
      return;
    }
    let cancelled = false;
    resolveCustodyCashAccount({ custodian_id: custodianID, currency })
      .then((account) => {
        if (!cancelled) {
          setCashAccount(account);
          setCashAccountError(null);
        }
      })
      .catch((cause) => {
        if (cancelled) return;
        setCashAccount(null);
        setCashAccountError(
          cause instanceof ApiError ? cause.message : "Could not resolve the cash account",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [custodianID, currency]);

  async function submit() {
    setError(null);
    if (!name.trim()) return setError("The portfolio needs a name");
    if (!placementLocked && (!placement || Number(placement) <= 0)) {
      return setError("Enter what is being placed");
    }

    const clear: string[] = [];
    const payload: PortfolioUpdatePayload = { name: name.trim(), mandate_type: mandate };

    if (custodianID) {
      payload.custodian_id = custodianID;
    } else if (portfolio.custodian_id) {
      clear.push("custodian_id");
    }

    if (fundID) {
      payload.fund_id = fundID;
    } else if (portfolio.fund_id) {
      clear.push("fund_id");
    }

    if (legacyReference.trim()) {
      payload.legacy_reference = legacyReference.trim();
    } else if (portfolio.legacy_reference) {
      clear.push("legacy_reference");
    }

    if (inceptionDate) {
      payload.inception_date = inceptionDate;
    } else if (portfolio.inception_date) {
      clear.push("inception_date");
    }

    if (!currencyLocked) {
      payload.currency = currency;
    }
    if (!placementLocked) {
      payload.placement_amount = Number(placement);
      if (Number(placement) !== (portfolio.placement_amount ?? 0) && openingBalanceDate) {
        payload.opening_balance_date = openingBalanceDate;
      }
    }

    if (clientSharePct.trim() !== "") {
      const pct = Number(clientSharePct);
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        return setError("The client's share must be between 0 and 100 per cent");
      }
      payload.management_fee_client_share_pct = pct;
    } else if (portfolio.management_fee_client_share_pct != null) {
      clear.push("management_fee_client_share_pct");
    }

    if (clear.length) payload.clear = clear;

    setSaving(true);
    try {
      const updated = await updatePortfolio(portfolio.id, payload);
      onSaved(`${updated.name} saved.`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The portfolio could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${portfolio.name}`}
      description="The portfolio's own details. The compliance and risk state fixed at activation is never changed from here."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Portfolio name" full>
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </Field>

        <Field label="Mandate type">
          <Select value={mandate} onChange={(event) => setMandate(event.target.value)}>
            {mandateOptions.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>

        <Field label="Custodian">
          <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
            <option value="">No custodian</option>
            {custodians.map((custodian) => (
              <option key={custodian.id} value={custodian.id}>
                {custodian.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Fund" hint="Where the portfolio participates in a pooled fund.">
          <Select value={fundID} onChange={(event) => setFundID(event.target.value)}>
            <option value="">Not in a fund</option>
            {funds.map((fund) => (
              <option key={fund.id} value={fund.id}>
                {fund.code} — {fund.name}
              </option>
            ))}
          </Select>
        </Field>

        {currencyLocked ? (
          <Field
            label="Currency"
            hint="Frozen: an allocation has been saved against this placement, or its opening cash receipt has already posted to the ledger in it."
          >
            <p className="m-0 font-semibold">{portfolio.currency ?? "USD"}</p>
          </Field>
        ) : (
          <Field label="Currency">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              <option>KES</option>
              <option>USD</option>
              <option>GBP</option>
              <option>EUR</option>
            </Select>
          </Field>
        )}

        {placementLocked ? (
          <Field label="Placement amount" hint="Frozen: an allocation has been saved against this placement.">
            <p className="m-0 font-semibold">
              {(portfolio.placement_amount ?? 0).toLocaleString("en-KE")}
            </p>
          </Field>
        ) : (
          <Field
            label="Placement amount"
            hint={
              currencyLocked
                ? "Correcting this posts the difference as its own ledger entry — the original opening receipt is never rewritten."
                : "No opening balance has posted for this account yet — saving this creates one."
            }
          >
            <AmountInput value={placement} onChange={(event) => setPlacement(event.target.value)} />
          </Field>
        )}

        {!placementLocked && Number(placement) !== (portfolio.placement_amount ?? 0) ? (
          <Field
            label="Opening balance as of"
            hint={
              currencyLocked
                ? "When the correction is struck — leave blank for today."
                : "When this opening balance is struck — leave blank for today."
            }
          >
            <Input
              type="date"
              value={openingBalanceDate}
              onChange={(event) => setOpeningBalanceDate(event.target.value)}
            />
          </Field>
        ) : null}

        <Field
          label="Held in"
          full
          hint={
            cashAccountError ??
            (currencyLocked
              ? `Only ${currency} accounts are offered — the currency this placement was struck in is frozen.`
              : "Picking an account here sets the custodian and currency it implies — the same pairing its opening receipt and any order's draw-down already post against.")
          }
        >
          <Select
            value={cashAccount?.code ?? ""}
            onChange={(event) => {
              const option = custodyAccounts.find((row) => row.code === event.target.value);
              if (!option) return;
              if (!currencyLocked) setCurrency(option.currency);
              const matched = findCustodianByLabel(option.custodian_label);
              if (matched) setCustodianID(matched.id);
            }}
          >
            <option value="">Choose an account</option>
            {custodyAccounts
              .filter((option) => !currencyLocked || option.currency === currency)
              .map((option) => (
                <option key={option.code} value={option.code}>
                  {option.code} · {option.name}
                </option>
              ))}
          </Select>
          {cashAccount ? (
            <p className="muted mt-1 mb-0">
              {formatMoney(Number(placement) || portfolio.placement_amount || 0, currency)} held here
            </p>
          ) : null}
        </Field>

        <Field
          label="Client's profit share %"
          hint="For a fixed-deposit placement's profit, only. Blank uses the asset class's own approved default; a placement can still override this on its own terms."
        >
          <Input
            inputMode="decimal"
            placeholder="e.g. 80"
            value={clientSharePct}
            onChange={(event) => setClientSharePct(event.target.value)}
          />
        </Field>

        <Field label="Legacy reference" hint="The hard-copy file this portfolio was captured from.">
          <Input
            value={legacyReference}
            onChange={(event) => setLegacyReference(event.target.value)}
            placeholder="e.g. FILE/2019/034"
          />
        </Field>

        <Field label="Inception date">
          <Input
            type="date"
            value={inceptionDate}
            onChange={(event) => setInceptionDate(event.target.value)}
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
