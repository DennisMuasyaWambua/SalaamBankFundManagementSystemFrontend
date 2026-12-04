"use client";

import { useEffect, type ReactNode } from "react";

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "default",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /**
   * "wide" for a form built around a table the reader scans across; "full"
   * for one keyed across as many columns as a custodian statement prints.
   */
  size?: "default" | "wide" | "full";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(4,25,24,.5)] p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`${size === "full" ? "w-[98vw]" : size === "wide" ? "w-[1180px]" : "w-[680px]"} max-w-full max-h-[90vh] overflow-auto bg-white rounded-xl p-6 text-left`}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="mt-0 mb-1 text-lg font-semibold">{title}</h2>
            {description ? <p className="muted m-0">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="border-0 bg-transparent text-xl cursor-pointer leading-none text-muted"
          >
            ×
          </button>
        </div>
        <div className="mt-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 mt-5">{footer}</div> : null}
      </div>
    </div>
  );
}
