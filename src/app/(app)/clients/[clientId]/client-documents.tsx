"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDropZone, queueFile, type QueuedFile } from "@/components/ui/file-drop";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill, type PillTone } from "@/components/ui/pill";
import {
  deleteKycDocument,
  updateKycDocument,
  uploadKycDocument,
  verifyDocument,
} from "@/lib/api/clients";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import type { ClientType, KycDocumentChecklist, KycDocumentType } from "@/lib/types";
import { FILE_A_COPY_ANCHOR } from "./kyc-panel";

/**
 * The Part D documents checklist on a client's page: every copy on file with
 * a preview, a download, its expiry and verification, and a way to file more
 * copies after onboarding. A PDF or image previews in a frame; anything else
 * is offered as a download.
 */

const CHECKLIST: Record<"INDIVIDUAL" | "CORPORATE", KycDocumentType[]> = {
  INDIVIDUAL: ["KRA PIN Certificate", "National ID / Passport", "Other"],
  CORPORATE: ["KRA PIN Certificate", "CR12", "Director / Beneficial Owner ID", "Other"],
};

const EXPIRES: Partial<Record<KycDocumentType, true>> = {
  "National ID / Passport": true,
  CR12: true,
  "Director / Beneficial Owner ID": true,
};

function expiryState(item: KycDocumentChecklist): { tone: PillTone; label: string } | null {
  if (!item.expires_at) return null;
  const expiry = new Date(item.expires_at);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((expiry.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return { tone: "red", label: `Expired ${formatDate(item.expires_at)}` };
  if (days <= 30) return { tone: "amber", label: `Expires in ${days} day${days === 1 ? "" : "s"}` };
  return { tone: "grey", label: `Expires ${formatDate(item.expires_at)}` };
}

function previewable(item: KycDocumentChecklist): "pdf" | "image" | null {
  const type = item.document?.content_type ?? "";
  if (type === "application/pdf") return "pdf";
  if (type.startsWith("image/")) return "image";
  return null;
}

export function ClientDocuments({
  clientId,
  clientType,
  documents,
}: {
  clientId: string;
  clientType: ClientType | string;
  documents: KycDocumentChecklist[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.clientsWrite);
  const canVerify = can(PERMISSIONS.clientsVerifyKYC);
  const [open, setOpen] = useState<string | null>(null);

  const types = CHECKLIST[clientType === "INDIVIDUAL" ? "INDIVIDUAL" : "CORPORATE"];

  return (
    <div>
      {documents.length === 0 ? (
        <p className="muted mt-0">Nothing on file yet.</p>
      ) : (
        <ul className="list-none m-0 p-0 divide-y divide-line border border-line rounded-lg">
          {documents.map((item) => (
            <DocumentRow
              key={item.checklist_id}
              clientId={clientId}
              item={item}
              canWrite={canWrite}
              canVerify={canVerify}
              previewing={open === item.checklist_id}
              onPreview={() => setOpen(open === item.checklist_id ? null : item.checklist_id)}
              onChanged={() => router.refresh()}
            />
          ))}
        </ul>
      )}

      {canWrite ? (
        <UploadForm clientId={clientId} types={types} onUploaded={() => router.refresh()} />
      ) : (
        <p className="muted mt-4 mb-0">
          Filing a copy needs the {PERMISSIONS.clientsWrite} permission.
        </p>
      )}
    </div>
  );
}

function DocumentRow({
  clientId,
  item,
  canWrite,
  canVerify,
  previewing,
  onPreview,
  onChanged,
}: {
  clientId: string;
  item: KycDocumentChecklist;
  canWrite: boolean;
  canVerify: boolean;
  previewing: boolean;
  onPreview: () => void;
  onChanged: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [editingExpiry, setEditingExpiry] = useState(false);
  const [expiry, setExpiry] = useState(item.expires_at ?? "");

  const kind = previewable(item);
  const previewUrl = APP_ROUTES.proxy(
    BACKEND_ROUTES.clients.documentPreview(clientId, item.checklist_id),
  );
  const downloadUrl = APP_ROUTES.proxy(
    BACKEND_ROUTES.clients.documentDownload(clientId, item.checklist_id),
  );
  const expiryState_ = expiryState(item);

  async function run(action: () => Promise<unknown>, failure: string) {
    setError(null);
    setPending(true);
    try {
      await action();
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : failure);
    } finally {
      setPending(false);
      setConfirming(false);
    }
  }

  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Pill tone="blue">{item.document_type}</Pill>
            {item.description ? <span className="font-semibold">{item.description}</span> : null}
            {item.document ? (
              <a
                className="no-underline hover:underline truncate"
                href={downloadUrl}
                title={`SHA-256 ${item.document.sha256}`}
              >
                {item.document.file_name}
              </a>
            ) : item.document_url ? (
              <a
                className="no-underline hover:underline truncate"
                href={item.document_url}
                target="_blank"
                rel="noreferrer"
              >
                Copy held elsewhere ↗
              </a>
            ) : (
              <span className="muted">No copy</span>
            )}
            {item.is_verified ? (
              <Pill tone="green">Verified</Pill>
            ) : (
              <Pill tone="amber">Unverified</Pill>
            )}
            {expiryState_ ? <Pill tone={expiryState_.tone}>{expiryState_.label}</Pill> : null}
          </div>
          <div className="muted mt-0.5">
            {item.document
              ? `${item.document.uploaded_by_name} · ${formatDate(item.document.created_at)}`
              : null}
            {item.verified_at ? <> · verified {formatDate(item.verified_at)}</> : null}
          </div>
          {error ? <div className="text-[10px] text-negative mt-1">{error}</div> : null}
        </div>

        <div className="flex gap-1.5 shrink-0 flex-wrap justify-end">
          {kind ? (
            <button type="button" className="btn-secondary" onClick={onPreview}>
              {previewing ? "Hide preview" : "Preview"}
            </button>
          ) : null}
          {item.document ? (
            <a className="btn-secondary no-underline" href={downloadUrl}>
              Download
            </a>
          ) : null}
          {canWrite ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditingExpiry((v) => !v)}
            >
              Expiry
            </button>
          ) : null}
          {canVerify && !item.is_verified ? (
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={() =>
                run(() => verifyDocument(clientId, item.checklist_id), "Could not verify")
              }
            >
              Verify
            </button>
          ) : null}
          {canWrite && !item.is_verified ? (
            confirming ? (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={pending}
                  onClick={() => setConfirming(false)}
                >
                  Keep
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={pending}
                  onClick={() =>
                    run(() => deleteKycDocument(clientId, item.checklist_id), "Could not remove")
                  }
                >
                  {pending ? "Removing…" : "Remove"}
                </button>
              </>
            ) : (
              <button type="button" className="btn-secondary" onClick={() => setConfirming(true)}>
                Remove
              </button>
            )
          ) : null}
        </div>
      </div>

      {editingExpiry ? (
        <div className="flex items-end gap-2 mt-2">
          <Field label="Expires on" hint="Leave blank for a document that does not expire.">
            <Input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} />
          </Field>
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateKycDocument(clientId, item.checklist_id, {
                    expires_at: expiry || "none",
                  }).then(() => setEditingExpiry(false)),
                "Could not save the expiry",
              )
            }
          >
            Save
          </button>
        </div>
      ) : null}

      {previewing && kind ? (
        <div className="mt-2 border border-line rounded-md overflow-hidden bg-[#f6f7f8]">
          {kind === "pdf" ? (
            <iframe
              title={item.document?.file_name}
              src={previewUrl}
              className="w-full h-[70vh] border-0"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- served by our own proxy, unknown dimensions
            <img
              src={previewUrl}
              alt={item.document?.file_name ?? "Document"}
              className="max-h-[70vh] mx-auto block"
            />
          )}
        </div>
      ) : null}
    </li>
  );
}

function UploadForm({
  clientId,
  types,
  onUploaded,
}: {
  clientId: string;
  types: KycDocumentType[];
  onUploaded: () => void;
}) {
  const [type, setType] = useState<KycDocumentType>(types[0]);
  const [description, setDescription] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const needsDescription = type === "Other" || type === "Director / Beneficial Owner ID";

  async function onSubmit() {
    setError(null);
    if (files.length === 0) return setError("Drop or choose a file to upload");
    if (needsDescription && !description.trim()) {
      return setError(
        type === "Other" ? "Say what the document is" : "Name the director the ID belongs to",
      );
    }
    setPending(true);
    let failures = 0;
    for (const item of files) {
      if (item.status === "uploaded") continue;
      setFiles((current) =>
        current.map((f) => (f.id === item.id ? { ...f, status: "uploading" } : f)),
      );
      try {
        await uploadKycDocument(clientId, item.file, {
          document_type: type,
          description: description.trim() || undefined,
          expires_at: EXPIRES[type] ? expiresAt || undefined : undefined,
        });
        setFiles((current) =>
          current.map((f) => (f.id === item.id ? { ...f, status: "uploaded" } : f)),
        );
      } catch (cause) {
        failures += 1;
        setFiles((current) =>
          current.map((f) =>
            f.id === item.id
              ? {
                  ...f,
                  status: "failed",
                  error: cause instanceof ApiError ? cause.message : "Upload failed",
                }
              : f,
          ),
        );
      }
    }
    setPending(false);
    if (failures === 0) {
      setFiles([]);
      setDescription("");
      setExpiresAt("");
      onUploaded();
    } else {
      setError(`${failures} ${failures === 1 ? "file" : "files"} could not be uploaded`);
      onUploaded();
    }
  }

  return (
    <div className="mt-4 border-t border-line pt-4 scroll-mt-4" id={FILE_A_COPY_ANCHOR}>
      <h4 className="m-0 mb-2 text-[13px] font-semibold">File a copy</h4>
      <FormGrid>
        <Field label="Document">
          <Select value={type} onChange={(event) => setType(event.target.value as KycDocumentType)}>
            {types.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        {needsDescription ? (
          <Field label={type === "Other" ? "What is it?" : "Director / beneficial owner"}>
            <Input value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
        ) : null}
        {EXPIRES[type] ? (
          <Field label="Expires on" hint="So monitoring can flag it before it lapses.">
            <Input
              type="date"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <FileDropZone
            label="Copy"
            files={files}
            onFiles={(picked) => setFiles((current) => [...current, ...picked.map(queueFile)])}
            onRemove={(id) => setFiles((current) => current.filter((f) => f.id !== id))}
            disabled={pending}
          />
        </div>
      </FormGrid>
      <FormError message={error} />
      <div className="flex justify-end mt-2">
        <button
          type="button"
          className="btn-primary"
          onClick={onSubmit}
          disabled={pending || files.length === 0}
        >
          {pending ? "Uploading…" : "Upload"}
        </button>
      </div>
    </div>
  );
}
