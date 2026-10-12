"use client";

import type { ReactNode } from "react";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { Pill, StatusPill } from "@/components/ui/pill";
import { formatDate, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import type { SukukOrderDetail } from "@/lib/types";

/**
 * The pricing sheet behind one sukuk order, laid out the way the prototype
 * shows it: price & value, the accrued profit that bridges clean and dirty,
 * and the coupon profile the holding earns going forward.
 */
export function SukukOrderDetailView({ detail }: { detail: SukukOrderDetail }) {
  const b = detail.breakdown;
  const ccy = detail.currency;
  const dirtyQuoted = b.pricing_basis === "Dirty Price";
  const sideWord = detail.side.toUpperCase() === "SELL" ? "sale" : "purchase";
  const paidOrReceived = detail.side.toUpperCase() === "SELL" ? "Received" : "Paid";

  return (
    <>
      {b.warnings && b.warnings.length ? (
        <div className="mb-3.5 flex flex-col gap-2">
          {b.warnings.map((warning, i) => (
            <p
              key={i}
              className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 m-0"
            >
              ⚠ {warning}
            </p>
          ))}
        </div>
      ) : null}

      <Grid cols={4}>
        <KpiCard label="Face value" value={formatMoney(detail.face_value, ccy)} />
        <KpiCard
          label="Clean value"
          value={formatMoney(b.clean_value, ccy)}
          hint={`${formatPercent(b.clean_price_pct, 3)} of nominal`}
        />
        <KpiCard
          label={`Dirty (settlement) amount ${paidOrReceived.toLowerCase()}`}
          value={formatMoney(b.dirty_amount, ccy)}
          hint={`${formatPercent(b.dirty_price_pct, 3)} of nominal`}
        />
        <KpiCard label="Coupon rate" value={formatPercent(detail.coupon_rate_pct, 2)} />
      </Grid>

      <Card className="mt-3.5" title="Identity">
        <Grid cols={4}>
          <Field label="Issuer" value={detail.issuer || "—"} />
          <Field label="ISIN" value={detail.isin} />
          <Field label="Transaction" value={<StatusPill status={detail.side} />} />
          <Field label="Status" value={<StatusPill status={detail.status} />} />
          <Field label="Portfolio" value={detail.portfolio_name || detail.portfolio_id} />
          <Field label="Client" value={detail.client_name || detail.client_id} />
          <Field label="Custodian" value={detail.custodian} />
          <Field label="Order number" value={detail.order_number || "—"} />
          <Field label="Coupon frequency" value={detail.coupon_frequency || "—"} />
          <Field label="Maturity" value={formatDate(detail.maturity_date)} />
        </Grid>
      </Card>

      <SplitGrid className="mt-3.5">
        <Card title="Price & value">
          <MetricLine
            label="Pricing basis"
            value={b.pricing_basis}
          />
          <MetricLine
            label="Clean price (%)"
            value={formatNumber(round3(b.clean_price_pct))}
            tag={dirtyQuoted ? "derived" : "entered"}
          />
          <MetricLine
            label="Clean value"
            note="= Nominal × Clean Price ÷ 100"
            value={formatMoney(b.clean_value, ccy)}
            hint={dirtyQuoted ? "= dirty − accrued" : undefined}
          />

          <div className="label border-t border-line pt-3 mt-3">
            Accrued profit &amp; dirty (settlement) price
          </div>
          <MetricLine label="Last coupon date" value={formatDate(b.last_coupon_date)} />
          <MetricLine label="Trade / settlement date" value={formatDate(b.trade_date)} />
          <MetricLine label={`Days accrued (${b.day_count_basis})`} value={formatNumber(b.days_accrued)} />
          <MetricLine
            label={`Accrued profit at ${sideWord}`}
            value={formatMoney(b.accrued_profit, ccy)}
            hint={
              b.accrued_is_override
                ? "per source"
                : `Nominal × Rate × Days ÷ ${b.day_count_basis === "Actual/365" ? 365 : 360}`
            }
          />
          <MetricLine
            label={`Dirty (settlement) amount ${paidOrReceived.toLowerCase()}`}
            value={formatMoney(b.dirty_amount, ccy)}
            tag={dirtyQuoted ? "entered" : undefined}
            hint={!dirtyQuoted ? "= clean value + accrued" : undefined}
            highlight
          />
          <MetricLine
            label="Implied dirty price (% of nominal)"
            value={formatNumber(round3(b.dirty_price_pct))}
            tag={dirtyQuoted ? "entered" : "derived"}
          />
        </Card>

        <Card title={`Profit going forward (post-${sideWord})`}>
          <MetricLine label="Next coupon date" value={formatDate(b.next_coupon_date)} />
          <MetricLine
            label="Full coupon receivable"
            note="= Nominal × Rate ÷ coupons per year"
            value={formatMoney(b.full_coupon_receivable, ccy)}
          />
          <MetricLine
            label="Of which: recovery of accrued profit paid"
            value={formatMoney(b.accrued_recovery, ccy)}
          />
          <MetricLine
            label="Of which: own profit earned in first period"
            value={formatMoney(b.own_profit_first_period, ccy)}
            hint="= coupon − accrued recovered"
          />
          <MetricLine
            label="Steady-state avg monthly profit"
            note="= Nominal × Rate ÷ 12"
            value={formatMoney(b.steady_state_monthly, ccy)}
          />
          <MetricLine label="Annual coupon income" value={formatMoney(b.annual_coupon_income, ccy)} />
        </Card>
      </SplitGrid>
    </>
  );
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div>{value}</div>
    </div>
  );
}

function MetricLine({
  label,
  note,
  value,
  hint,
  tag,
  highlight = false,
}: {
  label: string;
  note?: string;
  value: ReactNode;
  hint?: string;
  tag?: "entered" | "derived";
  highlight?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-line last:border-b-0">
      <span className="text-[12px]">
        {label}
        {note ? <span className="muted"> {note}</span> : null}
        {tag ? (
          <>
            {" "}
            <Pill tone={tag === "entered" ? "blue" : "grey"}>{tag}</Pill>
          </>
        ) : null}
      </span>
      <span className={`text-[12px] font-semibold text-right ${highlight ? "text-positive" : ""}`}>
        {value}
        {hint ? <div className="muted text-[11px] font-normal">{hint}</div> : null}
      </span>
    </div>
  );
}
