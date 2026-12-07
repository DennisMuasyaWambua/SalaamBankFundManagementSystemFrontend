"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { ProfitReceivedHistory } from "@/components/investments/profit-received-history";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, FormSuccess, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  addFixedDepositRateChange,
  addFixedDepositShareChange,
  correctFixedDepositRate,
  fetchClientFixedDepositSchedule,
  fetchFixedDepositActivity,
  fetchProfitSchedule,
  accrueProfit,
  pushFixedDepositProfit,
  removeFixedDepositRateChange,
  removeFixedDepositShareChange,
} from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import { isRolledOver } from "@/lib/rollover";
import type {
  AssetClassPlacement,
  AuditLogEntry,
  ClientFixedDepositSchedule,
  FixedDepositProfitSchedule,
  ProfitScheduleFigures,
  ProfitScheduleMonth,
  ProfitScheduleTerms,
} from "@/lib/types";

/**
 * A Wakala fixed deposit's profit schedule, month by month over its own term:
 * what the deposit earns, what comes off it, and how what is left is split
 * between the client and the firm.
 *
 * Two ways in, both of which open the same table. One deposit's schedule is
 * read from the placement itself; a client's is every deposit they hold,
 * combined on one calendar and converted to shillings, since a client may
 * hold placements in more than one currency and only a common currency can
 * be added up.
 */

/* ---- The table ---- */

/** How a figure is shown: in the placement's own currency, or converted. */
type MoneyRenderer = (value: number) => ReactNode;

const inCurrency =
  (currency: string): MoneyRenderer =>
  (value) =>
    formatMoney(value, currency);

/** Shillings, so the page's currency switcher applies. */
const inShillings: MoneyRenderer = (value) => <Money kes={value} />;

/** Today as YYYY-MM-DD, in the viewer's own calendar — the default and the
 *  cap for a manual profit-receipt date, the same convention a facility's
 *  own repayment-collection date uses. */
function today(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/**
 * The three ways the desk reads a schedule, in the order the money moves:
 * what the deposit earned, what came off it, and how what is left is split.
 * The whole schedule at once is too wide to take in, and each of the three
 * answers a different question, so the table shows one at a time.
 */
export type ScheduleView = "gross" | "expenses" | "sharing";

const VIEWS: Array<{ key: ScheduleView; label: string }> = [
  { key: "gross", label: "1 · Gross profit" },
  { key: "expenses", label: "2 · Less expenses" },
  { key: "sharing", label: "3 · Profit sharing" },
];

interface FigureColumn {
  header: string;
  title?: string;
  cell: (month: ProfitScheduleMonth) => number;
  /** Left off where a total would mean nothing, such as a running balance. */
  total?: (total: ProfitScheduleFigures) => number;
  emphasis?: boolean;
}

/** A column reading one field, the same way on a month and on the total. */
function figure(
  header: string,
  pick: (figures: ProfitScheduleFigures) => number,
  options: { title?: string; emphasis?: boolean } = {},
): FigureColumn {
  return { header, cell: pick, total: pick, ...options };
}

/**
 * The columns one view shows. The rates go into the headers where the whole
 * schedule ran on one set of terms; a client's combined schedule spans
 * placements that may each carry their own, so it passes none and the
 * headers stay plain.
 */
function columnsFor(
  view: ScheduleView,
  terms: ProfitScheduleTerms | undefined,
  clientLabel: string,
): FigureColumn[] {
  const at = (rate: number | undefined, digits = 0) =>
    rate === undefined ? "" : ` ${formatPercent(rate, digits)}`;

  if (view === "gross") {
    return [
      figure("Gross profit", (f) => f.gross_profit, { emphasis: true }),
      {
        header: "Cumulative gross",
        title: "Gross profit from the start of the term to the end of this month",
        cell: (month) => month.cumulative_gross,
      },
    ];
  }

  if (view === "expenses") {
    return [
      figure("Gross profit", (f) => f.gross_profit),
      figure(`WHT at source${at(terms?.withholding_tax_pct)}`, (f) => f.withholding_tax, {
        title: "Withholding tax the bank deducts from gross profit before it pays it over",
      }),
      figure("Amount receivable", (f) => f.amount_receivable, {
        title:
          "What the bank actually pays into the custody account — gross profit less only the withholding above. Everything below is the firm's own expense, settled separately.",
        emphasis: true,
      }),
      figure(`WHT final${at(terms?.final_withholding_tax_pct)}`, (f) => f.final_withholding_tax, {
        title: "The final withholding tax due to KRA on the same gross profit",
      }),
      figure(`Custody fee${at(terms?.custody_fee_pct, 2)}`, (f) => f.custody_fee, {
        title:
          terms?.custody_fee_basis === "profit"
            ? "Charged on the profit each month actually earns, not the principal — every month, the one running to maturity included"
            : "Charged on the principal, a twelfth of the annual fee each month, grossed up the way the custodian bills it — 20% excise duty on the charge, then 16% VAT on the charge and that excise duty together. Exempt only on a month maturity cuts short before it completes, not merely for being the term's last window.",
      }),
      figure("Total expenses", (f) => f.total_expenses),
      figure("Net distributable", (f) => f.net_distributable, {
        title: "Gross profit less every expense — what there is to share",
        emphasis: true,
      }),
    ];
  }

  return [
    figure("Gross profit", (f) => f.gross_profit),
    figure("Total expenses", (f) => f.total_expenses),
    figure("Net distributable", (f) => f.net_distributable),
    figure(`${clientLabel} share${at(terms?.client_share_pct)}`, (f) => f.client_share, {
      title: "The client's share of the net distributable profit",
      emphasis: true,
    }),
    figure(
      `SIBK share${at(terms === undefined ? undefined : 100 - terms.client_share_pct)}`,
      (f) => f.firm_share,
      { title: "What SIBK keeps of the net distributable profit" },
    ),
  ];
}

export function ProfitScheduleTable({
  months,
  total,
  money,
  terms,
  clientLabel = "Client",
  view,
  onViewChange,
  onPush,
  pushingPeriod,
  onAccrue,
  accruingPeriod,
}: {
  months: ProfitScheduleMonth[];
  total: ProfitScheduleFigures;
  money: MoneyRenderer;
  /** Written into the headers, where every month ran on the same terms. */
  terms?: ProfitScheduleTerms;
  /** Names the client-share column — the client themselves, where known. */
  clientLabel?: string;
  /** Controlled view; omit to let the table keep its own. */
  view?: ScheduleView;
  onViewChange?: (view: ScheduleView) => void;
  /**
   * Pushing one month's profit into cash, by row. Omit entirely on a table
   * that spans more than one placement — a client's combined calendar, say
   * — where a month's figure is not any one order's to push. receivedOn is
   * the day the cash actually landed, picked next to the button; a future
   * date is refused by the service.
   */
  onPush?: (period: string, receivedOn: string) => void;
  /** The period currently being pushed, so only that one row shows busy. */
  pushingPeriod?: string | null;
  /**
   * Accruing one period's profit — raising the income and its fee and tax
   * payables — without receiving the cash. Same omission rule as onPush.
   */
  onAccrue?: (period: string) => void;
  accruingPeriod?: string | null;
}) {
  const [ownView, setOwnView] = useState<ScheduleView>("gross");
  const active = view ?? ownView;
  const select = onViewChange ?? setOwnView;
  // Only one row is ever receivable at a time (see nextPushPeriod below), so
  // one date applies table-wide rather than per row.
  const [receivedOn, setReceivedOn] = useState(today());

  if (months.length === 0) {
    return <p className="muted">No month of this term carries a profit to schedule.</p>;
  }

  const columns = columnsFor(active, terms, clientLabel);
  // The dates a month covers matter while reading what was earned; once the
  // deductions are on screen they are only noise.
  const covering = active === "gross";
  // Days held over the whole schedule. Taken from the last month's running
  // count rather than from the total, which a combined schedule leaves at
  // nought: adding one placement's days to another's would count a calendar
  // month twice.
  const totalDays = months[months.length - 1]?.cumulative_days ?? 0;

  // The one month a push actually moves: the first that has run its course
  // and has not been pushed yet. Pushed months are a prefix of the elapsed
  // ones — a push always advances from the start of the term — so there is
  // at most one such month, and every row after it is waiting its turn
  // rather than independently pushable.
  const nextPushPeriod = onPush ? months.find((m) => m.elapsed && !m.pushed)?.period : undefined;
  // Accrual runs ahead of receipt and also goes in term order, so the next
  // month to accrue is the first elapsed one not yet accrued.
  const nextAccruePeriod = onAccrue
    ? months.find((m) => m.elapsed && !m.pushed && !m.accrued)?.period
    : undefined;
  const hasActions = Boolean(onPush || onAccrue);

  return (
    <>
      <div className="seg mb-3" role="group" aria-label="Profit schedule view">
        {VIEWS.map((option) => (
          <button
            key={option.key}
            type="button"
            data-active={option.key === active}
            aria-pressed={option.key === active}
            onClick={() => select(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Month</th>
              {covering ? <th>Covering</th> : null}
              <th className="text-right" title="Days held in the month — profit accrues by the day">
                Days
              </th>
              {covering ? (
                <th
                  className="text-right"
                  title="Days held from the start of the term to the end of this month"
                >
                  Days to date
                </th>
              ) : null}
              {columns.map((column) => (
                <th key={column.header} className="text-right" title={column.title}>
                  {column.header}
                </th>
              ))}
              <th>State</th>
              {hasActions ? <th>Profit</th> : null}
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.period}>
                <td className="whitespace-nowrap font-semibold">{month.label}</td>
                {covering ? (
                  <td className="whitespace-nowrap muted">
                    {formatDate(month.start)} → {formatDate(month.end)}
                  </td>
                ) : null}
                <td className="text-right whitespace-nowrap">{month.days}</td>
                {covering ? (
                  <td className="text-right whitespace-nowrap muted">{month.cumulative_days}</td>
                ) : null}
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={`text-right whitespace-nowrap ${column.emphasis ? "font-semibold" : ""}`}
                  >
                    {money(column.cell(month))}
                  </td>
                ))}
                <td>
                  {month.pushed ? (
                    <Pill tone="green">Received</Pill>
                  ) : month.elapsed && month.accrued ? (
                    <Pill tone="amber">Accrued · awaiting receipt</Pill>
                  ) : month.elapsed ? (
                    <Pill tone="green">Earned</Pill>
                  ) : (
                    <Pill tone="grey">Projected</Pill>
                  )}
                </td>
                {hasActions ? (
                  <td className="whitespace-nowrap">
                    {month.pushed ? (
                      <Pill tone="green">Received</Pill>
                    ) : !month.elapsed ? (
                      <span className="muted">—</span>
                    ) : (
                      <span className="inline-flex gap-1.5">
                        {onAccrue && !month.accrued ? (
                          month.period === nextAccruePeriod ? (
                            <button
                              type="button"
                              className="btn-secondary !py-1 !px-2"
                              title="Raise this month's income and its fee and tax payables. No cash moves; receive it once the custodian pays."
                              disabled={accruingPeriod === month.period}
                              onClick={(event) => {
                                event.stopPropagation();
                                onAccrue(month.period);
                              }}
                            >
                              {accruingPeriod === month.period ? "Accruing…" : "Accrue"}
                            </button>
                          ) : (
                            <span className="muted" title="An earlier month has to be accrued first">
                              Waiting
                            </span>
                          )
                        ) : onPush && month.period === nextPushPeriod ? (
                          <span className="inline-flex items-center gap-1.5">
                          <Input
                            type="date"
                            aria-label="Date received"
                            title="The day the money actually landed. Postings carry this date."
                            className="!py-1 !px-1.5 !w-[8.5rem]"
                            value={receivedOn}
                            max={today()}
                            disabled={pushingPeriod === month.period}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => setReceivedOn(event.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2"
                            title="The custodian's money has landed — move it into custody cash."
                            disabled={pushingPeriod === month.period || !receivedOn}
                            onClick={(event) => {
                              event.stopPropagation();
                              onPush(month.period, receivedOn);
                            }}
                          >
                            {pushingPeriod === month.period ? "Receiving…" : "Receive"}
                          </button>
                          </span>
                        ) : onPush ? (
                          <span className="muted" title="An earlier month has to be received first">
                            Waiting
                          </span>
                        ) : null}
                      </span>
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td>Total</td>
              {covering ? <td /> : null}
              <td className="text-right whitespace-nowrap">{totalDays}</td>
              {covering ? <td /> : null}
              {columns.map((column) => (
                <td key={column.header} className="text-right whitespace-nowrap">
                  {column.total ? money(column.total(total)) : null}
                </td>
              ))}
              <td />
              {hasActions ? <td /> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

/** The rates the schedule was worked out under, stated rather than assumed. */
function TermsNote({ terms, currency }: { terms: ProfitScheduleTerms; currency?: string }) {
  const noWithholding = terms.withholding_tax_pct === 0 && terms.final_withholding_tax_pct === 0;
  return (
    <p className="muted mt-0">
      Gross profit = principal × rate × days held ÷ {terms.day_count_basis}
      {currency ? ` (${currency})` : ""} ·{" "}
      {noWithholding
        ? "no withholding at source or final — what is paid over is already final"
        : `withholding ${formatPercent(terms.withholding_tax_pct, 0)} at source and ${formatPercent(terms.final_withholding_tax_pct, 0)} final`}{" "}
      · custody fee {formatPercent(terms.custody_fee_pct, 2)}{" "}
      {terms.custody_fee_basis === "profit"
        ? "of the profit each month earns, every month"
        : "p.a. on the principal, a twelfth a month, plus 20% excise duty and 16% VAT on the charge and duty together (waived only on a month maturity cuts short before it completes)"}{" "}
      · client takes {formatPercent(terms.client_share_pct, 0)} of the net.{" "}
      {terms.day_count === "monthly"
        ? "Periods follow the calendar month, not the placement's own anniversary."
        : terms.day_count === "inclusive"
          ? "Days are counted inclusive of the first."
          : "Days held in a month are end − start."}{" "}
      {terms.rate_changes && terms.rate_changes.length > 0 ? (
        <>
          <b>Rate renegotiated</b>
          {terms.rate_changes.map((change) => (
            <span key={change.effective_from}>
              {" · "}from {change.effective_from} {formatPercent(change.rate_pct, 2)}
            </span>
          ))}
          . Months before each change keep the rate they were struck at.{" "}
        </>
      ) : null}
      {terms.share_changes && terms.share_changes.length > 0 ? (
        <>
          <b>Split renegotiated</b>
          {terms.share_changes.map((change) => (
            <span key={change.effective_from}>
              {" · "}from {change.effective_from} client {formatPercent(change.client_share_pct, 0)}
            </span>
          ))}
          . Months before each change keep the split they were struck at.{" "}
        </>
      ) : null}
      {terms.overridden ? (
        <Pill tone="amber">On this placement&rsquo;s own terms</Pill>
      ) : (
        <span>On the firm&rsquo;s standard terms.</span>
      )}
    </p>
  );
}

/* ---- One deposit ---- */

export function DepositProfitSchedule({
  schedule,
  chain,
  onPush,
  pushingPeriod,
  onAccrue,
  accruingPeriod,
  onChanged,
}: {
  schedule: FixedDepositProfitSchedule;
  /**
   * Every leg this placement has ever gone through, oldest first — see
   * lib/rollover's placementChain. Omit on a placement that was never
   * rolled over; the cumulative rollover table then has nothing to add
   * over the figures above and does not render.
   */
  chain?: AssetClassPlacement[];
  /** Omit on a read-only view — the client's combined schedule, say. */
  onPush?: (period: string, receivedOn: string) => void;
  pushingPeriod?: string | null;
  /** Accrue a period without receiving it; omit on a read-only view. */
  onAccrue?: (period: string) => void;
  accruingPeriod?: string | null;
  /** Called once a rate change lands, so the caller can reload the
   *  schedule. Omit on a read-only view, which hides the editor entirely. */
  onChanged?: () => void;
}) {
  const { can } = useAuth();
  const currency = schedule.currency || "USD";
  const money = inCurrency(currency);
  const text = (value: number) => formatMoney(value, currency);
  const canRenegotiate = onChanged && can(PERMISSIONS.ordersCreate) && schedule.status === "APPROVED";
  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Principal"
          value={text(schedule.principal)}
          hint={`${schedule.custodian} · ${formatPercent(schedule.profit_rate, 2)} p.a.`}
        />
        <KpiCard
          label="Term"
          value={`${formatDate(schedule.placement_date)} → ${formatDate(schedule.maturity_date)}`}
          hint={`${schedule.months.length} month(s) · ${schedule.total.days} days held`}
        />
        <KpiCard
          label="Gross profit over the term"
          value={text(schedule.total.gross_profit)}
          hint={`Earned to ${formatDate(schedule.as_of)}: ${text(schedule.earned_to_date.gross_profit)}`}
        />
        <KpiCard
          label="Client share over the term"
          value={text(schedule.total.client_share)}
          tone="positive"
          hint={`SIBK ${text(schedule.total.firm_share)} · earned to date ${text(
            schedule.earned_to_date.client_share,
          )}`}
        />
      </Grid>

      <Card className="mt-3.5" title="How the profit is worked out">
        <TermsNote terms={schedule.terms} currency={schedule.currency} />
        {schedule.profit_accrued_to_date !== undefined &&
        schedule.profit_accrued_to_date > schedule.profit_received_to_date ? (
          <p className="muted">
            Accrued to date {text(schedule.profit_accrued_to_date)} · received{" "}
            {text(schedule.profit_received_to_date)} — the difference is accrued income awaiting
            the custodian&apos;s payment.
          </p>
        ) : null}
        {schedule.profit_received_to_date > 0 ? (
          <ProfitReceivedHistory orderID={schedule.order_id} />
        ) : null}
        {chain && chain.length > 1 ? (
          <ChainProfitTable chain={chain} onPushed={onChanged} />
        ) : null}
        {canRenegotiate ? (
          <>
            <RateChangeEditor
              orderID={schedule.order_id}
              changes={schedule.terms.rate_changes ?? []}
              onChanged={onChanged}
            />
            <RateCorrectionEditor
              orderID={schedule.order_id}
              currentRatePct={schedule.profit_rate}
              hasRateChanges={(schedule.terms.rate_changes ?? []).length > 0}
              onChanged={onChanged}
            />
            <ShareChangeEditor
              orderID={schedule.order_id}
              changes={schedule.terms.share_changes ?? []}
              onChanged={onChanged}
            />
          </>
        ) : null}
        <ProfitScheduleTable
          months={schedule.months}
          total={schedule.total}
          money={money}
          terms={schedule.terms}
          clientLabel={schedule.client_name || "Client"}
          onPush={onPush}
          pushingPeriod={pushingPeriod}
          onAccrue={onAccrue}
          accruingPeriod={accruingPeriod}
        />
      </Card>
    </>
  );
}

/**
 * Every rollover this placement went through, one row each, oldest first —
 * what that leg alone earned over its own term, and the running total
 * culminating in what the whole chain comes to. A leg that has matured
 * already ran its full term, so its own figure is realised; the chain's
 * last leg, if still open, has not — so the final row says the running
 * total up to it is still a projection, not booked yet in full.
 */
function ChainProfitTable({
  chain,
  onPushed,
}: {
  chain: AssetClassPlacement[];
  /** Called once a push from this table lands, so the caller can reload
   *  whichever leg's own schedule it has open below. */
  onPushed?: () => void;
}) {
  const { can } = useAuth();
  const [legs, setLegs] = useState<FixedDepositProfitSchedule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pushingLegID, setPushingLegID] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  // Only the chain's own open leg is ever pushable here, so one date applies
  // table-wide rather than per row — see ProfitScheduleTable's own receivedOn.
  const [receivedOn, setReceivedOn] = useState(today());
  // Bumped after a push, so the chain's own figures (and whether a leg still
  // reads pending) reload without waiting for whatever caused the chain
  // prop itself to change.
  const [reloadToken, setReloadToken] = useState(0);
  // A stable fingerprint of which legs to fetch — the chain array itself is
  // rebuilt fresh on every render of the caller, which would otherwise
  // refetch on every keystroke elsewhere on the page while this is open.
  const chainKey = chain.map((leg) => leg.order_id).join(",");

  useEffect(() => {
    let cancelled = false;
    Promise.all(chain.map((leg) => fetchProfitSchedule(leg.order_id)))
      .then((results) => {
        if (!cancelled) {
          setLegs(results);
          setError(null);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof ApiError ? cause.message : "The chain's profit could not be worked out",
          );
          setLegs(null);
        }
      });
    return () => {
      cancelled = true;
    };
    // chainKey is what actually decides whether to refetch; chain is read
    // fresh from the closure each time it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chainKey, reloadToken]);

  // Only the chain's own open leg can ever be pushed — a matured leg is no
  // longer Approved, and the server refuses a push against one outright.
  // See PushFixedDepositProfit on the Go side.
  async function push(legOrderID: string) {
    setPushingLegID(legOrderID);
    setPushError(null);
    try {
      await pushFixedDepositProfit(legOrderID, receivedOn);
      setReloadToken((token) => token + 1);
      onPushed?.();
    } catch (cause) {
      setPushError(cause instanceof ApiError ? cause.message : "The profit could not be pushed");
    } finally {
      setPushingLegID(null);
    }
  }

  if (error) return <FormError message={error} />;
  if (!legs) return <p className="muted">Working out the chain&rsquo;s profit…</p>;

  const lastOpen = !isRolledOver(chain[chain.length - 1]);
  // The running total after each leg, folded rather than accumulated into a
  // mutated counter while the rows themselves render. A matured leg is
  // always pushed in full the moment it is rolled over — see
  // postFixedDepositProfitReceived on the Go side — so its own target is
  // its whole-term receivable; the chain's still-open leg has only ever
  // been pushed up to whatever has actually elapsed, so its target is what
  // is receivable to date, not its full projected term.
  const rows = legs.reduce<
    Array<{
      leg: FixedDepositProfitSchedule;
      cumulativeGross: number;
      cumulativeClient: number;
      pendingPush: number;
    }>
  >((acc, leg, index) => {
    const previous = acc[acc.length - 1];
    const isOpenLeg = index === legs.length - 1 && lastOpen;
    const targetReceivable = isOpenLeg
      ? leg.earned_to_date.amount_receivable
      : leg.total.amount_receivable;
    acc.push({
      leg,
      cumulativeGross: (previous?.cumulativeGross ?? 0) + leg.total.gross_profit,
      cumulativeClient: (previous?.cumulativeClient ?? 0) + leg.total.client_share,
      pendingPush: Math.max(0, Math.round((targetReceivable - leg.profit_received_to_date) * 100) / 100),
    });
    return acc;
  }, []);
  const grandTotalGross = rows[rows.length - 1]?.cumulativeGross ?? 0;
  const grandTotalClient = rows[rows.length - 1]?.cumulativeClient ?? 0;

  return (
    <div className="mb-4">
      <p className="muted mt-0">
        This placement has been rolled over {legs.length - 1} time{legs.length - 1 === 1 ? "" : "s"}.
        Each leg earns on its own term; the running total is what the whole chain comes to.
        &ldquo;Posted&rdquo; is whether that leg&rsquo;s profit has actually reached the portfolio&rsquo;s
        cash balance — a matured leg is pushed in full the moment it is rolled over, so it should
        always read posted; the chain&rsquo;s open leg only shows posted once every month that has
        elapsed so far has been pushed. Push it here, or from the month it is due in the schedule
        below.
      </p>
      <FormError message={pushError} />
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Leg</th>
              <th>Period</th>
              <th>State</th>
              <th>Posted</th>
              <th className="text-right">Gross profit (own term)</th>
              <th className="text-right">Running gross profit</th>
              <th className="text-right">Client share (own term)</th>
              <th className="text-right">Running client share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ leg, cumulativeGross, cumulativeClient, pendingPush }, index) => {
              const isLast = index === rows.length - 1;
              const money = (value: number) => formatMoney(value, leg.currency || "USD");
              return (
                <tr key={leg.order_id} className={isLast ? "font-semibold" : undefined}>
                  <td className="whitespace-nowrap">
                    {index === 0 ? "Original" : `Rollover ${index}`}
                    <div className="muted font-normal">{chain[index]?.order_number}</div>
                  </td>
                  <td className="whitespace-nowrap">
                    {formatDate(leg.placement_date)} → {formatDate(leg.maturity_date)}
                  </td>
                  <td>
                    {isLast && lastOpen ? (
                      <Pill tone="green">Open</Pill>
                    ) : (
                      <Pill tone="blue">Rolled over</Pill>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {pendingPush <= 0 ? (
                      <Pill tone="green">Posted in full</Pill>
                    ) : (
                      <span className="inline-flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5">
                          <Pill tone="amber">Pending push</Pill>
                          {isLast && lastOpen && can(PERMISSIONS.ordersCreate) ? (
                            <>
                              <Input
                                type="date"
                                aria-label="Date received"
                                title="The day the money actually landed. Postings carry this date."
                                className="!py-0.5 !px-1 !text-[10px] !w-[7rem]"
                                value={receivedOn}
                                max={today()}
                                disabled={pushingLegID === leg.order_id}
                                onChange={(event) => setReceivedOn(event.target.value)}
                              />
                              <button
                                type="button"
                                className="btn-secondary !py-0.5 !px-1.5 !text-[10px]"
                                disabled={pushingLegID === leg.order_id || !receivedOn}
                                onClick={() => void push(leg.order_id)}
                              >
                                {pushingLegID === leg.order_id ? "Pushing…" : "Push"}
                              </button>
                            </>
                          ) : null}
                        </span>
                        <span
                          className="muted text-[10px]"
                          title={
                            isLast && lastOpen
                              ? "Not yet credited to cash for every month that has elapsed so far"
                              : "This leg matured without its full profit reaching cash — check the push history"
                          }
                        >
                          {money(pendingPush)} unpushed
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap">{money(leg.total.gross_profit)}</td>
                  <td className="text-right whitespace-nowrap">{money(cumulativeGross)}</td>
                  <td className="text-right whitespace-nowrap">{money(leg.total.client_share)}</td>
                  <td className="text-right whitespace-nowrap">{money(cumulativeClient)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted mb-0 mt-2">
        {lastOpen ? (
          <>
            <b>Projected total to the current leg&rsquo;s maturity:</b>{" "}
            {formatMoney(grandTotalGross, legs[legs.length - 1]?.currency || "USD")} gross,{" "}
            {formatMoney(grandTotalClient, legs[legs.length - 1]?.currency || "USD")} to the client —
            assuming the open leg runs its full term without a further rollover.
          </>
        ) : (
          <>
            <b>Realised total over every leg:</b>{" "}
            {formatMoney(grandTotalGross, legs[legs.length - 1]?.currency || "USD")} gross,{" "}
            {formatMoney(grandTotalClient, legs[legs.length - 1]?.currency || "USD")} to the client.
          </>
        )}
      </p>
    </div>
  );
}

/** The current month, as YYYY-MM — what a rate change defaults to taking
 *  effect from, the ordinary case: a rollover agreed now. */
function thisMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Renegotiates a placement's own profit rate, dated from the month it takes
 * effect — a monthly-rollover Wakala deposit repriced between legs without
 * being closed out and raised afresh each time. Sits inline above the
 * schedule rather than behind a button, the same way a lease's own rent-rate
 * editor does.
 */
function RateChangeEditor({
  orderID,
  changes,
  onChanged,
}: {
  orderID: string;
  changes: Array<{ effective_from: string; rate_pct: number }>;
  onChanged: () => void;
}) {
  const [month, setMonth] = useState(thisMonth);
  const [rate, setRate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The rate could not be changed");
    } finally {
      setBusy(false);
    }
  }

  function add() {
    const value = Number(rate);
    if (!month || rate.trim() === "" || !Number.isFinite(value) || value < 0) {
      setError("Enter a month and a rate that isn't negative.");
      return;
    }
    void run(() => addFixedDepositRateChange(orderID, value, month)).then(() => setRate(""));
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px]">
      <b>Renegotiate the rate</b>
      <span className="muted">from month</span>
      <Input type="month" className="!w-auto" value={month} onChange={(event) => setMonth(event.target.value)} />
      <Input
        type="number"
        step="0.01"
        min={0}
        className="!w-28"
        placeholder="New rate %"
        value={rate}
        onChange={(event) => setRate(event.target.value)}
      />
      <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy} onClick={add}>
        Add
      </button>
      {changes.map((change) => (
        <span key={change.effective_from} className="inline-flex items-center gap-1">
          <Pill tone="grey">
            From {change.effective_from} → {formatPercent(change.rate_pct, 2)}
          </Pill>
          <button
            type="button"
            className="text-negative border-0 bg-transparent cursor-pointer"
            title="Remove"
            disabled={busy}
            onClick={() => void run(() => removeFixedDepositRateChange(orderID, change.effective_from))}
          >
            ×
          </button>
        </span>
      ))}
      {error ? <span className="text-negative">{error}</span> : null}
    </div>
  );
}

/**
 * Renegotiates a placement's own client/bank split, dated from the month it
 * takes effect — the same dated-change pattern RateChangeEditor above and a
 * facility's own profit split use. Months before the change keep the split
 * they were struck at; nothing already scheduled or posted is restated.
 */
function ShareChangeEditor({
  orderID,
  changes,
  onChanged,
}: {
  orderID: string;
  changes: Array<{ effective_from: string; client_share_pct: number }>;
  onChanged: () => void;
}) {
  const [month, setMonth] = useState(thisMonth);
  const [share, setShare] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The split could not be changed");
    } finally {
      setBusy(false);
    }
  }

  function add() {
    const value = Number(share);
    if (!month || share.trim() === "" || !Number.isFinite(value) || value < 0 || value > 100) {
      setError("Enter a month and a client share between 0 and 100.");
      return;
    }
    void run(() => addFixedDepositShareChange(orderID, value, month)).then(() => setShare(""));
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px]">
      <b>Renegotiate the split</b>
      <span className="muted">from month</span>
      <Input type="month" className="!w-auto" value={month} onChange={(event) => setMonth(event.target.value)} />
      <Input
        type="number"
        step="0.01"
        min={0}
        max={100}
        className="!w-28"
        placeholder="Client share %"
        value={share}
        onChange={(event) => setShare(event.target.value)}
      />
      <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy} onClick={add}>
        Add
      </button>
      {changes.map((change) => (
        <span key={change.effective_from} className="inline-flex items-center gap-1">
          <Pill tone="grey">
            From {change.effective_from} → client {formatPercent(change.client_share_pct, 0)}
          </Pill>
          <button
            type="button"
            className="text-negative border-0 bg-transparent cursor-pointer"
            title="Remove"
            disabled={busy}
            onClick={() => void run(() => removeFixedDepositShareChange(orderID, change.effective_from))}
          >
            ×
          </button>
        </span>
      ))}
      {error ? <span className="text-negative">{error}</span> : null}
    </div>
  );
}

/**
 * Fixes the rate a placement was raised at in the first place — not a
 * renegotiation from some month onward (RateChangeEditor above), but the
 * figure having been wrong from day one, the way a unit mismatch at cutover
 * (a fraction typed where the field wants a percentage, say) leaves every
 * month since under- or over-accrued. Tucked behind a disclosure rather than
 * sitting next to the renegotiation row, since reaching for this by mistake
 * — instead of a dated change — would restate the whole term rather than
 * just what is still ahead of it. Hidden entirely once a dated rate change
 * is already on file, matching the server's own refusal: the two would
 * otherwise fight over which rate a given month runs at.
 */
function RateCorrectionEditor({
  orderID,
  currentRatePct,
  hasRateChanges,
  onChanged,
}: {
  orderID: string;
  currentRatePct: number;
  hasRateChanges: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hasRateChanges) return null;

  function submit() {
    const value = Number(rate);
    if (rate.trim() === "" || !Number.isFinite(value) || value < 0) {
      setError("Enter the rate it should always have been.");
      return;
    }
    if (!reason.trim()) {
      setError("Say why the original rate was wrong — recorded on the audit trail.");
      return;
    }
    setBusy(true);
    setError(null);
    correctFixedDepositRate(orderID, value, reason.trim())
      .then(() => {
        setOpen(false);
        setRate("");
        setReason("");
        onChanged();
      })
      .catch((cause) => {
        setError(cause instanceof ApiError ? cause.message : "The rate could not be corrected");
      })
      .finally(() => setBusy(false));
  }

  if (!open) {
    return (
      <button
        type="button"
        className="text-[11px] text-muted underline bg-transparent border-0 cursor-pointer p-0 mb-3"
        onClick={() => setOpen(true)}
      >
        The {formatPercent(currentRatePct, 2)} rate above was wrong from the start →
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px] bg-[#fff8ec] border border-[#f0dcb4] rounded-md px-2.5 py-2">
      <b>Correct the rate</b>
      <span className="muted">
        for the whole term, not just going forward — currently {formatPercent(currentRatePct, 2)}.
      </span>
      <Input
        type="number"
        step="0.01"
        min={0}
        className="!w-28"
        placeholder="Correct rate %"
        value={rate}
        onChange={(event) => setRate(event.target.value)}
      />
      <Input
        type="text"
        className="!w-64"
        placeholder="Why the original rate was wrong"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy} onClick={submit}>
        {busy ? "Correcting…" : "Correct rate"}
      </button>
      <button
        type="button"
        className="text-muted bg-transparent border-0 cursor-pointer"
        disabled={busy}
        onClick={() => {
          setOpen(false);
          setError(null);
        }}
      >
        Cancel
      </button>
      {error ? <span className="text-negative">{error}</span> : null}
    </div>
  );
}

/* ---- One client, every deposit they hold ---- */

export function ClientProfitSchedule({
  schedule,
  onPushed,
}: {
  schedule: ClientFixedDepositSchedule;
  /** Called once a push lands, so the caller can reload the schedule. */
  onPushed?: () => void;
}) {
  const { can } = useAuth();
  const [openDeposit, setOpenDeposit] = useState<string | null>(
    schedule.deposits.length === 1 ? schedule.deposits[0]?.order_id ?? null : null,
  );
  // One view across the whole dialog: switching to the expenses or the
  // sharing step on the combined schedule moves every placement with it, so
  // the reader is always comparing like with like.
  const [view, setView] = useState<ScheduleView>("gross");
  const clientLabel = schedule.client_name || "Client";

  // Pushing on the combined calendar pushes every placement still owing that
  // calendar month in one go — each one independently, at whatever month is
  // actually next for it, which is always this one: a push only ever shows
  // against the earliest unpushed elapsed month a placement carries, and
  // that invariant holds per placement too, so there is no danger of this
  // reaching past what has actually elapsed for any of them. Tracked by
  // period (combined) or by order (one placement) so pushing one row never
  // shows an unrelated one as busy.
  const [pushing, setPushing] = useState<
    { scope: "combined"; period: string } | { scope: "deposit"; orderID: string; period: string } | null
  >(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [accruing, setAccruing] = useState<{ orderID: string; period: string } | null>(null);
  const [accruingCombined, setAccruingCombined] = useState<string | null>(null);

  async function onAccrue(deposit: FixedDepositProfitSchedule, period: string) {
    setAccruing({ orderID: deposit.order_id, period });
    setPushError(null);
    try {
      const result = await accrueProfit(deposit.order_id, period);
      setPushMessage(
        result.accrued > 0
          ? `${formatMoney(result.accrued, deposit.currency || "USD")} accrued for ${result.periods.join(", ")} on ${
              deposit.counterparty || deposit.instrument_id
            } — income raised, no cash moved.`
          : "Nothing new to accrue.",
      );
      onPushed?.();
    } catch (cause) {
      setPushError(cause instanceof ApiError ? cause.message : "The profit could not be accrued");
      setPushMessage(null);
    } finally {
      setAccruing(null);
    }
  }

  async function onPush(deposit: FixedDepositProfitSchedule, period: string, receivedOn: string) {
    setPushing({ scope: "deposit", orderID: deposit.order_id, period });
    setPushError(null);
    try {
      const result = await pushFixedDepositProfit(deposit.order_id, receivedOn);
      setPushMessage(
        result.pushed > 0
          ? `${formatMoney(result.pushed, deposit.currency || "USD")} for ${period} pushed into ${
              deposit.counterparty || deposit.instrument_id
            }'s portfolio cash balance.`
          : "Nothing newly earned to push since the last time.",
      );
      onPushed?.();
    } catch (cause) {
      setPushError(cause instanceof ApiError ? cause.message : "The profit could not be pushed");
      setPushMessage(null);
    } finally {
      setPushing(null);
    }
  }

  // Accrues the period on every placement still lacking it — income raised,
  // no cash moved. One at a time, like the push, so a failure names itself.
  async function onCombinedAccrue(period: string) {
    const due = schedule.deposits.filter(
      (deposit) =>
        deposit.status === "APPROVED" &&
        deposit.months.some(
          (month) => month.period === period && month.elapsed && !month.accrued && !month.pushed,
        ),
    );
    if (due.length === 0) return;

    setAccruingCombined(period);
    setPushError(null);
    let failed = 0;
    let accruedKes = 0;
    for (const deposit of due) {
      try {
        const result = await accrueProfit(deposit.order_id, period);
        accruedKes += result.accrued * (deposit.kes_rate || 1);
      } catch {
        failed += 1;
      }
    }
    const label = schedule.months.find((m) => m.period === period)?.label ?? period;
    if (failed > 0) {
      setPushError(`${failed} of ${due.length} placement(s) could not be accrued for ${label}.`);
    }
    setPushMessage(
      accruedKes > 0
        ? `${formatMoney(accruedKes, "USD")} accrued across ${due.length} placement(s) for ${label} — income raised, no cash moved.`
        : null,
    );
    onPushed?.();
    setAccruingCombined(null);
  }

  async function onCombinedPush(period: string, receivedOn: string) {
    const due = schedule.deposits.filter(
      (deposit) =>
        deposit.status === "APPROVED" &&
        deposit.months.some(
          (month) => month.period === period && month.elapsed && month.accrued && !month.pushed,
        ),
    );
    if (due.length === 0) return;

    setPushing({ scope: "combined", period });
    setPushError(null);
    let pushedKes = 0;
    let failed = 0;
    // One at a time — this moves real money on more than one placement, so
    // each push is its own request rather than fired together.
    for (const deposit of due) {
      try {
        const result = await pushFixedDepositProfit(deposit.order_id, receivedOn);
        pushedKes += result.pushed * (deposit.kes_rate || 1);
      } catch {
        failed += 1;
      }
    }
    const label = schedule.months.find((m) => m.period === period)?.label ?? period;
    if (failed > 0) {
      setPushError(
        `${failed} of ${due.length} placement(s) could not be pushed for ${label} — try again, or push them individually below.`,
      );
    } else {
      setPushError(null);
    }
    setPushMessage(
      pushedKes > 0
        ? `${formatMoney(pushedKes, "USD")} pushed across ${due.length} placement(s) for ${label}.`
        : failed === 0
          ? "Nothing newly earned to push since the last time."
          : null,
    );
    onPushed?.();
    setPushing(null);
  }

  if (schedule.deposits.length === 0) {
    return (
      <p className="muted">
        This client holds no fixed deposit with both a start and a maturity date on file, so there
        is nothing to schedule.
      </p>
    );
  }

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Placed"
          value={<Money kes={schedule.principal_kes} />}
          hint={`${schedule.deposits.length} placement(s)${
            schedule.mixed_currency ? ` in ${schedule.currencies.join(", ")}` : ""
          }`}
        />
        <KpiCard
          label="Gross profit over the terms"
          value={<Money kes={schedule.total.gross_profit} />}
          hint={
            <>
              Earned to {formatDate(schedule.as_of)}:{" "}
              <Money kes={schedule.earned_to_date.gross_profit} />
            </>
          }
        />
        <KpiCard
          label="Client share over the terms"
          value={<Money kes={schedule.total.client_share} />}
          tone="positive"
          hint={<>Earned to date <Money kes={schedule.earned_to_date.client_share} /></>}
        />
        <KpiCard
          label="SIBK share over the terms"
          value={<Money kes={schedule.total.firm_share} />}
          hint={<>Earned to date <Money kes={schedule.earned_to_date.firm_share} /></>}
        />
      </Grid>

      <Card
        className="mt-3.5"
        title="Combined schedule"
        action={
          schedule.mixed_currency ? (
            <Pill tone="amber">Converted to {schedule.currency}</Pill>
          ) : (
            <Pill tone="grey">{schedule.currency}</Pill>
          )
        }
      >
        <p className="muted mt-0">
          Every placement this client holds, month by month on one calendar. A month counts as
          earned only once every placement running in it has closed the month out, and as pushed
          only once every placement running in it has had that month&rsquo;s profit credited. Days
          are the longest any one placement was held that month, not a sum.
        </p>
        <FormError message={pushError} />
        <FormSuccess message={pushMessage} />
        <ProfitScheduleTable
          months={schedule.months}
          total={schedule.total}
          money={inShillings}
          clientLabel={clientLabel}
          view={view}
          onViewChange={setView}
          onPush={can(PERMISSIONS.ordersCreate) ? onCombinedPush : undefined}
          pushingPeriod={pushing?.scope === "combined" ? pushing.period : null}
          onAccrue={can(PERMISSIONS.ordersCreate) ? onCombinedAccrue : undefined}
          accruingPeriod={accruingCombined}
        />
      </Card>

      <Card className="mt-3.5" title="By placement">
        <div className="flex flex-col gap-2">
          {schedule.deposits.map((deposit) => {
            // Converted to the book's base currency with the same rate the
            // backend combined this deposit at, so "by placement" lines up
            // with "Combined schedule" instead of switching currency row to
            // row for a client who holds placements in more than one.
            const rate = deposit.kes_rate || 1;
            const money: MoneyRenderer = (value) => <Money kes={value * rate} />;
            const open = openDeposit === deposit.order_id;
            const canPush = can(PERMISSIONS.ordersCreate) && deposit.status === "APPROVED";
            return (
              <div key={deposit.order_id} className="border border-line rounded-lg p-3">
                <button
                  type="button"
                  className="btn-secondary w-full !justify-between flex items-center gap-3 text-left"
                  aria-expanded={open}
                  onClick={() => setOpenDeposit(open ? null : deposit.order_id)}
                >
                  <span>
                    <b>{deposit.counterparty || deposit.instrument_id}</b>{" "}
                    <span className="muted">
                      {money(deposit.principal)} at {formatPercent(deposit.profit_rate, 2)} ·{" "}
                      {formatDate(deposit.placement_date)} → {formatDate(deposit.maturity_date)}
                    </span>
                  </span>
                  <span className="muted">
                    client {money(deposit.total.client_share)} {open ? "▴" : "▾"}
                  </span>
                </button>
                {open ? (
                  <div className="mt-3">
                    <TermsNote terms={deposit.terms} currency={deposit.currency} />
                    {canPush && onPushed ? (
                      <>
                        <RateChangeEditor
                          orderID={deposit.order_id}
                          changes={deposit.terms.rate_changes ?? []}
                          onChanged={onPushed}
                        />
                        <RateCorrectionEditor
                          orderID={deposit.order_id}
                          currentRatePct={deposit.profit_rate}
                          hasRateChanges={(deposit.terms.rate_changes ?? []).length > 0}
                          onChanged={onPushed}
                        />
                        <ShareChangeEditor
                          orderID={deposit.order_id}
                          changes={deposit.terms.share_changes ?? []}
                          onChanged={onPushed}
                        />
                      </>
                    ) : null}
                    <ProfitScheduleTable
                      months={deposit.months}
                      total={deposit.total}
                      money={money}
                      terms={deposit.terms}
                      clientLabel={clientLabel}
                      view={view}
                      onViewChange={setView}
                      onPush={
                        canPush ? (period, receivedOn) => onPush(deposit, period, receivedOn) : undefined
                      }
                      onAccrue={canPush ? (period) => onAccrue(deposit, period) : undefined}
                      accruingPeriod={accruing?.orderID === deposit.order_id ? accruing.period : null}
                      pushingPeriod={
                        pushing?.scope === "deposit" && pushing.orderID === deposit.order_id
                          ? pushing.period
                          : null
                      }
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}

/* ---- The two ways in ---- */

/** Loads once the dialog is opened, so a table of placements costs nothing. */
function useLoaded<T>(load: () => Promise<T>, open: boolean, reloadKey: unknown = open) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((problem) => {
        if (cancelled) return;
        setError(
          problem instanceof ApiError ? problem.message : "The profit schedule could not be read",
        );
      });
    return () => {
      cancelled = true;
    };
    // load is rebuilt each render; the identifiers it closes over, and
    // reloadKey, are what actually decide when to run it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reloadKey]);

  return { data, error };
}

export function DepositProfitScheduleButton({
  orderID,
  name,
  chain,
  label = "Profit schedule",
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  /** What the placement is called, for the dialog's heading. */
  name: string;
  /**
   * Every leg this placement has ever gone through, oldest first, orderID's
   * own row included — see lib/rollover's placementChain. Omit on a
   * placement that was never rolled over, or where the caller has no
   * universe to walk; the dialog then shows just this one leg, as before.
   */
  chain?: AssetClassPlacement[];
  label?: string;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pushingPeriod, setPushingPeriod] = useState<string | null>(null);
  const [accruingPeriod, setAccruingPeriod] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  // Which leg's own schedule is on screen — defaults to the one the button
  // was opened from, and snaps back to it each time the dialog reopens (set
  // from the button's own click, not an effect, so opening never renders
  // one leg's schedule and then another in the same tick).
  const [legID, setLegID] = useState(orderID);

  const { data, error } = useLoaded(() => fetchProfitSchedule(legID), open, `${legID}:${reloadKey}`);

  const canPush = can(PERMISSIONS.ordersCreate) && data?.status === "APPROVED";

  // Accrue raises the income and its payables for the period, no cash. The
  // server accrues every ended month up to and including the one clicked.
  async function onAccrue(period: string) {
    setAccruingPeriod(period);
    setPushError(null);
    try {
      const result = await accrueProfit(legID, period);
      setPushMessage(
        result.accrued > 0
          ? `${formatMoney(result.accrued, data?.currency || "USD")} accrued for ${result.periods.join(", ")} — income raised, no cash moved.`
          : "Nothing new to accrue.",
      );
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setPushError(cause instanceof ApiError ? cause.message : "The profit could not be accrued");
      setPushMessage(null);
    } finally {
      setAccruingPeriod(null);
    }
  }

  // The period is the row the click came from, for the message and so only
  // that row shows busy — the server itself always pushes whichever month
  // is actually next, which is exactly the one row carrying the button, so
  // the two can never name different months.
  async function onPush(period: string, receivedOn: string) {
    setPushingPeriod(period);
    setPushError(null);
    try {
      const result = await pushFixedDepositProfit(legID, receivedOn);
      setPushMessage(
        result.pushed > 0
          ? `${formatMoney(result.pushed, data?.currency || "USD")} for ${period} pushed into the portfolio's cash balance.`
          : "Nothing newly earned to push since the last time.",
      );
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setPushError(cause instanceof ApiError ? cause.message : "The profit could not be pushed");
      setPushMessage(null);
    } finally {
      setPushingPeriod(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setPushMessage(null);
          setPushError(null);
          setLegID(orderID);
          setOpen(true);
        }}
      >
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Profit schedule — ${name}`}
        description={
          data
            ? `${data.client_name || "Unassigned client"} · ${data.portfolio_name} · ${data.bank || data.counterparty}`
            : "Month by month over the placement's own term."
        }
      >
        {chain && chain.length > 1 ? (
          <Card title="Rollover chain" action={<span className="muted">{chain.length} legs</span>}>
            <p className="muted mt-0">
              Every leg this placement has gone through, oldest first. Pick one to see its own
              schedule below — the activity further down covers the whole chain.
            </p>
            <ChainStepper chain={chain} selectedID={legID} onSelect={setLegID} />
          </Card>
        ) : null}

        <Card className={chain && chain.length > 1 ? "mt-3.5" : undefined} title="Schedule">
          <FormError message={error || pushError} />
          <FormSuccess message={pushMessage} />
          {data ? (
            <DepositProfitSchedule
              schedule={data}
              chain={chain}
              onPush={canPush ? onPush : undefined}
              pushingPeriod={pushingPeriod}
              onAccrue={canPush ? onAccrue : undefined}
              accruingPeriod={accruingPeriod}
              onChanged={() => setReloadKey((key) => key + 1)}
            />
          ) : error ? null : (
            <p className="muted">Working out the schedule…</p>
          )}
        </Card>

        <RecordedActivity orderID={orderID} open={open} />
      </Modal>
    </>
  );
}

/**
 * The chain a rolled-over placement went through, each leg a button of its
 * own — clicking one swaps the schedule below to that leg's, without
 * closing the dialog or losing the activity feed underneath it.
 */
function ChainStepper({
  chain,
  selectedID,
  onSelect,
}: {
  chain: AssetClassPlacement[];
  selectedID: string;
  onSelect: (orderID: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {chain.map((leg, index) => {
        const selected = leg.order_id === selectedID;
        return (
          <button
            key={leg.order_id}
            type="button"
            onClick={() => onSelect(leg.order_id)}
            className={`rounded-lg border px-3 py-2 text-left text-[12px] ${
              selected ? "border-[var(--color-info)] bg-[#eef6fb]" : "border-line bg-transparent"
            }`}
          >
            <div className="mb-1 flex items-center gap-2">
              <span className="muted">{index === 0 ? "Original" : `Rollover ${index}`}</span>
              {isRolledOver(leg) ? <Pill tone="blue">Rolled over</Pill> : <Pill tone="green">Open</Pill>}
            </div>
            <div className="font-semibold">{leg.order_number}</div>
            <div className="muted whitespace-nowrap">
              {formatDate(leg.placement_date)} → {formatDate(leg.maturity_date)}
            </div>
            <div>{formatMoney(leg.amount, leg.currency || "USD")}</div>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The exact audit trail behind this placement and every leg it is chained
 * to — every rollover, rate change, profit push, liquidation and reversal —
 * so the one dialog answers both "what does it earn" and "what was done to
 * it" without a second place to look. Fetched once per open against
 * whichever leg the button itself was raised for: the server already
 * resolves the whole chain from any one leg's id, so it never needs to
 * change as a different leg is picked above.
 */
function RecordedActivity({ orderID, open }: { orderID: string; open: boolean }) {
  const [events, setEvents] = useState<AuditLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchFixedDepositActivity(orderID)
      .then((result) => {
        if (!cancelled) {
          setEvents(result);
          setError(null);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof ApiError ? cause.message : "The placement activity could not be loaded");
          setEvents(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, orderID]);

  return (
    <Card className="mt-3.5" title="Recorded activity">
      <FormError message={error} />
      {events === null && !error ? <p className="muted">Loading activity…</p> : null}
      {events?.length ? (
        <ol className="m-0 flex flex-col gap-3 pl-5">
          {events.map((event) => (
            <li key={event.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <strong>{event.action}</strong>
                <time className="muted text-[11px]" dateTime={event.created_at}>
                  {formatTimestamp(event.created_at)}
                </time>
              </div>
              {event.detail ? <p className="mb-1 mt-1 text-[12px]">{event.detail}</p> : null}
              <span className="muted text-[11px]">{event.user_name || "System"}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {events && events.length === 0 ? (
        <p className="muted m-0">No activity has been recorded against this placement yet.</p>
      ) : null}
    </Card>
  );
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function ClientProfitScheduleButton({
  clientID,
  clientName,
  label = "Profit schedule",
  className = "btn-secondary !py-1 !px-2",
}: {
  clientID: string;
  clientName: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { data, error } = useLoaded(() => fetchClientFixedDepositSchedule(clientID), open, reloadKey);

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Fixed deposit profit schedule — ${clientName}`}
        description="Every Wakala fixed deposit this client holds, month by month, combined and by placement."
      >
        <FormError message={error} />
        {data ? (
          <ClientProfitSchedule schedule={data} onPushed={() => setReloadKey((key) => key + 1)} />
        ) : error ? null : (
          <p className="muted">Working out the schedule…</p>
        )}
      </Modal>
    </>
  );
}
