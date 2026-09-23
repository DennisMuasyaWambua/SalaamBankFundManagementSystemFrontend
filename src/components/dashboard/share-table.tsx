import type { ReactNode } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { formatPercent } from "@/lib/format";

export interface ShareRow {
  key: string;
  label: ReactNode;
  /** Colour of the donut segment this row describes, if it has one. */
  swatch?: string;
  /** A secondary note under the label, e.g. how many portfolios. */
  detail?: ReactNode;
  /** In shillings; rendered in the display currency. */
  amount: number;
  /** Share of the total, 0–100. */
  percent: number;
  /** For a row that is a remainder or a gap rather than a holding. */
  muted?: boolean;
}

/**
 * One line per holding with its amount and share of the whole — the table
 * behind the dashboard's allocation and custodian cards. The amount column
 * follows the display currency; the share does not change with it.
 */
export function ShareTable({
  rows,
  labelHeader,
  total,
  empty,
}: {
  rows: ShareRow[];
  labelHeader: string;
  /** A closing line, usually the total AUM the shares are taken against. */
  total?: { label: string; amount: number };
  empty: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>{labelHeader}</th>
            <th className="text-right">Amount</th>
            <th className="text-right">% of AUM</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={3} className="py-6 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.key} className={row.muted ? "text-muted" : ""}>
                <td>
                  <span className="flex items-start gap-2">
                    {row.swatch ? (
                      <i
                        aria-hidden
                        className="inline-block w-2.5 h-2.5 rounded-sm shrink-0 mt-[3px]"
                        style={{ background: row.swatch }}
                      />
                    ) : null}
                    <span>
                      <span className="block">{row.label}</span>
                      {row.detail ? <span className="muted block">{row.detail}</span> : null}
                    </span>
                  </span>
                </td>
                <td className="text-right tabular-nums whitespace-nowrap">
                  <Money kes={row.amount} />
                </td>
                <td className="text-right tabular-nums">{formatPercent(row.percent)}</td>
              </tr>
            ))
          )}
        </tbody>
        {total && rows.length > 0 ? (
          <tfoot>
            <tr className="font-semibold">
              <td className="border-b-0">{total.label}</td>
              <td className="text-right tabular-nums whitespace-nowrap border-b-0">
                <Money kes={total.amount} />
              </td>
              <td className="text-right tabular-nums border-b-0">{formatPercent(100)}</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
