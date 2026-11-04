"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  loadBankStatement,
  resolveBreak,
  runCashReconciliation,
  signOffReconciliation,
} from "@/lib/api/compliance-ops";
import { listCashAccounts } from "@/lib/api/ledger";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  PortfolioCashAccount,
  Portfolio,
  Reconciliation,
  ReconciliationBreak,
} from "@/lib/types";

/**
 * The reconciliation, in the order it is done: load what the bank says, run
 * the comparison, work the breaks, sign it off.
 *
 * The sign-off button is absent for whoever prepared it, with the reason
 * stated — the server refuses it anyway, and a disabled button with no
 * explanation reads as a permissions problem rather than as the control it is.
 */
export function ReconciliationWorkspace({
  reconciliations,
  openBreaks,
  portfolios,
}: {
  reconciliations: Reconciliation[];
  openBreaks: ReconciliationBreak[];
  portfolios: Portfolio[];
}) {
  const { can, user } = useAuth();
  const canPrepare = can(PERMISSIONS.reconPrepare);
  const canSignOff = can(PERMISSIONS.reconSignOff);

  const outstanding = openBreaks.reduce(
    (total, row) => total + Math.abs(Number(row.difference)),
    0,
  );
  const oldest = openBreaks.reduce(
    (worst, row) => Math.max(worst, row.age_business_days),
    0,
  );

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Open breaks"
          value={openBreaks.length}
          tone={openBreaks.length === 0 ? "positive" : "negative"}
          hint="Money the bank and the book disagree about"
        />
        <KpiCard
          label="In dispute"
          value={formatNumber(outstanding)}
          hint="The absolute difference across open breaks"
        />
        <KpiCard
          label="Oldest break"
          value={oldest > 0 ? `${oldest} days` : "—"}
          tone={oldest > 5 ? "negative" : "neutral"}
          hint="Business days since it was raised"
        />
        <KpiCard
          label="Signed off"
          value={reconciliations.filter((row) => row.status === "SIGNED_OFF").length}
          hint={`of ${reconciliations.length} on file`}
        />
      </Grid>

      {canPrepare ? <PrepareReconciliation portfolios={portfolios} /> : null}

      <Card title="The break worklist" className="mt-3.5">
        <p className="muted mt-0">
          Oldest first, which is the order they should be worked in. Closing one needs a written
          resolution — &ldquo;fixed&rdquo; tells whoever reads the file next year nothing at all.
        </p>
        <BreakList breaks={openBreaks} canWork={canPrepare} />
      </Card>

      <Card title="Reconciliations on file" className="mt-3.5">
        <ReconciliationList
          reconciliations={reconciliations}
          canSignOff={canSignOff}
          actorID={user?.id ?? 0}
        />
      </Card>
    </>
  );
}

/* ---- Preparing --------------------------------------------------------- */

function PrepareReconciliation({ portfolios }: { portfolios: Portfolio[] }) {
  const router = useRouter();
  const [portfolioID, setPortfolioID] = useState("");
  const [accountID, setAccountID] = useState("");
  const [asOf, setAsOf] = useState(() => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().slice(0, 10);
  });
  const [opening, setOpening] = useState("0.00");
  const [closing, setClosing] = useState("");
  const [statement, setStatement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // The trust accounts for the chosen portfolio, keyed so a reply for a
  // portfolio the reader has moved on from is ignored.
  const [accounts, setAccounts] = useState<{
    key: string;
    rows: PortfolioCashAccount[];
  } | null>(null);
  const current = accounts && accounts.key === portfolioID ? accounts.rows : [];

  useEffect(() => {
    if (!portfolioID) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listCashAccounts(portfolioID);
        if (cancelled) return;
        setAccounts({ key: portfolioID, rows });
      } catch {
        if (!cancelled) setAccounts({ key: portfolioID, rows: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [portfolioID]);

  async function run(label: string, action: () => Promise<string>) {
    setError(null);
    setNote(null);
    setPending(label);
    try {
      setNote(await action());
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <Card title="Reconcile an account" className="mt-3.5">
      <p className="muted mt-0">
        Paste the statement as the bank gave it: one line per movement, signed — positive in,
        negative out. A statement whose lines do not carry it from its opening balance to its
        closing one is refused, because reconciling against a mistyped statement produces breaks
        that are artefacts of the typing.
      </p>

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
        <Field label="Trust account">
          <Select value={accountID} onChange={(event) => setAccountID(event.target.value)}>
            <option value="">Pick an account…</option>
            {current.map((account) => (
              <option key={account.id} value={account.id}>
                {account.bank_name} ···{account.last4} ({account.currency})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Statement date">
          <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
        </Field>
        <Field label="Opening balance">
          <Input
            inputMode="decimal"
            value={opening}
            onChange={(event) => setOpening(event.target.value)}
          />
        </Field>
        <Field label="Closing balance">
          <Input
            inputMode="decimal"
            value={closing}
            onChange={(event) => setClosing(event.target.value)}
            placeholder="250000.00"
          />
        </Field>
      </FormGrid>

      <Field
        label="The statement"
        hint="One line per movement: date, description, amount. Tab or comma separated, signed as the bank states it."
      >
        <Textarea
          rows={6}
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          placeholder={"2026-09-30, INWARD RTGS SIBK, 250000.00\n2026-09-30, CHARGES, -250.00"}
        />
      </Field>

      <FormError message={error} />
      <FormSuccess message={note} />

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={pending !== null || accountID === "" || statement.trim() === ""}
          onClick={() =>
            void run("load the statement", async () => {
              const lines = parseStatement(statement, asOf);
              if (lines.length === 0) {
                throw new ApiError("No readable lines in that statement", 400);
              }
              await loadBankStatement({
                cash_account_id: accountID,
                statement_date: asOf,
                opening_balance: opening.trim() || "0.00",
                closing_balance: closing.trim() || "0.00",
                lines,
              });
              return `${lines.length} ${lines.length === 1 ? "line" : "lines"} loaded.`;
            })
          }
        >
          {pending === "load the statement" ? "Loading…" : "Load the statement"}
        </button>
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={pending !== null || accountID === ""}
          onClick={() =>
            void run("reconcile", async () => {
              const recon = await runCashReconciliation(accountID, asOf);
              return `${recon.matched_count} matched, ${recon.break_count} open ${
                recon.break_count === 1 ? "break" : "breaks"
              }.`;
            })
          }
        >
          {pending === "reconcile" ? "Reconciling…" : "Reconcile"}
        </button>
      </div>
    </Card>
  );
}

/**
 * parseStatement turns pasted text into lines.
 *
 * Deliberately forgiving about the delimiter and strict about the amount: a
 * row whose amount is not a number is dropped rather than loaded as zero,
 * because a zero line would reconcile silently and hide a real movement.
 */
function parseStatement(
  text: string,
  fallbackDate: string,
): { line_no: number; value_date: string; description: string; amount: string }[] {
  const rows: { line_no: number; value_date: string; description: string; amount: string }[] = [];
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (trimmed === "") continue;
    const parts = trimmed.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((part) => part.trim());
    if (parts.length < 2) continue;

    // The amount is the last field that parses as a number.
    let amount = "";
    let amountAt = -1;
    for (let index = parts.length - 1; index >= 0; index--) {
      const cleaned = parts[index].replace(/,/g, "").replace(/\s/g, "");
      if (cleaned !== "" && !Number.isNaN(Number(cleaned))) {
        amount = cleaned;
        amountAt = index;
        break;
      }
    }
    if (amount === "") continue;

    const dateCandidate = parts[0].match(/^\d{4}-\d{2}-\d{2}$/) ? parts[0] : fallbackDate;
    const description = parts
      .filter((_, index) => index !== amountAt && parts[index] !== dateCandidate)
      .join(" ")
      .trim();

    rows.push({
      line_no: rows.length + 1,
      value_date: dateCandidate,
      description: description || "Statement line",
      amount,
    });
  }
  return rows;
}

/* ---- Breaks ------------------------------------------------------------ */

function BreakList({
  breaks,
  canWork,
}: {
  breaks: ReconciliationBreak[];
  canWork: boolean;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <DataTable
      columns={breakColumns}
      rows={breaks}
      rowKey={(row) => row.id}
      empty="Nothing open. The book and the bank agree."
      expandedKey={expanded}
      onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
      renderExpanded={(row) => (
        <BreakActions item={row} canWork={canWork} onDone={() => router.refresh()} />
      )}
    />
  );
}

function BreakActions({
  item,
  canWork,
  onDone,
}: {
  item: ReconciliationBreak;
  canWork: boolean;
  onDone: () => void;
}) {
  const [status, setStatus] = useState("RESOLVED");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div>
      <p className="mt-0">{item.description}</p>
      <p className="muted">
        Owner {item.owner_name ?? item.owner_user_id} · raised{" "}
        {formatDateTime(item.created_at)} · {item.age_business_days} business days old
      </p>

      {canWork ? (
        <>
          <FormGrid>
            <Field label="Close it as">
              <Select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="RESOLVED">Resolved — the difference was explained</option>
                <option value="WRITTEN_OFF">Written off — accepted as a loss</option>
              </Select>
            </Field>
          </FormGrid>
          <Field
            label="What was found"
            hint="At least ten characters: this is the explanation an inspector reads."
          >
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <FormError message={error} />
          <button
            type="button"
            className="btn-primary text-xs mt-2"
            disabled={pending || note.trim().length < 10}
            onClick={() => {
              setError(null);
              setPending(true);
              void (async () => {
                try {
                  await resolveBreak(item.id, status, note.trim());
                  onDone();
                } catch (cause) {
                  setError(
                    cause instanceof ApiError ? cause.message : "Could not close the break",
                  );
                } finally {
                  setPending(false);
                }
              })();
            }}
          >
            {pending ? "Closing…" : "Close the break"}
          </button>
        </>
      ) : null}
    </div>
  );
}

/* ---- Reconciliations --------------------------------------------------- */

function ReconciliationList({
  reconciliations,
  canSignOff,
  actorID,
}: {
  reconciliations: Reconciliation[];
  canSignOff: boolean;
  actorID: number;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  return (
    <>
      <FormError message={error} />
      <DataTable
        columns={reconColumns}
        rows={reconciliations}
        rowKey={(row) => row.id}
        empty="Nothing reconciled yet."
        expandedKey={expanded}
        onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
        renderExpanded={(row) => {
          const preparedByMe = row.prepared_by_user_id === actorID;
          const maySign =
            canSignOff && !preparedByMe && row.status !== "SIGNED_OFF" && row.break_count === 0;
          return (
            <div>
              <p className="mt-0">
                The book says {formatNumber(Number(row.internal_total))}; the bank says{" "}
                {formatNumber(Number(row.external_total))}. Prepared by {row.prepared_by_name}.
                {row.signed_off_at
                  ? ` Signed off by ${row.signed_off_by_name} on ${formatDateTime(row.signed_off_at)}.`
                  : ""}
              </p>
              {row.status !== "SIGNED_OFF" && row.break_count > 0 ? (
                <p className="muted">
                  {row.break_count} {row.break_count === 1 ? "break is" : "breaks are"} still
                  open. A reconciliation signed with money unaccounted for says the opposite of
                  what signing it is meant to say.
                </p>
              ) : null}
              {preparedByMe && canSignOff && row.status !== "SIGNED_OFF" ? (
                <p className="muted">
                  You prepared this one, so somebody else has to sign it off — Conduct of Business
                  regs 28 to 30 put the reconciliation and the authority to move client money on
                  different desks.
                </p>
              ) : null}
              {maySign ? (
                <button
                  type="button"
                  className="btn-primary text-xs mt-2"
                  disabled={pending !== null}
                  onClick={() => {
                    setError(null);
                    setPending(row.id);
                    void (async () => {
                      try {
                        await signOffReconciliation(row.id);
                        router.refresh();
                      } catch (cause) {
                        setError(
                          cause instanceof ApiError
                            ? cause.message
                            : "Could not sign the reconciliation off",
                        );
                      } finally {
                        setPending(null);
                      }
                    })();
                  }}
                >
                  {pending === row.id ? "Signing off…" : "Sign it off"}
                </button>
              ) : null}
            </div>
          );
        }}
      />
    </>
  );
}

/* ---- Tables ------------------------------------------------------------ */

const breakColumns: Column<ReconciliationBreak>[] = [
  {
    header: "What is wrong",
    cell: (row) => (
      <>
        {row.break_type.replace(/_/g, " ").toLowerCase()}
        <span className="muted block">{row.description}</span>
      </>
    ),
  },
  {
    header: "Difference",
    align: "right",
    cell: (row) => <strong>{formatNumber(Number(row.difference))}</strong>,
  },
  { header: "Owner", cell: (row) => row.owner_name ?? String(row.owner_user_id) },
  {
    header: "Age",
    align: "right",
    cell: (row) =>
      row.age_business_days > 5 ? (
        <span className="text-negative">{row.age_business_days} days</span>
      ) : (
        `${row.age_business_days} days`
      ),
  },
  {
    header: "",
    cell: (row) =>
      row.status === "OPEN" ? (
        <Pill tone="red">Open</Pill>
      ) : (
        <Pill tone="amber">Investigating</Pill>
      ),
  },
];

const reconColumns: Column<Reconciliation>[] = [
  { header: "As at", cell: (row) => formatPeriodDate(row.as_of) },
  { header: "Type", cell: (row) => row.recon_type.replace(/_/g, " ").toLowerCase() },
  { header: "Matched", align: "right", cell: (row) => row.matched_count },
  {
    header: "Breaks",
    align: "right",
    cell: (row) =>
      row.break_count === 0 ? (
        <span className="muted">none</span>
      ) : (
        <span className="text-negative">{row.break_count}</span>
      ),
  },
  {
    header: "Difference",
    align: "right",
    cell: (row) => {
      const difference = Number(row.internal_total) - Number(row.external_total);
      if (difference === 0) return <span className="muted">—</span>;
      return <span className="text-negative">{formatNumber(difference)}</span>;
    },
  },
  {
    header: "",
    cell: (row) =>
      row.status === "SIGNED_OFF" ? (
        <Pill tone="green">Signed off</Pill>
      ) : row.status === "COMPLETE" ? (
        <Pill tone="blue">Awaiting sign-off</Pill>
      ) : (
        <Pill tone="amber">Open</Pill>
      ),
  },
];
