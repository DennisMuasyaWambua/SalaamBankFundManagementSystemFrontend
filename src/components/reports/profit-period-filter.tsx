import Link from "next/link";
import { PROFIT_PERIODS } from "@/lib/reports/profit-report";
import type { ProfitPeriodName } from "@/lib/types";

/**
 * Switches the profit report between monthly, quarterly, semi-annual and
 * annual. The period travels in the URL alongside the report's own client
 * scope, so the page stays a server render and the view a reader is looking
 * at is the one a link to it reproduces.
 *
 * It is left out of print: the paper carries the period in the table itself.
 */
export function ProfitPeriodFilter({
  basePath,
  clientId,
  view,
  active,
}: {
  /** e.g. "/reports/portfolios". */
  basePath: string;
  /** Carried through so switching period does not drop the client scope. */
  clientId?: string;
  /** Carried through so switching period does not drop the internal/client view. */
  view?: string;
  active: ProfitPeriodName;
}) {
  return (
    <div
      className="flex gap-1 rounded-md border border-line bg-bg p-0.5 text-[11px] print:hidden"
      role="group"
      aria-label="Profit period"
    >
      {PROFIT_PERIODS.map((period) => {
        const query = new URLSearchParams();
        if (clientId) query.set("client", clientId);
        if (view) query.set("view", view);
        query.set("period", period.value);
        const current = period.value === active;

        return (
          <Link
            key={period.value}
            href={`${basePath}?${query.toString()}`}
            aria-current={current ? "true" : undefined}
            className={`rounded px-2 py-1 no-underline ${
              current ? "bg-white font-medium shadow-sm" : "text-gray-500"
            }`}
          >
            {period.label}
          </Link>
        );
      })}
    </div>
  );
}
