"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useCurrency } from "@/components/currency/currency-context";
import { formatMoney } from "@/lib/format";
import type { ProfitTrend } from "@/lib/types";

/* ---- Geometry ----------------------------------------------------------
   Drawn in a fixed viewBox and scaled to the card, so the maths below is in
   viewBox units. The left margin holds the axis figures; the right margin
   leaves room for the end label. */
const WIDTH = 640;
const HEIGHT = 220;
const PAD_TOP = 18;
const PAD_RIGHT = 20;
const PAD_BOTTOM = 30;
const MIN_PAD_LEFT = 62;
const GRIDLINES = 4;

/**
 * formatMoney never abbreviates, so a figure like "KSh 2,140,000,000" can
 * run well past the fixed margin a short one would need. SVGs clip anything
 * outside their viewBox, so the margin has to grow with the widest axis
 * label rather than stay fixed, or large months lose their y-axis figures.
 */
function leftPadFor(labels: string[]): number {
  const widest = labels.reduce((max, label) => Math.max(max, label.length), 0);
  return Math.max(MIN_PAD_LEFT, widest * 6.2 + 16);
}

const SERIES = "#0f7a6c";
const GRID = "#e2e8ec";
const INK = "#17263b";
const INK_MUTED = "#718091";
const SURFACE = "#ffffff";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09" → "Sep" and "Sep 2026". */
function monthLabel(period: string): { short: string; long: string } {
  const [year, month] = period.split("-");
  const name = MONTHS[Number(month) - 1] ?? period;
  return { short: name, long: `${name} ${year}` };
}

/**
 * A tick step that lands on round figures: 1, 2, 2.5 or 5 times a power of
 * ten, chosen so the axis carries about GRIDLINES steps.
 */
function niceStep(range: number): number {
  if (range <= 0) return 1;
  const rough = range / GRIDLINES;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const factor = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
  return factor * magnitude;
}

/**
 * Twelve months of profit earned on client assets, as a line over an area
 * wash. The axis, the end label and the tooltip all follow the display
 * currency; the underlying shilling figures are converted for display only.
 *
 * Hover or focus finds the nearest month — a crosshair snaps to it and a
 * tooltip states the figure — and the arrow keys walk the months once the
 * chart has focus. The table below carries every value without either.
 */
export function ProfitTrendChart({ trend }: { trend: ProfitTrend }) {
  const { currency, convert } = useCurrency();
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();

  const points = trend.points;
  const count = points.length;

  const values = points.map((point) => convert(point.amount));
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const step = niceStep(high - low);
  const yMin = Math.floor(low / step) * step;
  const yMax = Math.max(Math.ceil(high / step) * step, yMin + step);

  const ticks: number[] = [];
  for (let value = yMin; value <= yMax + step / 2; value += step) ticks.push(value);
  const tickLabels = ticks.map((tick) => formatMoney(tick, currency));

  const PAD = { top: PAD_TOP, right: PAD_RIGHT, bottom: PAD_BOTTOM, left: leftPadFor(tickLabels) };
  const PLOT_W = WIDTH - PAD.left - PAD.right;
  const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

  const x = (index: number) => PAD.left + (count > 1 ? (index / (count - 1)) * PLOT_W : PLOT_W / 2);
  const y = (value: number) => PAD.top + ((yMax - value) / (yMax - yMin)) * PLOT_H;
  const baseline = y(Math.max(yMin, Math.min(0, yMax)));

  const linePath = values.map((value, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(value)}`).join(" ");
  const areaPath =
    count > 0 ? `${linePath} L${x(count - 1)},${baseline} L${x(0)},${baseline} Z` : "";

  const last = count - 1;
  const lastLabel = count > 0 ? formatMoney(values[last], currency) : "";

  function nearest(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    const index = Math.round(ratio * (count - 1));
    setActive(Math.min(Math.max(index, 0), last));
  }

  function onKeyDown(event: KeyboardEvent<SVGRectElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const current = active ?? last;
      const next = event.key === "ArrowLeft" ? current - 1 : current + 1;
      setActive(Math.min(Math.max(next, 0), last));
    } else if (event.key === "Escape") {
      setActive(null);
    }
  }

  // The tooltip sits to the right of the crosshair, and flips to the left
  // once there is no room for it.
  function buildTooltip(index: number) {
    const label = monthLabel(points[index].period).long;
    const value = formatMoney(values[index], currency);
    const width = Math.max(label.length, value.length) * 6.6 + 24;
    const height = 42;
    const cx = x(index);
    const left = cx + 12 + width > WIDTH - PAD.right ? cx - 12 - width : cx + 12;
    const top = Math.min(Math.max(y(values[index]) - height / 2, PAD.top), PAD.top + PLOT_H - height);
    return { index, label, value, width, height, left, top, cx, cy: y(values[index]) };
  }
  const tooltip = active === null ? null : buildTooltip(active);

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full h-auto block"
        role="group"
        aria-label={`Monthly profit, ${monthLabel(trend.from).long} to ${monthLabel(trend.to).long}`}
        aria-describedby={tableId}
      >
        {/* Gridlines and axis figures */}
        {ticks.map((tick, index) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke={GRID} strokeWidth={1} />
            <text
              x={PAD.left - 8}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={10}
              fill={INK_MUTED}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tickLabels[index]}
            </text>
          </g>
        ))}

        {/* Month labels; the year is stated where it changes */}
        {points.map((point, index) => {
          const { short } = monthLabel(point.period);
          const january = point.period.endsWith("-01") || index === 0;
          return (
            <text
              key={point.period}
              x={x(index)}
              y={HEIGHT - 10}
              textAnchor="middle"
              fontSize={10}
              fill={INK_MUTED}
              fontWeight={january ? 600 : 400}
            >
              {january ? `${short} ${point.period.slice(0, 4)}` : short}
            </text>
          );
        })}

        {/* The series: a wash under a 2px line */}
        {count > 0 ? (
          <>
            <path d={areaPath} fill={SERIES} fillOpacity={0.1} />
            <path d={linePath} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </>
        ) : null}

        {/* End marker and label for the current month */}
        {count > 0 ? (
          <g>
            <circle cx={x(last)} cy={y(values[last])} r={6} fill={SURFACE} />
            <circle cx={x(last)} cy={y(values[last])} r={4} fill={SERIES} />
            {active === null ? (
              <text
                x={x(last) - 10}
                y={y(values[last]) - 10}
                textAnchor="end"
                fontSize={11}
                fontWeight={600}
                fill={INK}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {lastLabel}
              </text>
            ) : null}
          </g>
        ) : null}

        {/* Crosshair, marker and tooltip for the month under the pointer */}
        {tooltip ? (
          <g aria-hidden>
            <line x1={tooltip.cx} x2={tooltip.cx} y1={PAD.top} y2={PAD.top + PLOT_H} stroke={INK_MUTED} strokeWidth={1} />
            <circle cx={tooltip.cx} cy={tooltip.cy} r={6} fill={SURFACE} />
            <circle cx={tooltip.cx} cy={tooltip.cy} r={4} fill={SERIES} />
            <rect
              x={tooltip.left}
              y={tooltip.top}
              width={tooltip.width}
              height={tooltip.height}
              rx={6}
              fill={SURFACE}
              stroke={GRID}
              strokeWidth={1}
            />
            <line
              x1={tooltip.left + 10}
              x2={tooltip.left + 20}
              y1={tooltip.top + 27}
              y2={tooltip.top + 27}
              stroke={SERIES}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <text x={tooltip.left + 10} y={tooltip.top + 16} fontSize={10} fill={INK_MUTED}>
              {tooltip.label}
            </text>
            <text
              x={tooltip.left + 26}
              y={tooltip.top + 31}
              fontSize={12}
              fontWeight={700}
              fill={INK}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {tooltip.value}
            </text>
          </g>
        ) : null}

        {/* Hit area: the whole plot, so the reader aims at a month, not a line */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={PLOT_W}
          height={PLOT_H}
          fill="transparent"
          tabIndex={0}
          aria-label="Move along the months with the arrow keys"
          onPointerMove={nearest}
          onPointerDown={nearest}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((current) => current ?? last)}
          onBlur={() => setActive(null)}
          onKeyDown={onKeyDown}
          style={{ outline: "none", cursor: "crosshair" }}
        />
      </svg>

      <details className="mt-2">
        <summary className="muted cursor-pointer select-none">View as table</summary>
        <div className="overflow-x-auto mt-2">
          <table className="table" id={tableId}>
            <thead>
              <tr>
                <th>Month</th>
                <th className="text-right">Profit</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point, index) => (
                <tr key={point.period}>
                  <td>{monthLabel(point.period).long}</td>
                  <td className="text-right tabular-nums">{formatMoney(values[index], currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
