"use client";

import { useEffect, useRef, useState } from "react";
import { fundHoldingsCSVURL, fundHoldingsExcelURL, fundHoldingsPDFURL } from "@/lib/api/funds";

/**
 * The holdings report, out of the platform and into whatever the reader works
 * in: a PDF to circulate or file, a workbook to carry on working in, a CSV to
 * feed something else.
 *
 * All three are the same report from the same figures, so they cannot
 * disagree; the difference is only what the reader can do with them.
 */

interface ExportFormat {
  key: string;
  label: string;
  detail: string;
  href: string;
}

export function ExportMenu({
  fundID,
  valuationDate,
}: {
  fundID: string;
  /** The valuation the report is as at; the exports take the same one. */
  valuationDate: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Click anywhere else closes the menu.
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const formats: ExportFormat[] = [
    {
      key: "pdf",
      label: "PDF",
      detail: "On the firm's letterhead, as the statement prints",
      href: fundHoldingsPDFURL(fundID, valuationDate),
    },
    {
      key: "xlsx",
      label: "Excel workbook",
      detail: "Figures as numbers, to sum and chart",
      href: fundHoldingsExcelURL(fundID, valuationDate),
    },
    {
      key: "csv",
      label: "CSV",
      detail: "One row per holding, for another system",
      href: fundHoldingsCSVURL(fundID, valuationDate),
    },
  ];

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        className="btn-primary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        Export ▾
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-1 w-[290px] bg-white border border-line rounded-lg shadow-lg overflow-hidden"
        >
          {formats.map((format) => (
            <a
              key={format.key}
              role="menuitem"
              href={format.href}
              // A download rather than a navigation: the report is a file, and
              // the tab the reader came from is the one they go back to.
              download
              className="block px-3 py-2 no-underline hover:bg-[#f6f8fa] border-0 border-b border-line last:border-b-0"
              onClick={() => setOpen(false)}
            >
              <span className="block font-semibold text-[12px]">{format.label}</span>
              <span className="muted block">{format.detail}</span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
