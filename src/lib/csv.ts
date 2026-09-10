/**
 * Client-side CSV export for a table already rendered from loaded data.
 *
 * Panels whose figures come from a report endpoint link to that endpoint
 * instead (see ReportLink) so the export is the service's own; this covers the
 * panels that have no server-side report behind them.
 */

export function downloadCsv(
  filename: string,
  header: string[],
  rows: Array<Array<string | number>>,
): void {
  const lines = [header, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
  const blob = new Blob(["﻿", lines], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function quote(value: string | number): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}
