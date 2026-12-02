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
  reverseOpeningBalanceBatch,
} from "@/lib/api/accounting";
import { BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { APP_ROUTES } from "@/lib/api/endpoints";
import { listAssetClasses } from "@/lib/api/funds";
import { ApiError, api } from "@/lib/api/http";
import { listCustodians } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatNumber } from "@/lib/format";
import { DrilldownModal, Figure, useDrilldown } from "./drilldown";
import type {
  AssetClass,
  ClientSummary,
  Custodian,
  LedgerAccount,
  OpeningBalanceBatch,
  OpeningBalanceLineInput,
  OpeningBalanceLineKind,
  OpeningBalanceLineSide,
  OpeningBalanceWorkbookRow,
} from "@/lib/types";
import { Panel } from "./panel-shell";
import { dedupeClients } from "./funds-panels";
import type { PortfolioOption } from "./portfolio-option";
import { usePanelData } from "./use-panel-data";

/**
 * A client's historical position as of a date, captured before this system
 * existed — several figures across several accounts (a run of fixed
 * deposits, two currencies of custody cash, a trust-funds balance) rather
 * than the single-lump opening balance a portfolio's own placement amount
 * already covers. Nothing here reaches the ledger until it is posted, and a
 * posted batch is corrected by reversing it, never by editing it.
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

  const clients = dedupeClients(portfolios);
  const [clientId, setClientId] = useState(clients[0]?.clientId ?? "");
  const [portfolio, setPortfolio] = useState("All Portfolios");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<OpeningBalanceBatch | null>(null);
  const [reversing, setReversing] = useState<OpeningBalanceBatch | null>(null);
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
            ) : row.status === "POSTED" && !row.reversed_by_batch_id ? (
              <button
                type="button"
                className="btn-secondary text-[10px] px-2 py-1"
                disabled={!canPost || busy}
                title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                onClick={() => setReversing(row)}
              >
                Reverse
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
                    <option key={client.clientId} value={client.clientId}>
                      {client.clientName}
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

      <NewOpeningBalanceBatchModal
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

      <ReverseBatchModal
        batch={reversing}
        onClose={() => setReversing(null)}
        onReversed={() => {
          setReversing(null);
          state.reload();
          onChanged();
        }}
      />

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

/* ---- Reverse ---- */

function ReverseBatchModal({
  batch,
  onClose,
  onReversed,
}: {
  batch: OpeningBalanceBatch | null;
  onClose: () => void;
  onReversed: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!batch) return;
    setPending(true);
    setError(null);
    try {
      await reverseOpeningBalanceBatch(batch.id, note.trim() || undefined);
      setNote("");
      onReversed();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not reverse this batch");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={batch !== null}
      onClose={onClose}
      title={batch ? `Reverse the batch as of ${formatDate(batch.as_of_date)}?` : "Reverse batch"}
      description="Posts a second batch with every line's side flipped. The original stays on the books exactly as posted."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-danger" disabled={pending} onClick={submit}>
            {pending ? "Reversing…" : "Reverse batch"}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <Field label="Why" hint="Kept on the reversing batch's own narration.">
        <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
    </Modal>
  );
}

/* ---- Create ---- */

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

const LINE_KINDS: { value: OpeningBalanceLineKind; label: string }[] = [
  { value: "ASSET", label: "Asset holding (FD, Sukuk, Property, …)" },
  { value: "CUSTODY_CASH", label: "Custody cash balance" },
  { value: "CLIENT_FUNDS", label: "Client trust funds" },
  { value: "GENERIC", label: "Other account" },
];

interface DraftLine extends OpeningBalanceLineInput {
  key: string;
}

function blankLine(): DraftLine {
  return {
    key: Math.random().toString(36).slice(2),
    kind: "ASSET",
    side: "DEBIT",
    amount: 0,
    currency: "KES",
  };
}

/**
 * One row a workbook parse suggested, turned into an editable line. An
 * unmatched row (no `kind` guessed) becomes a GENERIC line with no account
 * picked yet, rather than a guess the preparer would otherwise have to
 * notice and undo — the account picker makes clear something still needs
 * choosing. The row's own label is always kept as the memo, so a reviewer
 * can trace a line back to what the sheet called it.
 */
function lineFromWorkbookRow(row: OpeningBalanceWorkbookRow): DraftLine {
  return {
    key: Math.random().toString(36).slice(2),
    kind: (row.kind as OpeningBalanceLineKind) || "GENERIC",
    asset_class_code: row.asset_class_code,
    custodian_id: row.custodian_id,
    custodian: row.custodian,
    currency: row.currency || "KES",
    account_code: row.account_code,
    side: row.debit > 0 ? "DEBIT" : "CREDIT",
    amount: row.debit > 0 ? row.debit : row.credit,
    memo: row.row_label,
  };
}

function NewOpeningBalanceBatchModal({
  open,
  portfolios,
  accounts,
  defaultClientId,
  onClose,
  onSaved,
}: {
  open: boolean;
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
  defaultClientId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [assetClasses, setAssetClasses] = useState<AssetClass[]>([]);
  const [custodians, setCustodians] = useState<Custodian[]>([]);

  // Seeded once per mount — the caller remounts this component (via a key
  // keyed on `creating`) every time it is reopened, so there is no stale
  // state to reset here, only data to fetch.
  const [clientId, setClientId] = useState(defaultClientId);
  const [portfolioId, setPortfolioId] = useState("");
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([blankLine()]);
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
    listAssetClasses()
      .then((register) => setAssetClasses(register?.asset_classes ?? []))
      .catch(() => undefined);
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((row) => row.active)))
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
      await createOpeningBalanceBatch({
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
      });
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
      title="New Opening Balance"
      description="What a client already held before onboarding onto this system, as of one date — a line per account, debits and credits that must come to the same total before this can be saved."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={pending || incomplete} onClick={submit}>
            {pending ? "Saving…" : "Save as draft"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Client">
          <Select
            value={clientId}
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
          already keyed in.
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
            assetClasses={assetClasses}
            custodians={custodians}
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
  assetClasses,
  custodians,
  accounts,
  onChange,
  onRemove,
  removable,
}: {
  line: DraftLine;
  assetClasses: AssetClass[];
  custodians: Custodian[];
  accounts: LedgerAccount[];
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
  removable: boolean;
}) {
  return (
    <div className="border border-line rounded-lg p-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <label className="flex flex-col gap-1 text-[11px]">
          <span className="label">Kind</span>
          <select
            className="select"
            value={line.kind}
            onChange={(event) => onChange({ kind: event.target.value as OpeningBalanceLineKind })}
          >
            {LINE_KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>

        {line.kind === "ASSET" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="label">Asset class</span>
            <select
              className="select"
              value={line.asset_class_code ?? ""}
              onChange={(event) => onChange({ asset_class_code: event.target.value })}
            >
              <option value="">Select…</option>
              {assetClasses.map((assetClass) => (
                <option key={assetClass.id} value={assetClass.code}>
                  {assetClass.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {line.kind === "ASSET" || line.kind === "CUSTODY_CASH" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="label">Custodian</span>
            <select
              className="select"
              value={line.custodian_id ?? ""}
              onChange={(event) => onChange({ custodian_id: event.target.value })}
            >
              <option value="">
                {line.kind === "CUSTODY_CASH" ? "Select…" : "No custodian split"}
              </option>
              {custodians.map((custodian) => (
                <option key={custodian.id} value={custodian.id}>
                  {custodian.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {line.kind === "ASSET" || line.kind === "CUSTODY_CASH" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="label">Currency</span>
            <select
              className="select"
              value={line.currency ?? "KES"}
              onChange={(event) => onChange({ currency: event.target.value })}
            >
              <option>KES</option>
              <option>USD</option>
              <option>GBP</option>
              <option>EUR</option>
            </select>
          </label>
        ) : null}

        {line.kind === "GENERIC" ? (
          <label className="flex flex-col gap-1 text-[11px]">
            <span className="label">Account</span>
            <select
              className="select"
              value={line.account_code ?? ""}
              onChange={(event) => onChange({ account_code: event.target.value })}
            >
              <option value="">Select an account…</option>
              {accounts.map((account) => (
                <option key={account.code} value={account.code}>
                  {account.code} · {account.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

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
