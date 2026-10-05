import Link from "next/link";
import { REPORT_AUDIENCES, type ReportAudience } from "@/lib/reports/profit-report";

/**
 * Switches a report between the detailed internal statement and the brief
 * one that goes out to the client. The choice travels in the URL alongside
 * the report's client scope and period, so the page stays a server render
 * and a link reproduces exactly what the reader is looking at.
 *
 * Left out of print: the paper is whichever version was on screen, and a
 * control the reader cannot press has no business on it.
 */
export function ReportAudienceToggle({
  basePath,
  clientId,
  period,
  active,
}: {
  /** e.g. "/reports/portfolios". */
  basePath: string;
  /** Carried through so switching version does not drop the client scope. */
  clientId?: string;
  /** Carried through for the same reason. */
  period?: string;
  active: ReportAudience;
}) {
  return (
    <div
      className="flex gap-1 rounded-md border border-line bg-bg p-0.5 text-[11px] print:hidden"
      role="group"
      aria-label="Report version"
    >
      {REPORT_AUDIENCES.map((audience) => {
        const query = new URLSearchParams();
        if (clientId) query.set("client", clientId);
        if (period) query.set("period", period);
        query.set("view", audience.value);
        const current = audience.value === active;

        return (
          <Link
            key={audience.value}
            href={`${basePath}?${query.toString()}`}
            aria-current={current ? "true" : undefined}
            title={audience.hint}
            className={`rounded px-2 py-1 no-underline ${
              current ? "bg-white font-medium shadow-sm" : "text-gray-500"
            }`}
          >
            {audience.label}
          </Link>
        );
      })}
    </div>
  );
}
