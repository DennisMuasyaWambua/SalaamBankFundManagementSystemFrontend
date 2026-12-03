"use client";

import { useCallback, useEffect, useState } from "react";
import { AmountInput } from "@/components/ui/amount-input";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect } from "@/components/ui/toolbar";
import {
  createOpeningBalanceBatch,
  deleteOpeningBalanceBatch,
  listOpeningBalanceBatches,
  parseOpeningBalanceWorkbook,
  postOpeningBalanceBatch,
  updateOpeningBalanceBatch,
} from "@/lib/api/accounting";
import { BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatNumber } from "@/lib/format";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import type {
  ClientSummary,
  LedgerAccount,
  OpeningBalanceBatch,
  OpeningBalanceLine,
  OpeningBalanceLineInput,
  OpeningBalanceLineKind,
  OpeningBalanceLineSide,
  OpeningBalanceWorkbookRow,
} from "@/lib/types";
import { Panel } from "./panel-shell";
import type { PortfolioOption } from "./portfolio-option";
import { usePanelData } from "./use-panel-data";

/**
 * A client's historical position as of a date, captured before this system
 * existed — several figures across several accounts (a run of fixed
 * deposits, two currencies of custody cash, a trust-funds balance) rather
 * than the single-lump opening balance a portfolio's own placement amount
 * already covers. Nothing here reaches the ledger until it is posted, and a
 * batch — draft or posted — is corrected by editing it in place.
 */

export function OpeningBalanceBatchesPanel({
  portfolios,
  accounts,
  onChanged,
}: {
  portfolios: PortfolioOption[];
  /** Offered for a GENERIC line — any other postable account. */
  accounts: LedgerAccount[];
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const canImport = can(PERMISSIONS.portfoliosLegacyImport);
  const canPost = can(PERMISSIONS.accountingPost);

  // Every client, not just ones with a portfolio already set up — a client
  // can hold an opening balance (and need this picker) before any portfolio
  // exists for them, so dedupeClients(portfolios) would silently drop them.
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [clientId, setClientId] = useState("");
  useEffect(() => {
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => {
        setClients(rows ?? []);
        setClientId((current) => current || rows?.[0]?.client_id || "");
      })
      .catch(() => undefined);
  }, []);
  const [portfolio, setPortfolio] = useState("All Portfolios");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<OpeningBalanceBatch | null>(null);
  const [editing, setEditing] = useState<OpeningBalanceBatch | null>(null);
  const [deleting, setDeleting] = useState<OpeningBalanceBatch | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const drilldown = useDrilldown();

  // A batch posts every line on the same day, each to its own resolved
  // account — so its own Debit/Credit totals open as every posting across
  // those accounts on that one day. A batch still DRAFT has posted nothing
  // yet, so there is nothing to open.
  const openBatch = (row: OpeningBalanceBatch, side: "DEBIT" | "CREDIT", total: number) => {
    if (row.status !== "POSTED") return;
    const codes = Array.from(new Set(row.lines.map((line) => line.resolved_account_code)));
    if (codes.length === 0) return;
    drilldown.open({
      title: `${side === "DEBIT" ? "Debit" : "Credit"} — opening balance as of ${formatDate(row.as_of_date)}`,
      caption: `Every posting this batch made on the ${side.toLowerCase()} side, coming to ${formatNumber(total)}.`,
      params: { accounts: codes, side, from: row.as_of_date, to: row.as_of_date },
    });
  };

  const scopedPortfolios = portfolios.filter((option) => option.clientId === clientId);
  const portfolioId = scopedPortfolios.find((option) => option.name === portfolio)?.id;

  // The React Compiler cannot auto-memoize this callback; usePanelData still
  // needs it memoised by hand (see its own doc comment), so this opts the
  // callback out of compilation rather than out of memoization.
  /* eslint-disable react-hooks/preserve-manual-memoization */
  const load = useCallback(async (): Promise<OpeningBalanceBatch[]> => {
    if (!clientId) return [];
    return listOpeningBalanceBatches({ client_id: clientId, portfolio_id: portfolioId });
  }, [clientId, portfolioId]);
  /* eslint-enable react-hooks/preserve-manual-memoization */
  const state = usePanelData<OpeningBalanceBatch[]>(load);

  async function run(action: () => Promise<unknown>, id: string) {
    setActionError(null);
    setBusyId(id);
    try {
      await action();
      state.reload();
      onChanged();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : "The action did not complete");
    } finally {
      setBusyId(null);
    }
  }

  const columns: Column<OpeningBalanceBatch>[] = [
    { header: "As of", cell: (row) => formatDate(row.as_of_date) },
    { header: "Narration", cell: (row) => row.narration || "—" },
    { header: "Lines", cell: (row) => row.lines.length, align: "right" },
    {
      header: "Debit",
      cell: (row) => (
        <Figure
          value={row.total_debit}
          onOpen={row.status === "POSTED" ? () => openBatch(row, "DEBIT", row.total_debit) : undefined}
        />
      ),
      align: "right",
    },
    {
      header: "Credit",
      cell: (row) => (
        <Figure
          value={row.total_credit}
          onOpen={row.status === "POSTED" ? () => openBatch(row, "CREDIT", row.total_credit) : undefined}
        />
      ),
      align: "right",
    },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Action",
      cell: (row) => {
        const busy = busyId === row.id;
        return (
          <div className="flex gap-1 justify-end">
            <button
              type="button"
              className="btn-secondary text-[10px] px-2 py-1"
              onClick={() => setViewing(row)}
            >
              View
            </button>
            {row.status === "DRAFT" ? (
              <>
                <button
                  type="button"
                  className="btn-secondary text-[10px] px-2 py-1"
                  disabled={!canImport || busy}
                  onClick={() => setEditing(row)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn-secondary text-[10px] px-2 py-1"
                  disabled={!canPost || busy}
                  title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                  onClick={() => run(() => postOpeningBalanceBatch(row.id), row.id)}
                >
                  {busy ? "Posting…" : "Post"}
                </button>
                <button
                  type="button"
                  className="btn-secondary text-[10px] px-2 py-1"
                  disabled={!canImport || busy}
                  onClick={() => setDeleting(row)}
                >
                  Delete
                </button>
              </>
            ) : row.status === "POSTED" ? (
              <button
                type="button"
                className="btn-secondary text-[10px] px-2 py-1"
                disabled={!canPost || busy}
                title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                onClick={() => setEditing(row)}
              >
                Edit
              </button>
            ) : (
              <span className="muted">—</span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <Panel
        title="Opening Balance Batches"
        description="A client's historical position as of a date — several figures across several accounts, captured as one batch that must balance before any of it reaches the ledger."
        state={state}
        actions={
          <NewOpeningBalanceBatchButton canImport={canImport} onOpen={() => setCreating(true)} />
        }
        toolbar={
          <>
            <div className="flex gap-2 flex-wrap items-end mb-3">
              <label className="flex flex-col gap-1 text-[11px]">
                <span className="label">Client</span>
                <select
                  className="select w-auto"
                  value={clientId}
                  onChange={(event) => {
                    setClientId(event.target.value);
                    setPortfolio("All Portfolios");
                  }}
                >
                  {clients.length === 0 ? <option value="">No clients yet</option> : null}
                  {clients.map((client) => (
                    <option key={client.client_id} value={client.client_id}>
                      {client.client_name}
                    </option>
                  ))}
                </select>
              </label>
              <FilterSelect
                label="Portfolio"
                options={["All Portfolios", ...scopedPortfolios.map((option) => option.name)]}
                value={portfolio}
                onChange={setPortfolio}
              />
            </div>
            {actionError ? (
              <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
                {actionError}
              </p>
            ) : null}
          </>
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            empty={
              clientId
                ? "No opening balance batches captured for this client yet."
                : "Create a client and a portfolio first."
            }
          />
        )}
      </Panel>

      <OpeningBalanceBatchModal
        key={creating ? `open-${clientId}` : "closed"}
        open={creating}
        portfolios={portfolios}
        accounts={accounts}
        defaultClientId={clientId}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          state.reload();
          onChanged();
        }}
      />

      <OpeningBalanceBatchModal
        key={editing ? `edit-${editing.id}` : "closed"}
        open={editing !== null}
        editing={editing}
        portfolios={portfolios}
        accounts={accounts}
        defaultClientId={clientId}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          state.reload();
          onChanged();
        }}
      />

      <BatchDetailModal batch={viewing} onClose={() => setViewing(null)} />

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete the batch as of ${formatDate(deleting.as_of_date)}?` : "Delete batch"}
        description="Nothing has posted against this batch, so discarding it leaves no trace in the ledger."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busyId !== null}
              onClick={() => {
                const target = deleting;
                if (!target) return;
                setDeleting(null);
                void run(() => deleteOpeningBalanceBatch(target.id), target.id);
              }}
            >
              Delete batch
            </button>
          </>
        }
      >
        {deleting ? (
          <p className="m-0">
            {deleting.lines.length} lines, debit {formatNumber(deleting.total_debit)} / credit{" "}
            {formatNumber(deleting.total_credit)}
            {deleting.narration ? ` — ${deleting.narration}` : ""}
          </p>
        ) : null}
      </Modal>

      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

/* ---- Detail view ---- */

function BatchDetailModal({
  batch,
  onClose,
}: {
  batch: OpeningBalanceBatch | null;
  onClose: () => void;
}) {
  const drilldown = useDrilldown();

  // A line opens the one Transaction it became once the batch posted — its
  // own two legs, the nearest thing to "where this figure came from" the
  // ledger holds. A still-DRAFT line has not posted yet, so there is none.
  const openLine = (line: OpeningBalanceBatch["lines"][number]) => {
    if (!line.transaction_id) return;
    drilldown.open({
      title: `${line.resolved_account_code} · ${line.resolved_account_name}`,
      caption: line.memo || undefined,
      params: { transaction_id: line.transaction_id },
    });
  };

  const columns: Column<OpeningBalanceBatch["lines"][number]>[] = [
    { header: "Account", cell: (line) => `${line.resolved_account_code} · ${line.resolved_account_name}` },
    { header: "Kind", cell: (line) => line.kind },
    { header: "Side", cell: (line) => <StatusPill status={line.side} /> },
    {
      header: "Amount",
      cell: (line) => <Figure value={line.amount} onOpen={line.transaction_id ? () => openLine(line) : undefined} />,
      align: "right",
    },
    { header: "Memo", cell: (line) => line.memo || "—" },
  ];

  return (
    <Modal
      open={batch !== null}
      onClose={onClose}
      title={batch ? `Opening balance as of ${formatDate(batch.as_of_date)}` : "Opening balance"}
      description={batch?.narration || undefined}
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {batch ? (
        <>
          <DataTable
            columns={columns}
            rows={batch.lines}
            rowKey={(line) => line.id}
            empty="No lines on this batch."
          />
          <div className="flex justify-between gap-4 mt-3 pt-3 border-t border-[#edf1f3] font-semibold">
            <span>Total</span>
            <span>
              Dr{" "}
              <Figure
                value={batch.total_debit}
                onOpen={
                  batch.status === "POSTED"
                    ? () =>
                        drilldown.open({
                          title: `Debit — opening balance as of ${formatDate(batch.as_of_date)}`,
                          caption: `Every posting this batch made on the debit side, coming to ${formatNumber(batch.total_debit)}.`,
                          params: {
                            accounts: Array.from(new Set(batch.lines.map((line) => line.resolved_account_code))),
                            side: "DEBIT",
                            from: batch.as_of_date,
                            to: batch.as_of_date,
                          },
                        })
                    : undefined
                }
              />{" "}
              / Cr{" "}
              <Figure
                value={batch.total_credit}
                onOpen={
                  batch.status === "POSTED"
                    ? () =>
                        drilldown.open({
                          title: `Credit — opening balance as of ${formatDate(batch.as_of_date)}`,
                          caption: `Every posting this batch made on the credit side, coming to ${formatNumber(batch.total_credit)}.`,
                          params: {
                            accounts: Array.from(new Set(batch.lines.map((line) => line.resolved_account_code))),
                            side: "CREDIT",
                            from: batch.as_of_date,
                            to: batch.as_of_date,
                          },
                        })
                    : undefined
                }
              />{" "}
              — {batch.balanced ? "balanced" : "not balanced"}
            </span>
          </div>

          <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
        </>
      ) : null}
    </Modal>
  );
}

/* ---- Create / Edit ---- */

function NewOpeningBalanceBatchButton({
  canImport,
  onOpen,
}: {
  canImport: boolean;
  onOpen: () => void;
}) {
  if (!canImport) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.portfoliosLegacyImport} permission`}
      >
        ＋ New Opening Balance
      </button>
    );
  }
  return (
    <button type="button" className="btn-primary" onClick={onOpen}>
      ＋ New Opening Balance
    </button>
  );
}


interface DraftLine extends OpeningBalanceLineInput {
  key: string;
  // Display only, never sent to the backend — what a workbook-matched line's
  // own Kind (ASSET/CUSTODY_CASH/CLIENT_FUNDS) resolved to, so it can be
  // shown without the preparer needing to understand that resolution. A
  // manually-added or "Change account" line carries none, which is what
  // tells the row to render an editable chart-of-accounts picker instead.
  account_name?: string;
}

// A line is always named directly: pick the account it posts to from the
// chart of accounts, pick which side, enter the amount. Kind (ASSET/
// CUSTODY_CASH/CLIENT_FUNDS/GENERIC) still exists on the wire — it is what
// resolveOpeningBalanceLineAccount on the Go side actually resolves — but a
// line captured by hand always submits GENERIC with the account chosen
// directly, rather than asking the preparer to first learn which asset
// class or custodian would resolve to the account they already have in
// mind.
function blankLine(): DraftLine {
  return {
    key: Math.random().toString(36).slice(2),
    kind: "GENERIC",
    account_code: "",
    side: "DEBIT",
    amount: 0,
  };
}

/**
 * One row a workbook parse suggested, turned into an editable line. A
 * matched row keeps the Kind the parser guessed and its already-resolved
 * account_name, shown read-only — see OpeningBalanceLineRow. An unmatched
 * row (no `kind` guessed) becomes a GENERIC line with no account picked
 * yet, rather than a guess the preparer would otherwise have to notice and
 * undo — the account picker makes clear something still needs choosing.
 * The row's own label is always kept as the memo, so a reviewer
 * can trace a line back to what the sheet called it.
 */
function lineFromWorkbookRow(row: OpeningBalanceWorkbookRow): DraftLine {
  return {
    key: Math.random().toString(36).slice(2),
    kind: (row.kind as OpeningBalanceLineKind) || "GENERIC",
    asset_class_code: row.asset_class_code,
    custodian_id: row.custodian_id,
    custodian: row.custodian,
    // Left as the backend named it — blank for a GENERIC match (the exact
    // chart-of-accounts hit never carries a currency hint) and detected only
    // for ASSET/CUSTODY_CASH rows. A blank reaches postOpeningBalanceLine's
    // own default of the base reporting currency (USD), the same as a line
    // typed in by hand with nothing selected — never a hardcoded guess.
    currency: row.currency,
    account_code: row.account_code,
    account_name: row.account_name,
    side: row.debit > 0 ? "DEBIT" : "CREDIT",
    amount: row.debit > 0 ? row.debit : row.credit,
    memo: row.row_label,
  };
}

/**
 * One line already on a batch being edited, turned back into an editable
 * line. A GENERIC line's own account_code is what the preparer chose by
 * hand; anything else keeps whatever Kind it resolved under and shows that
 * resolution's own name read-only, the same as a freshly-matched workbook
 * row — see lineFromWorkbookRow.
 */
function lineFromExisting(line: OpeningBalanceLine): DraftLine {
  const kind = (line.kind as OpeningBalanceLineKind) || "GENERIC";
  return {
    key: Math.random().toString(36).slice(2),
    kind,
    asset_class_code: line.asset_class_code,
    custodian_id: line.custodian_id,
    custodian: line.custodian,
    currency: line.currency,
    account_code: line.account_code || line.resolved_account_code,
    account_name: kind !== "GENERIC" ? line.resolved_account_name : undefined,
    side: (line.side as OpeningBalanceLineSide) || "DEBIT",
    amount: line.amount,
    memo: line.memo,
  };
}

function OpeningBalanceBatchModal({
  open,
  editing,
  portfolios,
  accounts,
  defaultClientId,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** A batch — draft or posted — being corrected in place. */
  editing?: OpeningBalanceBatch | null;
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
  defaultClientId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [clients, setClients] = useState<ClientSummary[]>([]);

  // Seeded once per mount — the caller remounts this component (via a key
  // keyed on `creating`/the batch being edited) every time it is reopened,
  // so there is no stale state to reset here, only data to fetch.
  const [clientId, setClientId] = useState(editing?.client_id ?? defaultClientId);
  const [portfolioId, setPortfolioId] = useState(editing?.portfolio_id ?? "");
  const [asOfDate, setAsOfDate] = useState(
    editing?.as_of_date.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
  );
  const [narration, setNarration] = useState(editing?.narration ?? "");
  const [lines, setLines] = useState<DraftLine[]>(() =>
    editing && editing.lines.length > 0 ? editing.lines.map(lineFromExisting) : [blankLine()],
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [availableSheets, setAvailableSheets] = useState<string[]>([]);
  const [sheetUsed, setSheetUsed] = useState("");
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function parseWorkbook(sheet?: string) {
    if (!uploadFile) return;
    setUploading(true);
    setUploadError(null);
    try {
      const preview = await parseOpeningBalanceWorkbook(uploadFile, sheet);
      setAvailableSheets(preview.available_sheets);
      setSheetUsed(preview.sheet_used);
      setLines(preview.rows.map(lineFromWorkbookRow));
      setUploadSummary(
        `${preview.rows.length} line${preview.rows.length === 1 ? "" : "s"} from "${preview.sheet_used}" — ` +
          (preview.unmatched_count > 0
            ? `${preview.unmatched_count} need an account picked by hand below.`
            : "every line resolved to an account."),
      );
    } catch (cause) {
      setUploadError(cause instanceof ApiError ? cause.message : "Could not read this workbook");
    } finally {
      setUploading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => setClients(rows ?? []))
      .catch(() => undefined);
  }, [open]);

  const scopedPortfolios = portfolios.filter((option) => option.clientId === clientId);

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  function removeLine(key: string) {
    setLines((rows) => (rows.length > 1 ? rows.filter((row) => row.key !== key) : rows));
  }

  const totalDebit = round2(
    lines.filter((line) => line.side === "DEBIT").reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
  );
  const totalCredit = round2(
    lines.filter((line) => line.side === "CREDIT").reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
  );
  const balanced = totalDebit === totalCredit && totalDebit > 0;
  const incomplete = !clientId || !asOfDate || lines.length === 0 || !balanced;

  async function submit() {
    setError(null);
    setPending(true);
    try {
      const payload = {
        client_id: clientId,
        portfolio_id: portfolioId || undefined,
        as_of_date: asOfDate,
        narration: narration.trim() || undefined,
        lines: lines.map((line) => ({
          kind: line.kind,
          asset_class_code: line.asset_class_code,
          custodian_id: line.custodian_id,
          custodian: line.custodian,
          currency: line.currency,
          account_code: line.account_code,
          side: line.side,
          amount: Number(line.amount) || 0,
          memo: line.memo,
        })),
      };
      if (editing) await updateOpeningBalanceBatch(editing.id, payload);
      else await createOpeningBalanceBatch(payload);
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not capture this opening balance");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit the batch as of ${formatDate(editing.as_of_date)}` : "New Opening Balance"}
      description={
        editing
          ? editing.status === "POSTED"
            ? "Already posted — saving re-resolves and re-posts every line at the corrected figures."
            : "Still a draft — nothing reaches the ledger until this is posted."
          : "What a client already held before onboarding onto this system, as of one date — a line per account, debits and credits that must come to the same total before this can be saved."
      }
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={pending || incomplete} onClick={submit}>
            {pending ? "Saving…" : editing ? "Save changes" : "Save as draft"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Client" hint={editing ? "A batch cannot be moved to a different client." : undefined}>
          <Select
            value={clientId}
            disabled={Boolean(editing)}
            onChange={(event) => {
              setClientId(event.target.value);
              setPortfolioId("");
            }}
          >
            {clients.length === 0 ? <option value="">No clients available</option> : null}
            {clients.map((client) => (
              <option key={client.client_id} value={client.client_id}>
                {client.client_name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Portfolio (optional)" hint="Leave unset if this position is not yet tied to one mandate.">
          <Select value={portfolioId} onChange={(event) => setPortfolioId(event.target.value)}>
            <option value="">No portfolio</option>
            {scopedPortfolios.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="As of" hint="The date these balances are struck on.">
          <Input type="date" value={asOfDate} onChange={(event) => setAsOfDate(event.target.value)} />
        </Field>

        <Field label="Narration" full>
          <Textarea rows={2} value={narration} onChange={(event) => setNarration(event.target.value)} />
        </Field>
      </FormGrid>

      <div className="mt-4 border border-line rounded-lg p-3">
        <h4 className="font-semibold m-0 mb-2">Upload a workbook (optional)</h4>
        <p className="muted mt-0 mb-2">
          An &ldquo;Account / DR / CR&rdquo; sheet — reads the lines and guesses each one&rsquo;s
          account; nothing is saved until &ldquo;Save as draft&rdquo; below. Replaces the lines
          already keyed in.{" "}
          <a
            href={APP_ROUTES.proxy(BACKEND_ROUTES.accounting.openingBalanceTemplate)}
            className="underline decoration-dotted underline-offset-4 hover:text-[#24504a]"
          >
            Download a template
          </a>{" "}
          showing that shape, with a balanced worked example.
        </p>
        <div className="flex gap-2 flex-wrap items-end">
          <input
            className="input w-auto"
            type="file"
            accept=".xlsx,.xls"
            onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
          />
          {availableSheets.length > 1 ? (
            <label className="flex flex-col gap-1 text-[11px]">
              <span className="label">Sheet</span>
              <select
                className="select w-auto"
                value={sheetUsed}
                onChange={(event) => {
                  setSheetUsed(event.target.value);
                  void parseWorkbook(event.target.value);
                }}
              >
                {availableSheets.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            className="btn-secondary"
            disabled={!uploadFile || uploading}
            onClick={() => void parseWorkbook()}
          >
            {uploading ? "Reading…" : "Read workbook"}
          </button>
        </div>
        {uploadError ? <p className="text-negative text-[11px] mt-2 mb-0">{uploadError}</p> : null}
        {uploadSummary && !uploadError ? (
          <p className="muted text-[11px] mt-2 mb-0">{uploadSummary}</p>
        ) : null}
      </div>

      <div className="flex items-center justify-between mt-4 mb-1">
        <h4 className="font-semibold m-0">Lines</h4>
        <button type="button" className="btn-secondary" onClick={() => setLines((rows) => [...rows, blankLine()])}>
          ＋ Add line
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {lines.map((line) => (
          <OpeningBalanceLineRow
            key={line.key}
            line={line}
            accounts={accounts}
            onChange={(patch) => updateLine(line.key, patch)}
            onRemove={() => removeLine(line.key)}
            removable={lines.length > 1}
          />
        ))}
      </div>

      <div
        className={`mt-4 rounded-lg border px-3 py-2.5 ${
          balanced ? "border-[#dce9e6] bg-[#f7faf9]" : "border-[#f3cccc] bg-[#fde7e7]"
        }`}
      >
        <span className="label">Debit {formatNumber(totalDebit)} / Credit {formatNumber(totalCredit)}</span>
        <p className="m-0 mt-1 font-semibold">
          {balanced ? "Balanced — ready to save." : "Not balanced yet — debits must equal credits."}
        </p>
      </div>
    </Modal>
  );
}

function OpeningBalanceLineRow({
  line,
  accounts,
  onChange,
  onRemove,
  removable,
}: {
  line: DraftLine;
  accounts: LedgerAccount[];
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
  removable: boolean;
}) {
  // A matched workbook row keeps whatever Kind the parser resolved it to,
  // and its account shows read-only — that account came from the asset
  // class/custodian the sheet actually named, which "Change account" below
  // discards in favour of a direct pick. Every other line — manually added,
  // unmatched, or already switched — is plain GENERIC: pick the account,
  // nothing to resolve.
  const resolved = line.kind !== "GENERIC" && Boolean(line.account_name);

  return (
    <div className="border border-line rounded-lg p-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <label className="flex flex-col gap-1 text-[11px] md:col-span-2">
          <span className="label">Account</span>
          {resolved ? (
            <div className="flex items-center gap-2">
              <span className="input flex-1 bg-[#f7f9f8] text-[#56625e]">{line.account_name}</span>
              <button
                type="button"
                className="btn-secondary text-[10px] px-2 py-1 whitespace-nowrap"
                title="From the uploaded workbook — pick a different account instead"
                onClick={() => onChange({ kind: "GENERIC", account_code: "", account_name: undefined })}
              >
                Change account
              </button>
            </div>
          ) : (
            <select
              className="select"
              value={line.account_code ?? ""}
              onChange={(event) => onChange({ account_code: event.target.value })}
            >
              <option value="">Select an account…</option>
              {accounts
                .filter((account) => account.level === "ACCOUNT")
                .map((account) => (
                  <option key={account.code} value={account.code}>
                    {account.code} · {account.name}
                  </option>
                ))}
            </select>
          )}
        </label>

        <label className="flex flex-col gap-1 text-[11px]">
          <span className="label">Side</span>
          <select
            className="select"
            value={line.side}
            onChange={(event) => onChange({ side: event.target.value as OpeningBalanceLineSide })}
          >
            <option value="DEBIT">Debit</option>
            <option value="CREDIT">Credit</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px]">
          <span className="label">Amount</span>
          <AmountInput value={String(line.amount || "")} onChange={(event) => onChange({ amount: Number(event.target.value.replace(/,/g, "")) || 0 })} />
        </label>

        <label className="flex flex-col gap-1 text-[11px] md:col-span-2">
          <span className="label">Memo (optional)</span>
          <input
            className="input"
            value={line.memo ?? ""}
            onChange={(event) => onChange({ memo: event.target.value })}
            placeholder="e.g. one of seven FD placements"
          />
        </label>
      </div>

      <div className="flex justify-end mt-2">
        <button
          type="button"
          className="btn-secondary text-[10px] px-2 py-1"
          disabled={!removable}
          onClick={onRemove}
        >
          Remove line
        </button>
      </div>
    </div>
  );
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
