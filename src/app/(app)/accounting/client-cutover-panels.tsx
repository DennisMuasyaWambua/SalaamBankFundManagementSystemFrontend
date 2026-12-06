"use client";

import { useCallback, useEffect, useState } from "react";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import {
  approveOnboardingBatch,
  deleteOnboardingBatch,
  listOnboardingBatches,
  onboardingTemplateUrl,
  rejectOnboardingBatch,
  submitOnboardingBatch,
  validateOnboardingBatch,
  type OnboardingUploadFiles,
} from "@/lib/api/onboarding";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatNumber } from "@/lib/format";
import type {
  ClientOnboardingBatch,
  ClientSummary,
  OnboardingValidationResult,
} from "@/lib/types";
import { Panel } from "./panel-shell";
import type { PortfolioOption } from "./portfolio-option";
import { usePanelData } from "./use-panel-data";

/**
 * Client cutover: the four-CSV wizard that replaces a single Opening
 * Balance workbook with holdings.csv, lines.csv, custodian_balances.csv
 * and custodian_positions.csv — each investment kept under its own
 * permanent holding_id, every figure checked against the custodian's own
 * independent statement, and nothing posted until a different person
 * approves it. See internal/services/onboarding.go for the engine behind
 * every rule this screen surfaces.
 */

const FILE_FIELDS = [
  { key: "holdings", label: "holdings.csv", hint: "What the client was holding at cutover." },
  { key: "lines", label: "lines.csv", hint: "The opening journal itself — one debit or credit per row." },
  { key: "custodianBalances", label: "custodian_balances.csv", hint: "The custodian's own cash figure, to check lines.csv against." },
  { key: "custodianPositions", label: "custodian_positions.csv", hint: "The custodian's own position report, to check holdings.csv against." },
] as const;

type FileFieldKey = (typeof FILE_FIELDS)[number]["key"];
const TEMPLATE_NAME: Record<FileFieldKey, string> = {
  holdings: "holdings",
  lines: "lines",
  custodianBalances: "custodian_balances",
  custodianPositions: "custodian_positions",
};

export function ClientCutoverPanel({
  portfolios,
  onChanged,
}: {
  portfolios: PortfolioOption[];
  onChanged: () => void;
}) {
  const { can } = useAuth();
  const canImport = can(PERMISSIONS.portfoliosLegacyImport);
  const canPost = can(PERMISSIONS.accountingPost);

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

  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<ClientOnboardingBatch | null>(null);
  const [rejecting, setRejecting] = useState<ClientOnboardingBatch | null>(null);
  const [deleting, setDeleting] = useState<ClientOnboardingBatch | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<ClientOnboardingBatch[]> => {
    if (!clientId) return [];
    return listOnboardingBatches(clientId);
  }, [clientId]);
  const state = usePanelData<ClientOnboardingBatch[]>(load);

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

  const columns: Column<ClientOnboardingBatch>[] = [
    { header: "Cutover", cell: (row) => formatDate(row.cutover_date) },
    { header: "Holdings", cell: (row) => row.holdings?.length ?? 0, align: "right" },
    { header: "Lines", cell: (row) => row.lines?.length ?? 0, align: "right" },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Action",
      cell: (row) => {
        const busy = busyId === row.id;
        return (
          <div className="flex gap-1 justify-end flex-wrap">
            <button type="button" className="btn-secondary text-[10px] px-2 py-1" onClick={() => setViewing(row)}>
              View
            </button>
            {row.status === "PENDING_APPROVAL" ? (
              <>
                <button
                  type="button"
                  className="btn-secondary text-[10px] px-2 py-1"
                  disabled={!canPost || busy}
                  title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                  onClick={() => run(() => approveOnboardingBatch(row.id), row.id)}
                >
                  {busy ? "Approving…" : "Approve"}
                </button>
                <button
                  type="button"
                  className="btn-secondary text-[10px] px-2 py-1"
                  disabled={!canPost || busy}
                  title={canPost ? undefined : `Requires the ${PERMISSIONS.accountingPost} permission`}
                  onClick={() => setRejecting(row)}
                >
                  Reject
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn-danger text-[10px] px-2 py-1"
              disabled={!canImport || busy}
              title={
                canImport
                  ? "Discards this batch's own staging rows. Refused once its journal has posted or a holding has been raised as a live position — reverse or reject first in that case."
                  : `Requires the ${PERMISSIONS.portfoliosLegacyImport} permission`
              }
              onClick={() => setDeleting(row)}
            >
              Delete
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <Panel
        title="Client Cutover"
        description="A client's pre-existing investments, brought onto the books at a cutover date from four files — every figure checked against the custodian's own independent statement, and nothing posted until Approved."
        state={state}
        actions={
          canImport ? (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              ＋ New Cutover
            </button>
          ) : (
            <button type="button" className="btn-primary" disabled title={`Requires the ${PERMISSIONS.portfoliosLegacyImport} permission`}>
              ＋ New Cutover
            </button>
          )
        }
        toolbar={
          <>
            <div className="flex gap-2 flex-wrap items-end mb-3">
              <label className="flex flex-col gap-1 text-[11px]">
                <span className="label">Client</span>
                <select className="select w-auto" value={clientId} onChange={(event) => setClientId(event.target.value)}>
                  {clients.length === 0 ? <option value="">No clients yet</option> : null}
                  {clients.map((client) => (
                    <option key={client.client_id} value={client.client_id}>
                      {client.client_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {actionError ? (
              <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">{actionError}</p>
            ) : null}
          </>
        }
      >
        {(rows) => (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            empty={clientId ? "No cutover batches captured for this client yet." : "Create a client first."}
          />
        )}
      </Panel>

      <ClientCutoverWizardModal
        key={creating ? `open-${clientId}` : "closed"}
        open={creating}
        clients={clients}
        defaultClientId={clientId}
        portfolios={portfolios}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          state.reload();
          onChanged();
        }}
      />

      <BatchDetailModal batch={viewing} onClose={() => setViewing(null)} />

      <Modal
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={rejecting ? `Reject the cutover as of ${formatDate(rejecting.cutover_date)}?` : "Reject"}
        description="Rejects the batch's own captured journal(s) too, so nothing is left pending."
        footer={
          <RejectForm
            batch={rejecting}
            busy={busyId !== null}
            onCancel={() => setRejecting(null)}
            onReject={(reason) => {
              const target = rejecting;
              if (!target) return;
              setRejecting(null);
              void run(() => rejectOnboardingBatch(target.id, reason), target.id);
            }}
          />
        }
      >
        {null}
      </Modal>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete the cutover as of ${formatDate(deleting.cutover_date)}?` : "Delete"}
        description="Discards this batch's own staging rows — the holdings and lines it was captured with. Never touches anything already posted to the ledger; refused outright if its journal has posted or a holding has already been raised as a live order or property."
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
                void run(() => deleteOnboardingBatch(target.id), target.id);
              }}
            >
              Delete batch
            </button>
          </>
        }
      >
        {null}
      </Modal>
    </>
  );
}

function RejectForm({
  batch,
  busy,
  onCancel,
  onReject,
}: {
  batch: ClientOnboardingBatch | null;
  busy: boolean;
  onCancel: () => void;
  onReject: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  if (!batch) return null;
  return (
    <>
      <Field label="Reason" full hint="Recorded on the audit trail.">
        <Textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
      <div className="flex gap-2 justify-end mt-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn-danger" disabled={busy || !reason.trim()} onClick={() => onReject(reason.trim())}>
          Reject batch
        </button>
      </div>
    </>
  );
}

/* ---- Detail view ---- */

function BatchDetailModal({ batch, onClose }: { batch: ClientOnboardingBatch | null; onClose: () => void }) {
  const holdingColumns: Column<NonNullable<ClientOnboardingBatch["holdings"]>[number]>[] = [
    { header: "Holding", cell: (row) => row.holding_id },
    { header: "Asset class", cell: (row) => row.asset_class },
    { header: "Face amount", cell: (row) => formatNumber(row.face_amount), align: "right" },
    { header: "Currency", cell: (row) => row.currency },
    { header: "Raised as", cell: (row) => (row.order_id ? "Order" : row.property_id ? "Property" : row.is_placeholder ? "Placeholder" : "—") },
  ];
  const lineColumns: Column<NonNullable<ClientOnboardingBatch["lines"]>[number]>[] = [
    { header: "Account", cell: (row) => row.account_code },
    { header: "Holding", cell: (row) => row.holding_id || "—" },
    { header: "Debit", cell: (row) => (row.debit ? formatNumber(row.debit) : "—"), align: "right" },
    { header: "Credit", cell: (row) => (row.credit ? formatNumber(row.credit) : "—"), align: "right" },
    { header: "Description", cell: (row) => row.description || "—" },
  ];

  return (
    <Modal
      open={batch !== null}
      onClose={onClose}
      title={batch ? `Cutover as of ${formatDate(batch.cutover_date)}` : "Cutover"}
      description={batch?.note || undefined}
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      {batch ? (
        <>
          {batch.status === "APPROVED" ? (
            <p className="muted mt-0">
              Profit up to and including {formatDate(batch.cutover_date)} is carried by the opening
              journal (accrued income, payables and the client&apos;s funds). Each live position
              raised from this cutover accrues from the period after that date, so nothing earned
              before it is booked twice. Accrue and receive the rest from the position&apos;s profit
              schedule.
            </p>
          ) : null}
          <h4 className="font-semibold mt-0 mb-2">Holdings</h4>
          <DataTable columns={holdingColumns} rows={batch.holdings ?? []} rowKey={(row) => row.id} empty="No holdings." />
          <h4 className="font-semibold mb-2">Lines</h4>
          <DataTable columns={lineColumns} rows={batch.lines ?? []} rowKey={(row) => row.id} empty="No lines." />
        </>
      ) : null}
    </Modal>
  );
}

/* ---- Create: the four-file wizard ---- */

function ClientCutoverWizardModal({
  open,
  clients,
  defaultClientId,
  portfolios,
  onClose,
  onSaved,
}: {
  open: boolean;
  clients: ClientSummary[];
  defaultClientId: string;
  portfolios: PortfolioOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [clientId, setClientId] = useState(defaultClientId);
  const [portfolioId, setPortfolioId] = useState("");
  const [cutoverDate, setCutoverDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<OnboardingUploadFiles>({});
  const [validating, setValidating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<OnboardingValidationResult | null>(null);
  const [acknowledgements, setAcknowledgements] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const scopedPortfolios = portfolios.filter((option) => option.clientId === clientId);
  const haveFiles = Boolean(files.holdings || files.lines);

  async function validate() {
    setError(null);
    setValidating(true);
    try {
      const outcome = await validateOnboardingBatch(clientId, cutoverDate, files);
      // Belt and braces against a Go nil slice marshalling to JSON null —
      // every read below assumes an array.
      setResult({ ...outcome, errors: outcome.errors ?? [], warnings: outcome.warnings ?? [] });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not validate this cutover");
    } finally {
      setValidating(false);
    }
  }

  const warningsAcknowledged =
    !result || result.warnings.every((warning) => acknowledgements[warning.code]?.trim());
  const canSubmit = Boolean(result && result.errors.length === 0 && warningsAcknowledged && haveFiles);

  async function submit() {
    setError(null);
    setSubmitting(true);
    try {
      await submitOnboardingBatch(clientId, cutoverDate, files, {
        portfolioId: portfolioId || undefined,
        note: note.trim() || undefined,
        acknowledgements,
      });
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not submit this cutover");
    } finally {
      setSubmitting(false);
    }
  }

  function setFile(key: FileFieldKey, file: File | null) {
    setFiles((current) => ({ ...current, [key]: file }));
    setResult(null);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Client Cutover"
      description="Upload all four files, Validate, fix what it finds, and re-upload as many times as needed. Nothing is saved until Submit — and nothing posts until it's Approved."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-secondary" disabled={validating || !clientId || !cutoverDate || !haveFiles} onClick={() => void validate()}>
            {validating ? "Validating…" : "Validate"}
          </button>
          <button type="button" className="btn-primary" disabled={submitting || !canSubmit} onClick={() => void submit()}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
        </>
      }
    >
      <FormError message={error} />

      <FormGrid>
        <Field label="Client">
          <Select value={clientId} onChange={(event) => { setClientId(event.target.value); setPortfolioId(""); setResult(null); }}>
            {clients.length === 0 ? <option value="">No clients available</option> : null}
            {clients.map((client) => (
              <option key={client.client_id} value={client.client_id}>
                {client.client_name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Portfolio (optional)" hint="Needed only to raise a Wakala/Sukuk/Private Financing holding as a live order.">
          <Select value={portfolioId} onChange={(event) => setPortfolioId(event.target.value)}>
            <option value="">No portfolio</option>
            {scopedPortfolios.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Cutover date" hint="The date these balances are struck on.">
          <Input type="date" value={cutoverDate} onChange={(event) => { setCutoverDate(event.target.value); setResult(null); }} />
        </Field>

        <Field label="Note" full>
          <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </FormGrid>

      <div className="mt-4 flex flex-col gap-3">
        {FILE_FIELDS.map((field) => (
          <div key={field.key} className="border border-line rounded-lg p-3 flex items-center gap-3 flex-wrap">
            <div className="flex-1 min-w-[220px]">
              <span className="label">{field.label}</span>
              <p className="muted m-0">{field.hint}</p>
            </div>
            <input
              className="input w-auto"
              type="file"
              accept=".csv"
              onChange={(event) => setFile(field.key, event.target.files?.[0] ?? null)}
            />
            <a
              className="underline decoration-dotted underline-offset-4 hover:text-[#24504a] text-[11px] whitespace-nowrap"
              href={onboardingTemplateUrl(TEMPLATE_NAME[field.key])}
            >
              Download template
            </a>
          </div>
        ))}
      </div>

      {result ? <ValidationReport result={result} acknowledgements={acknowledgements} onAcknowledge={setAcknowledgements} /> : null}
    </Modal>
  );
}

function ValidationReport({
  result,
  acknowledgements,
  onAcknowledge,
}: {
  result: OnboardingValidationResult;
  acknowledgements: Record<string, string>;
  onAcknowledge: (next: Record<string, string>) => void;
}) {
  return (
    <div className="mt-4 flex flex-col gap-3">
      {result.assigned_holding_ids && result.assigned_holding_ids.length > 0 ? (
        <div className="rounded-lg border border-[#dce9e6] bg-[#f7faf9] px-3 py-2.5">
          <p className="label m-0 mb-1">holding_id assigned (copy into lines.csv)</p>
          <ul className="m-0 pl-4 text-[12px]">
            {result.assigned_holding_ids.map((assignment) => (
              <li key={assignment.row}>
                holdings.csv row {assignment.row} → <b>{assignment.holding_id}</b>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.errors.length > 0 ? (
        <div className="rounded-lg border border-[#f3cccc] bg-[#fde7e7] px-3 py-2.5">
          <p className="label m-0 mb-1 text-negative">{result.errors.length} error(s) — must be fixed before Submit</p>
          <ul className="m-0 pl-4 text-[12px]">
            {result.errors.map((issue, index) => (
              <li key={index}>
                {issue.row ? `Row ${issue.row}: ` : ""}
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.warnings.length > 0 ? (
        <div className="rounded-lg border border-[#f5e3b3] bg-[#fdf6e3] px-3 py-2.5 flex flex-col gap-2">
          <p className="label m-0 text-warn">{result.warnings.length} warning(s) — acknowledge each before Submit</p>
          {result.warnings.map((warning) => (
            <label key={warning.code} className="flex flex-col gap-1 text-[12px]">
              <span>{warning.message}</span>
              <input
                className="input"
                placeholder="Say why this is acceptable…"
                value={acknowledgements[warning.code] ?? ""}
                onChange={(event) => onAcknowledge({ ...acknowledgements, [warning.code]: event.target.value })}
              />
            </label>
          ))}
        </div>
      ) : null}

      {result.errors.length === 0 && result.warnings.length === 0 ? (
        <div className="rounded-lg border border-[#dce9e6] bg-[#f7faf9] px-3 py-2.5">
          <p className="m-0 font-semibold">Balanced — ready to submit.</p>
        </div>
      ) : null}
    </div>
  );
}
