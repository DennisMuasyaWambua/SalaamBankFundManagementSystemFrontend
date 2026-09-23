"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { deleteOrderDocument, listOrderDocuments, uploadOrderDocument } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { OrderDocument, OrderSummary } from "@/lib/types";

/** The paperwork a private financing facility carries. "Other" is a free label. */
const CATEGORIES = [
  "Facility agreement",
  "Term sheet",
  "Board resolution",
  "Security / collateral",
  "Valuation report",
  "Shariah structure approval",
  "KYC / due diligence",
  "Disbursement instruction",
  "Repayment schedule",
  "Other",
];

const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg";
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Opens the document folder for one facility: what has been filed, a download
 * for each, and an upload form for whoever may raise orders. Downloads are
 * plain links through the proxy, which attaches the bearer token server-side
 * and passes the attachment header through so the browser saves the file
 * under its original name.
 */
export function FacilityDocuments({ order }: { order: OrderSummary }) {
  const router = useRouter();
  const { can } = useAuth();
  const canUpload = can(PERMISSIONS.ordersCreate);

  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState<OrderDocument[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    listOrderDocuments(order.id)
      .then((rows) => setDocuments(rows ?? []))
      .catch((cause) => {
        setDocuments([]);
        setLoadError(cause instanceof ApiError ? cause.message : "Could not load documents");
      });
  }, [open, order.id]);

  function show() {
    // Start from a clean folder each time; the effect fills it in.
    setDocuments(null);
    setLoadError(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    // The blotter shows a count per facility; make it agree with what was filed.
    router.refresh();
  }

  const label = order.documents > 0 ? `Documents (${order.documents})` : "Documents";

  return (
    <>
      <button type="button" className="btn-secondary" onClick={show}>
        {label}
      </button>

      <Modal
        open={open}
        onClose={close}
        title={`Documents — ${order.instrument_id}`}
        description={`${order.counterparty || "Facility"} · ${order.portfolio_name || order.portfolio_id}`}
        footer={
          <button type="button" className="btn-secondary" onClick={close}>
            Close
          </button>
        }
      >
        {loadError ? <FormError message={loadError} /> : null}

        {documents === null ? (
          <p className="muted">Loading…</p>
        ) : documents.length === 0 ? (
          <p className="muted">Nothing filed yet.</p>
        ) : (
          <ul className="list-none m-0 p-0 divide-y divide-line border border-line rounded-lg">
            {documents.map((document) => (
              <DocumentRow
                key={document.id}
                order={order}
                document={document}
                canDelete={canUpload}
                onDeleted={() =>
                  setDocuments((current) => (current ?? []).filter((d) => d.id !== document.id))
                }
              />
            ))}
          </ul>
        )}

        {canUpload ? (
          <UploadForm
            orderID={order.id}
            onUploaded={(document) => setDocuments((current) => [document, ...(current ?? [])])}
          />
        ) : (
          <p className="muted mt-4 mb-0">
            Uploading needs the {PERMISSIONS.ordersCreate} permission.
          </p>
        )}
      </Modal>
    </>
  );
}

function DocumentRow({
  order,
  document,
  canDelete,
  onDeleted,
}: {
  order: OrderSummary;
  document: OrderDocument;
  canDelete: boolean;
  onDeleted: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    setError(null);
    setPending(true);
    try {
      await deleteOrderDocument(order.id, document.id);
      onDeleted();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not remove the document");
      setPending(false);
      setConfirming(false);
    }
  }

  return (
    <li className="flex items-start justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Pill tone="blue">{document.category}</Pill>
          <a
            className="font-semibold no-underline hover:underline truncate"
            href={APP_ROUTES.proxy(BACKEND_ROUTES.orders.documentDownload(order.id, document.id))}
            title={`SHA-256 ${document.sha256}`}
          >
            {document.file_name}
          </a>
        </div>
        <div className="muted mt-0.5">
          {formatBytes(document.size_bytes)} · {document.uploaded_by_name} ·{" "}
          {formatDate(document.created_at)}
          {document.description ? <> · {document.description}</> : null}
        </div>
        {error ? <div className="text-[10px] text-negative mt-1">{error}</div> : null}
      </div>
      {canDelete ? (
        confirming ? (
          <div className="flex gap-1.5 shrink-0">
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => setConfirming(false)}>
              Keep
            </button>
            <button type="button" className="btn-danger" disabled={pending} onClick={remove}>
              {pending ? "Removing…" : "Remove"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn-secondary shrink-0" onClick={() => setConfirming(true)}>
            Remove
          </button>
        )
      ) : null}
    </li>
  );
}

function UploadForm({
  orderID,
  onUploaded,
}: {
  orderID: string;
  onUploaded: (document: OrderDocument) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit() {
    setError(null);
    if (!file) return setError("Choose a file to upload");
    if (file.size > MAX_BYTES) return setError("Files must be 20 MB or smaller");

    setPending(true);
    try {
      const document = await uploadOrderDocument(orderID, file, {
        category,
        description: description.trim() || undefined,
      });
      onUploaded(document);
      setFile(null);
      setDescription("");
      if (fileInput.current) fileInput.current.value = "";
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not upload the document");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      <h4 className="m-0 mb-2 text-[13px] font-semibold">Upload a document</h4>
      <FormGrid>
        <Field label="File" full hint="PDF, Word, Excel, PNG or JPEG, up to 20 MB.">
          <input
            ref={fileInput}
            className="input"
            type="file"
            accept={ACCEPT}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="Category">
          <Select value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORIES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Description (optional)">
          <Input
            placeholder="e.g. Signed 12 Sep 2026, 3 of 3 signatories"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </FormGrid>
      <FormError message={error} />
      <div className="flex justify-end mt-2">
        <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending || !file}>
          {pending ? "Uploading…" : "Upload"}
        </button>
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
