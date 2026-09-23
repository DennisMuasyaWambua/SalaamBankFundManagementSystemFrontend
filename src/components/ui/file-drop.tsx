"use client";

import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { Pill, type PillTone } from "@/components/ui/pill";

/** What the document store accepts; mirrors the service allowlist. */
export const DOCUMENT_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg";
export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;

export type UploadStatus = "queued" | "uploading" | "uploaded" | "failed";

/** A file waiting on, or back from, the document store. */
export interface QueuedFile {
  id: string;
  file: File;
  status: UploadStatus;
  error?: string;
}

const STATUS_TONES: Record<UploadStatus, { tone: PillTone; label: string }> = {
  queued: { tone: "grey", label: "Ready" },
  uploading: { tone: "blue", label: "Uploading…" },
  uploaded: { tone: "green", label: "Uploaded" },
  failed: { tone: "red", label: "Failed" },
};

let nextId = 0;
export function queueFile(file: File): QueuedFile {
  nextId += 1;
  const tooBig = file.size > DOCUMENT_MAX_BYTES;
  return {
    id: `f${nextId}-${Date.now()}`,
    file,
    status: tooBig ? "failed" : "queued",
    error: tooBig ? "Over 20 MB" : undefined,
  };
}

/**
 * A drop target for one slot of a documents checklist: drag files onto it or
 * click to browse, and the files queue underneath with their upload status.
 * The zone owns no upload logic — the form decides when to send what.
 */
export function FileDropZone({
  label,
  hint,
  files,
  onFiles,
  onRemove,
  descriptions,
  onDescribe,
  expiries,
  onExpire,
  multiple = true,
  disabled = false,
}: {
  label: string;
  hint?: string;
  files: QueuedFile[];
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  /** When given, each queued file gets a description input, keyed by file id. */
  descriptions?: Record<string, string>;
  onDescribe?: (id: string, description: string) => void;
  /** When given, each queued file gets an expiry date input, keyed by file id. */
  expiries?: Record<string, string>;
  onExpire?: (id: string, date: string) => void;
  multiple?: boolean;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  function take(list: FileList | null) {
    if (!list || list.length === 0) return;
    onFiles(multiple ? Array.from(list) : [list[0]]);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (!disabled) take(event.dataTransfer.files);
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!disabled) input.current?.click();
    }
  }

  const zoneClass = [
    "border border-dashed rounded-md px-3 py-3 text-center text-[11px] select-none",
    over ? "border-[var(--color-gold)] bg-[#fbf5ec]" : "border-[var(--color-line)] bg-white",
    disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:border-[var(--color-gold)]",
  ].join(" ");

  return (
    <div>
      <span className="field-label">{label}</span>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={`${label}: drop files here or click to browse`}
        className={zoneClass}
        onClick={() => !disabled && input.current?.click()}
        onKeyDown={onKey}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <strong>Drop {multiple ? "files" : "a file"} here</strong> or click to browse
        <div className="muted mt-0.5">
          {hint ?? "PDF, Word, Excel, PNG or JPEG, up to 20 MB each."}
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={DOCUMENT_ACCEPT}
          multiple={multiple}
          disabled={disabled}
          onChange={(event) => {
            take(event.target.files);
            event.target.value = ""; // so the same file can be picked again after removal
          }}
        />
      </div>

      {files.length > 0 ? (
        <ul className="list-none m-0 mt-1.5 p-0 space-y-1">
          {files.map((item) => {
            const status = STATUS_TONES[item.status];
            return (
              <li
                key={item.id}
                className="flex items-center gap-2 text-[11px] border border-[var(--color-line)] rounded-md px-2 py-1.5"
              >
                <span className="truncate font-semibold" title={item.file.name}>
                  {item.file.name}
                </span>
                <span className="muted shrink-0">{formatBytes(item.file.size)}</span>
                {onDescribe ? (
                  <input
                    className="input !py-1 !px-2 text-[11px] min-w-0 flex-1"
                    placeholder="What is this document?"
                    value={descriptions?.[item.id] ?? ""}
                    disabled={disabled || item.status === "uploaded"}
                    onChange={(event) => onDescribe(item.id, event.target.value)}
                  />
                ) : (
                  <span className="flex-1" />
                )}
                {onExpire ? (
                  <label className="flex items-center gap-1 shrink-0 muted">
                    Expires
                    <input
                      type="date"
                      className="input !py-1 !px-2 text-[11px] !w-auto"
                      value={expiries?.[item.id] ?? ""}
                      disabled={disabled || item.status === "uploaded"}
                      onChange={(event) => onExpire(item.id, event.target.value)}
                    />
                  </label>
                ) : null}
                <span className="shrink-0" title={item.error}>
                  <Pill tone={status.tone}>
                    {item.error ? `${status.label} — ${item.error}` : status.label}
                  </Pill>
                </span>
                {item.status !== "uploaded" && item.status !== "uploading" ? (
                  <button
                    type="button"
                    className="border-0 bg-transparent text-muted cursor-pointer text-[11px] shrink-0"
                    disabled={disabled}
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
