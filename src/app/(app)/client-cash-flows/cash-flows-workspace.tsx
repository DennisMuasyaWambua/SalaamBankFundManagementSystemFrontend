"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  createCashAccount,
  listCashAccounts,
  recordCashFlow,
  revealCashAccountNumber,
  updateCashAccount,
} from "@/lib/api/ledger";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatNumber, formatPeriodDate } from "@/lib/format";
import type { ClientCashFlow, Portfolio, PortfolioCashAccount } from "@/lib/types";

const SOURCES = [
  ["BUSINESS_INCOME", "Business income"],
  ["SALARY", "Salary"],
  ["INVESTMENT_INCOME", "Investment income"],
  ["PENSION_CONTRIBUTION", "Pension contribution"],
  ["SHAREHOLDERS_FUNDS", "Shareholders' funds"],
  ["ASSET_DISPOSAL", "Asset disposal"],
  ["INHERITANCE_GIFT", "Inheritance or gift"],
  ["LOAN_BORROWING", "Loan or borrowing"],
  ["OTHER", "Other"],
] as const;

/**
 * The register, with the trust accounts the movements go through and the form
 * that records one.
 *
 * Kept on one screen on purpose: a movement cannot be recorded until the
 * portfolio has a trust account, so putting the two anywhere apart would mean
 * discovering the dependency as an error message.
 */
export function CashFlowsWorkspace({
  flows,
  portfolios,
}: {
  flows: ClientCashFlow[];
  portfolios: Portfolio[];
}) {
  const [portfolioID, setPortfolioID] = useState(portfolios[0]?.id ?? "");
  const visible = portfolioID
    ? flows.filter((flow) => flow.portfolio_id === portfolioID)
    : flows;

  return (
    <>
      <Card title="Portfolio" className="mt-3.5">
        <FormGrid>
          <Field label="Showing" hint="Movements and trust accounts for one portfolio at a time.">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">All portfolios</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
        </FormGrid>
      </Card>

      {portfolioID ? (
        <TrustAccounts
          portfolioID={portfolioID}
          portfolio={portfolios.find((p) => p.id === portfolioID)}
        />
      ) : null}

      {portfolioID ? <RecordCashFlow portfolioID={portfolioID} /> : null}

      <Card title="Movements" className="mt-3.5">
        <CashFlowsTable flows={visible} />
      </Card>
    </>
  );
}

/* ---- The register ------------------------------------------------------ */

function TrustAccounts({
  portfolioID,
  portfolio,
}: {
  portfolioID: string;
  portfolio?: Portfolio;
}) {
  const { can } = useAuth();
  // Keyed by the portfolio it was read for, and derived rather than reset:
  // what is on screen is the result if it belongs to the portfolio currently
  // selected, and the loading state falls out of it being absent. Nothing is
  // set synchronously in the effect — same shape as global-search.tsx.
  const [loaded, setLoaded] = useState<{
    portfolioID: string;
    accounts: PortfolioCashAccount[];
    error: string | null;
  } | null>(null);
  const [reloads, setReloads] = useState(0);
  const [adding, setAdding] = useState(false);
  // Keyed by account id, so entries for a portfolio the reader has moved away
  // from can never match a row on screen and need no clearing.
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [revealError, setRevealError] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.cashAccountsWrite);
  const canReveal = can(PERMISSIONS.cashAccountsReveal);

  const current = loaded && loaded.portfolioID === portfolioID ? loaded : null;
  const accounts = current?.accounts ?? null;
  const error = current?.error ?? revealError;
  const reload = () => setReloads((count) => count + 1);

  useEffect(() => {
    if (!portfolioID) return;

    let cancelled = false;
    void (async () => {
      try {
        const fetched = await listCashAccounts(portfolioID);
        if (!cancelled) setLoaded({ portfolioID, accounts: fetched, error: null });
      } catch (cause) {
        if (cancelled) return;
        setLoaded({
          portfolioID,
          accounts: [],
          error: cause instanceof ApiError ? cause.message : "Could not read the register",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [portfolioID, reloads]);

  const columns: Column<PortfolioCashAccount>[] = [
    {
      header: "Bank",
      cell: (row) => (
        <>
          {row.bank_name}
          <span className="muted block">{row.account_name}</span>
        </>
      ),
    },
    {
      header: "Account",
      cell: (row) => (
        <>
          {revealed[row.id] ? (
            <span className="font-mono">{revealed[row.id]}</span>
          ) : (
            <span className="font-mono">••••{row.last4}</span>
          )}
          {canReveal && !revealed[row.id] ? (
            <button
              type="button"
              className="btn-secondary text-[10px] ml-2 px-1.5 py-0.5"
              title="Reading the number in full is recorded in the audit trail against you."
              onClick={async () => {
                try {
                  const { account_number } = await revealCashAccountNumber(row.id);
                  setRevealed((shown) => ({ ...shown, [row.id]: account_number }));
                  setRevealError(null);
                } catch (cause) {
                  setRevealError(
                    cause instanceof ApiError ? cause.message : "Could not read the number",
                  );
                }
              }}
            >
              Reveal
            </button>
          ) : null}
        </>
      ),
    },
    { header: "Ccy", cell: (row) => row.currency },
    { header: "Kind", cell: (row) => titleCase(row.account_kind) },
    {
      header: "Standing",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          {row.is_primary ? <Pill tone="blue">Primary</Pill> : null}
          {row.is_segregated_trust ? <Pill tone="green">Segregated</Pill> : null}
          <Pill tone={row.open ? "green" : "grey"}>{row.open ? "Open" : "Closed"}</Pill>
        </span>
      ),
    },
    {
      header: "Open from",
      cell: (row) => (
        <>
          {formatPeriodDate(row.opened_on)}
          {row.closed_on ? (
            <span className="muted block">to {formatPeriodDate(row.closed_on)}</span>
          ) : null}
        </>
      ),
    },
    { header: "Movements", align: "right", cell: (row) => row.cash_flows },
    {
      header: "",
      cell: (row) =>
        canWrite && row.open ? (
          <button
            type="button"
            className="btn-secondary text-xs"
            title="A closed account cannot take new movements, and stops being the primary one."
            onClick={async () => {
              try {
                await updateCashAccount(row.id, {
                  closed_on: new Date().toISOString().slice(0, 10),
                });
                reload();
              } catch (cause) {
                setRevealError(
                  cause instanceof ApiError ? cause.message : "Could not close the account",
                );
              }
            }}
          >
            Close
          </button>
        ) : null,
    },
  ];

  const hasTrust = (accounts ?? []).some(
    (account) => account.account_kind === "TRUST" && account.open,
  );

  return (
    <Card
      title="Trust accounts"
      className="mt-3.5"
      action={
        canWrite ? (
          <button type="button" className="btn-secondary" onClick={() => setAdding(!adding)}>
            {adding ? "Cancel" : "＋ Add account"}
          </button>
        ) : null
      }
    >
      <p className="muted mt-0">
        Conduct of Business regs 28 to 30: client money is held in segregated trust accounts. A
        movement names the account it went through, so this register has to have one before money
        can be recorded. The full account number is never listed — reading one is a separate
        permission and is recorded against whoever read it.
      </p>

      <FormError message={error} />

      {accounts === null ? (
        <p className="muted">Reading the register…</p>
      ) : (
        <>
          {!hasTrust ? (
            <p className="mb-3">
              <Pill tone="red">No open trust account</Pill>{" "}
              <span className="muted">
                Money cannot be recorded against this portfolio until one is added.
              </span>
            </p>
          ) : null}
          <DataTable
            columns={columns}
            rows={accounts}
            rowKey={(row) => row.id}
            empty="Nothing on the register yet."
          />
        </>
      )}

      {adding ? (
        <AddAccountForm
          portfolioID={portfolioID}
          defaultCurrency={portfolio?.currency ?? "KES"}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      ) : null}
    </Card>
  );
}

function AddAccountForm({
  portfolioID,
  defaultCurrency,
  onDone,
}: {
  portfolioID: string;
  defaultCurrency: string;
  onDone: () => void;
}) {
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [kind, setKind] = useState("TRUST");
  const [openedOn, setOpenedOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setError(null);
    setPending(true);
    try {
      await createCashAccount(portfolioID, {
        bank_name: bankName.trim(),
        account_name: accountName.trim(),
        account_number: accountNumber.trim(),
        currency: currency.trim().toUpperCase(),
        account_kind: kind,
        opened_on: openedOn,
      });
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not add the account");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-3 pt-3 border-t border-border">
      <FormGrid>
        <Field label="Bank">
          <Input value={bankName} onChange={(event) => setBankName(event.target.value)} />
        </Field>
        <Field label="Account name">
          <Input value={accountName} onChange={(event) => setAccountName(event.target.value)} />
        </Field>
        <Field
          label="Account number"
          hint="Stored once and never listed again: screens show the last four digits."
        >
          <Input
            value={accountNumber}
            onChange={(event) => setAccountNumber(event.target.value)}
          />
        </Field>
        <Field label="Currency">
          <Input
            value={currency}
            maxLength={3}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
          />
        </Field>
        <Field label="Kind" hint="A trust account is segregated by definition.">
          <Select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="TRUST">Trust — client money</option>
            <option value="CUSTODY">Custody</option>
            <option value="SETTLEMENT">Settlement</option>
          </Select>
        </Field>
        <Field label="Open from">
          <Input
            type="date"
            value={openedOn}
            onChange={(event) => setOpenedOn(event.target.value)}
          />
        </Field>
      </FormGrid>
      <FormError message={error} />
      <button
        type="button"
        className="btn-primary text-xs mt-2"
        disabled={pending || !bankName.trim() || !accountName.trim() || accountNumber.trim().length < 4}
        onClick={submit}
      >
        {pending ? "Adding…" : "Add to the register"}
      </button>
    </div>
  );
}

/* ---- Recording a movement ---------------------------------------------- */

function RecordCashFlow({ portfolioID }: { portfolioID: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const [direction, setDirection] = useState("DEPOSIT");
  const [amount, setAmount] = useState("");
  const [valueDate, setValueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<string>("BUSINESS_INCOME");
  const [description, setDescription] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!can(PERMISSIONS.ledgerWrite)) {
    return null;
  }

  async function submit() {
    setError(null);
    setPending(true);
    try {
      await recordCashFlow({
        portfolio_id: portfolioID,
        direction,
        amount: amount.trim(),
        value_date: valueDate,
        source_of_funds_category: category,
        source_of_funds_description: description.trim(),
        bank_reference: bankReference.trim() || undefined,
      });
      setAmount("");
      setDescription("");
      setBankReference("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not record the movement");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Record a movement" className="mt-3.5">
      <p className="muted mt-0">
        The source of funds is required on every movement, not just at onboarding — reg 26. It goes
        through the portfolio&rsquo;s primary trust account for the currency, and the ledger entry
        it raises still needs a second person to post.
      </p>

      <FormGrid>
        <Field label="Direction">
          <Select value={direction} onChange={(event) => setDirection(event.target.value)}>
            <option value="DEPOSIT">Deposit — money in</option>
            <option value="WITHDRAWAL">Withdrawal — money out</option>
          </Select>
        </Field>
        <Field label="Amount">
          <Input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="5000000.00"
          />
        </Field>
        <Field label="Value date">
          <Input
            type="date"
            value={valueDate}
            onChange={(event) => setValueDate(event.target.value)}
          />
        </Field>
        <Field label="Bank reference">
          <Input
            value={bankReference}
            onChange={(event) => setBankReference(event.target.value)}
          />
        </Field>
        <Field
          label={direction === "DEPOSIT" ? "Source of funds" : "Reason"}
          hint="OTHER needs supporting evidence on file."
        >
          <Select value={category} onChange={(event) => setCategory(event.target.value)}>
            {SOURCES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </FormGrid>

      <Field
        label="Describe it"
        hint="At least 10 characters: a category on its own records nothing."
      >
        <Textarea
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Proceeds of the quarterly trading surplus, Q3 management accounts attached"
        />
      </Field>

      <FormError message={error} />
      <button
        type="button"
        className="btn-primary text-xs mt-2"
        disabled={pending || !amount.trim() || description.trim().length < 10}
        onClick={submit}
      >
        {pending ? "Recording…" : "Record movement"}
      </button>
    </Card>
  );
}

/* ---- The register of movements ----------------------------------------- */

const flowColumns: Column<ClientCashFlow>[] = [
  { header: "Reference", cell: (row) => row.reference },
  { header: "Value date", cell: (row) => formatPeriodDate(row.value_date) },
  {
    header: "Direction",
    cell: (row) => (
      <Pill tone={row.direction === "DEPOSIT" ? "green" : "amber"}>{titleCase(row.direction)}</Pill>
    ),
  },
  {
    header: "Amount",
    align: "right",
    cell: (row) => `${row.currency} ${formatNumber(Number(row.amount))}`,
  },
  {
    header: "Source of funds",
    cell: (row) => (
      <>
        {titleCase(row.source_of_funds_category)}
        <span className="muted block">{row.source_of_funds_description}</span>
      </>
    ),
  },
  {
    header: "Through",
    cell: (row) =>
      row.cash_account_label ? (
        row.cash_account_label
      ) : (
        <Pill tone="amber">No account named</Pill>
      ),
  },
  {
    header: "AML",
    cell: (row) => (
      <Pill tone={row.aml_outcome === "CLEARED" ? "green" : "red"}>
        {titleCase(row.aml_outcome)}
      </Pill>
    ),
  },
  {
    header: "Ledger",
    cell: (row) =>
      row.posted ? (
        <>
          <Pill tone="green">Posted</Pill>
          <span className="muted block">{row.ledger_reference}</span>
        </>
      ) : (
        <StatusPill status={row.draft_state ?? "DRAFT"} />
      ),
  },
];

function CashFlowsTable({ flows }: { flows: ClientCashFlow[] }) {
  return (
    <DataTable
      columns={flowColumns}
      rows={flows}
      rowKey={(row) => row.id}
      empty="No movements recorded yet."
    />
  );
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}
