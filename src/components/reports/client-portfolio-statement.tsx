import { Card } from "@/components/ui/card";
import type { ClientStatementData } from "@/lib/reports/client-statement";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const pct = (n: number) => `${n.toFixed(2)}%`;
const pretty = (s: string) =>
  (s || "—")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const BAND = "bg-[#dbe9f5]";
const PRINT_COLOR = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as const;

/** Fixed, realistic colours per asset class, with a fallback set for anything new. */
const CLASS_COLORS: Array<[RegExp, string]> = [
  [/sukuk/i, "#1E8E5A"], // green
  [/unit trust|fund/i, "#1F3A6E"], // navy
  [/cash|money market|uninvested/i, "#E0A72B"], // amber
  [/property|real estate/i, "#C0392B"], // red
  [/wakala|fixed deposit|deposit/i, "#2A9D8F"], // teal
  [/equit|share|stock/i, "#7B4FA3"], // purple
  [/bond|treasury/i, "#5B8DB8"], // blue
];
const FALLBACK = ["#8E6C4A", "#D97B3A", "#9AA5B1", "#4F6D7A", "#B5838D"];

function colorFor(label: string, index: number): string {
  for (const [pattern, color] of CLASS_COLORS) {
    if (pattern.test(label)) return color;
  }
  return FALLBACK[index % FALLBACK.length];
}

/** A plain SVG pie. SVG fills print reliably, unlike animated chart components. */
function Pie({ slices, size = 170 }: { slices: Array<{ value: number; color: string }>; size?: number }) {
  const parts = slices.filter((s) => s.value > 0);
  const total = parts.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return null;

  const r = size / 2;
  const point = (angle: number): [number, number] => {
    const rad = ((angle - 90) * Math.PI) / 180;
    return [r + r * Math.cos(rad), r + r * Math.sin(rad)];
  };

  if (parts.length === 1) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={PRINT_COLOR}>
        <circle cx={r} cy={r} r={r} fill={parts[0].color} />
      </svg>
    );
  }

  let start = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={PRINT_COLOR}>
      {parts.map((slice, index) => {
        const sweep = (slice.value / total) * 360;
        const end = start + sweep;
        const [x1, y1] = point(start);
        const [x2, y2] = point(end);
        const d = `M ${r} ${r} L ${x1} ${y1} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
        start = end;
        return <path key={index} d={d} fill={slice.color} stroke="#fff" strokeWidth={1} />;
      })}
    </svg>
  );
}

export function ClientPortfolioStatement({ data }: { data: ClientStatementData }) {
  const allocated = data.portfolios.reduce((sum, b) => sum + b.total, 0);
  const slices = data.slices.map((slice, index) => ({ ...slice, color: colorFor(slice.label, index) }));

  return (
    <>
      <div className={`mt-3.5 rounded-md px-3 py-2 text-[13px] font-semibold ${BAND}`} style={PRINT_COLOR}>
        Client Name: {data.clientName}
        <span className="ml-3 font-normal">Currency: Kenyan Shillings</span>
      </div>

      <Card title="Client details" className="mt-3.5 break-inside-avoid">
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-4">
          {data.details.map((item) => (
            <div key={item.label}>
              <div className="label">{item.label}</div>
              <div className="font-medium break-words">{item.value}</div>
            </div>
          ))}
        </div>
      </Card>

      {data.duplicatesHidden > 0 ? (
        <p className="muted mt-2 print:hidden">
          {data.duplicatesHidden} identical duplicate portfolio record
          {data.duplicatesHidden === 1 ? "" : "s"} omitted from this statement.
        </p>
      ) : null}

      {data.portfolios.length === 0 ? (
        <Card title="Portfolios" className="mt-3.5">
          <p className="muted">This client has no portfolios yet.</p>
        </Card>
      ) : (
        <>
          <div className="mt-3.5 break-inside-avoid rounded-md border border-line bg-white">
            <div className={`rounded-t-md px-3 py-2 text-[12px] font-semibold ${BAND}`} style={PRINT_COLOR}>
              Portfolios ({data.portfolios.length})
            </div>
            <div className="p-3">
              <table className="table">
                <thead>
                  <tr>
                    <th>Portfolio</th>
                    <th>Mandate</th>
                    <th>Status</th>
                    <th className="text-right">Placed (KSh)</th>
                    <th className="text-right">Allocated (KSh)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.portfolios.map(({ portfolio, total }) => (
                    <tr key={portfolio.id}>
                      <td>{portfolio.name}</td>
                      <td>{portfolio.mandate_type || "—"}</td>
                      <td>{pretty(String(portfolio.status ?? ""))}</td>
                      <td className="text-right">{fmt(portfolio.placement_amount ?? 0)}</td>
                      <td className="text-right">{fmt(total)}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td colSpan={3}>Total for {data.clientName}</td>
                    <td className="text-right">{fmt(data.placed)}</td>
                    <td className="text-right">{fmt(allocated)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-3.5 break-inside-avoid rounded-md border border-line bg-white">
            <div className={`rounded-t-md px-3 py-2 text-[12px] font-semibold ${BAND}`} style={PRINT_COLOR}>
              Holdings by asset class
            </div>
            <div className="p-3">
              {slices.length ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Asset class</th>
                      <th className="text-right">Market value (KSh)</th>
                      <th className="text-right">% of total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slices.map((slice) => (
                      <tr key={slice.label}>
                        <td>
                          <span
                            className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                            style={{ backgroundColor: slice.color, ...PRINT_COLOR }}
                          />
                          {slice.label}
                        </td>
                        <td className="text-right">{fmt(slice.value)}</td>
                        <td className="text-right">
                          {data.total > 0 ? pct((slice.value / data.total) * 100) : "—"}
                        </td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td>Total for {data.clientName}</td>
                      <td className="text-right">{fmt(data.total)}</td>
                      <td className="text-right">100.00%</td>
                    </tr>
                    <tr className="font-semibold">
                      <td>TOTAL ASSETS</td>
                      <td className="text-right">{fmt(data.total)}</td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              ) : (
                <p className="muted">No allocation recorded for this client's portfolios yet.</p>
              )}
            </div>
          </div>

          {slices.length ? (
            <Card title="Asset allocation by asset class" className="mt-3.5 break-inside-avoid">
              <div className="flex flex-wrap items-center justify-center gap-8">
                <Pie slices={slices} />
                <ul className="min-w-[220px] space-y-1.5 text-[12px]">
                  {slices.map((slice) => (
                    <li key={slice.label} className="flex items-center justify-between gap-6">
                      <span className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: slice.color, ...PRINT_COLOR }}
                        />
                        {slice.label}
                      </span>
                      <span className="font-medium">
                        {data.total > 0 ? pct((slice.value / data.total) * 100) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          ) : null}
        </>
      )}
    </>
  );
}