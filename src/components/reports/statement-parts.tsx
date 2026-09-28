import { Fragment } from "react";
import type { ReactNode } from "react";

export type Rec = Record<string, unknown>;

export const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

export function str(rec: Rec | null | undefined, keys: string[]): string {
  if (!rec) return "";
  for (const key of keys) {
    const v = rec[key];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
}

export function num(rec: Rec | null | undefined, keys: string[]): number | null {
  if (!rec) return null;
  for (const key of keys) {
    const v = rec[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v.replace(/,/g, ""));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

/** Accepts a bare array or a common wrapper such as { data: [...] }. */
export function toList(data: unknown): Rec[] {
  if (Array.isArray(data)) return data.filter(isRec);
  if (isRec(data)) {
    for (const key of ["data", "items", "results", "rows", "monitor", "clients", "funds", "alerts", "documents"]) {
      const value = data[key];
      if (Array.isArray(value)) return value.filter(isRec);
    }
  }
  return [];
}

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pct = (n: number) => `${n.toFixed(2)}%`;
export const pretty = (s: string) =>
  (s || "—")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
export const labelOf = (key: string) => key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const PRINT_COLOR = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as const;

/** Fixed, realistic colours per asset class, with a fallback set for anything new. */
const CLASS_COLORS: Array<[RegExp, string]> = [
  [/sukuk/i, "#1E8E5A"],
  [/unit trust|fund/i, "#1F3A6E"],
  [/cash|money market|uninvested/i, "#E0A72B"],
  [/property|real estate/i, "#C0392B"],
  [/wakala|fixed deposit|deposit/i, "#2A9D8F"],
  [/equit|share|stock/i, "#7B4FA3"],
  [/bond|treasury/i, "#5B8DB8"],
];
const FALLBACK = ["#8E6C4A", "#D97B3A", "#9AA5B1", "#4F6D7A", "#B5838D"];

export function colorFor(label: string, index: number): string {
  for (const [pattern, color] of CLASS_COLORS) if (pattern.test(label)) return color;
  return FALLBACK[index % FALLBACK.length];
}

/** A plain SVG pie. SVG fills print reliably. */
export function Pie({ slices, size = 170 }: { slices: Array<{ value: number; color: string }>; size?: number }) {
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

/** A blue-banded block, like the portfolio blocks in the custodian report. */
export function Section({
  title,
  sub,
  children,
  avoidBreak = false,
}: {
  title: ReactNode;
  sub?: ReactNode;
  children: ReactNode;
  avoidBreak?: boolean;
}) {
  return (
    <div className={`mt-3.5 rounded-md border border-line bg-white ${avoidBreak ? "break-inside-avoid" : ""}`}>
      <div className="rounded-t-md bg-[#dbe9f5] px-3 py-2 text-[12px]" style={PRINT_COLOR}>
        <div className="font-semibold">{title}</div>
        {sub ? <div>{sub}</div> : null}
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

export function Band({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-md bg-[#dbe9f5] px-3 py-2 text-[13px] font-semibold ${className}`}
      style={PRINT_COLOR}
    >
      {children}
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-line bg-white p-3">
      <div className="label">{label}</div>
      <div className="mt-1 text-[18px] font-semibold">{value}</div>
    </div>
  );
}

// ---- Tables that build their own columns from whatever fields exist ------

export interface Column {
  key: string;
  label: string;
  kind: "text" | "number" | "percent" | "date";
  scale: number;
}

const HIDE = /(^id$|_id$|uuid|password|token|hash|created_by|updated_by)/i;
const PERCENTY = /(pct|percent|completeness|completion|progress|score)/i;
const DATEY = /(_at$|_date$|^date$|expiry|expires|maturity|due)/i;
const NAMEY = /name/i;
const SHOUTY = /^[A-Z][A-Z0-9_ ]{3,}$/;

export function dynamicColumns(rows: Rec[], max = 8): Column[] {
  const sample = rows.slice(0, 50);
  const keys: string[] = [];
  for (const row of sample) for (const key of Object.keys(row)) if (!keys.includes(key)) keys.push(key);

  const usable = keys.filter(
    (key) =>
      !HIDE.test(key) &&
      sample.some((row) => {
        const v = row[key];
        return v !== null && v !== undefined && v !== "" && typeof v !== "object";
      }),
  );
  usable.sort((a, b) => Number(NAMEY.test(b)) - Number(NAMEY.test(a)));

  return usable.slice(0, max).map((key): Column => {
    const first = sample.map((r) => r[key]).find((v) => v !== null && v !== undefined && v !== "");
    let kind: Column["kind"] = "text";
    let scale = 1;
    if (typeof first === "number") {
      kind = PERCENTY.test(key) ? "percent" : "number";
      if (kind === "percent") {
        const top = Math.max(...sample.map((r) => (typeof r[key] === "number" ? (r[key] as number) : 0)));
        scale = top <= 1 ? 100 : 1;
      }
    } else if (typeof first === "string" && (DATEY.test(key) || /^\d{4}-\d{2}-\d{2}/.test(first))) {
      kind = "date";
    }
    return { key, label: labelOf(key), kind, scale };
  });
}

export function cellText(row: Rec, col: Column): string {
  const v = row[col.key];
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") {
    return col.kind === "percent" ? pct(v * col.scale) : fmt(v, Number.isInteger(v) ? 0 : 2);
  }
  if (typeof v === "string") {
    if (col.kind === "date" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    if (SHOUTY.test(v)) return pretty(v);
    return v;
  }
  return "—";
}

export function DynamicTable({
  rows,
  columns,
  empty = "No records.",
}: {
  rows: Rec[];
  columns?: Column[];
  empty?: string;
}) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  const cols = columns ?? dynamicColumns(rows);
  if (!cols.length) return <p className="muted">{empty}</p>;
  const right = (c: Column) => (c.kind === "number" || c.kind === "percent" ? "text-right" : "");
  return (
    <table className="table">
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c.key} className={right(c)}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {cols.map((c) => (
              <td key={c.key} className={right(c)}>
                {cellText(row, c)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Scalar fields of a record as label/value pairs. */
export function KeyValues({ rec, skip = [] }: { rec: Rec; skip?: string[] }) {
  const entries = Object.entries(rec).filter(
    ([k, v]) => !HIDE.test(k) && !skip.includes(k) && v !== null && v !== undefined && v !== "" && typeof v !== "object",
  );
  if (!entries.length) return null;
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-4">
      {entries.map(([k, v]) => (
        <div key={k}>
          <div className="label">{labelOf(k)}</div>
          <div className="font-medium break-words">
            {typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "string" && SHOUTY.test(v) ? pretty(v) : String(v)}
          </div>
        </div>
      ))}
    </div>
  );
}

export { Fragment };