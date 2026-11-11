"use client";

import { useEffect, useMemo, useState } from "react";
import { useCurrency } from "@/components/currency/currency-context";
import { Money } from "@/components/currency/currency-switcher";
import { DepositProfitSchedule } from "@/components/investments/profit-schedule";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import { ApiError } from "@/lib/api/http";
import { fetchFixedDepositActivity, fetchProfitSchedule } from "@/lib/api/operations";
import {
  ALL_STATES,
  OPEN_ONLY,
  ROLLED_ONLY,
  isRolledOver,
  matchesState,
  placementUniverse,
  type PlacementState,
} from "@/lib/rollover";
import type {
  AssetClassPlacement,
  AssetClassSummary,
  AuditLogEntry,
  FixedDepositProfitSchedule,
} from "@/lib/types";

const ALL = "";

/**
 * Every Wakala fixed deposit on the book, with its own profit schedule a
 * click away: the month-by-month gross profit, the withholding tax and
 * custody fee that come off it, and the split between the client and the
 * firm over the placement's whole term.
 */
export function FixedDepositRegister({ summary }: { summary: AssetClassSummary }) {
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);
  const [state, setState] = useState<PlacementState>(ALL_STATES);
  const [selectedPlacement, setSelectedPlacement] = useState<AssetClassPlacement | null>(null);

  // Every deposit this class placed, including the ones since rolled over —
  // a rollover matures a placement, it does not undo it, so the row stays on
  // the register and says what it became. See lib/rollover.
  const universe = useMemo(
    () => placementUniverse(summary.placements, summary.rolled_over_placements),
    [summary.placements, summary.rolled_over_placements],
  );
  const rolledOverCount = universe.filter(isRolledOver).length;

  const clients = useMemo(() => uniqueBy(universe, "client"), [universe]);
  const custodians = useMemo(() => uniqueBy(universe, "custodian"), [universe]);

  const rows = useMemo(
    () =>
      universe.filter(
        (row) =>
          (clientID === ALL || row.client_id === clientID) &&
          (custodianID === ALL || row.custodian_id === custodianID) &&
          matchesState(row, state),
      ),
    [universe, clientID, custodianID, state],
  );

  // Struck on the open rows alone. A rolled-over deposit's principal is now
  // carried by the placement it rolled into, which is on this same register
  // — counting both would state the book at twice the money it holds.
  const open = rows.filter((row) => !isRolledOver(row));
  const placed = open.reduce((total, row) => total + row.amount_kes, 0);
  // Weighted on what was actually placed, so a large deposit counts for more
  // than a small one — the plain average of the rates would not.
  const weightedRate = placed
    ? open.reduce((total, row) => total + row.price_rate * row.amount_kes, 0) / placed
    : 0;
  const maturingSoon = open
    .filter((row) => withinDays(row.maturity_date, 30))
    .reduce((total, row) => total + row.amount_kes, 0);

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label={`Placed (${currency})`}
          value={<Money kes={placed} />}
          hint={
            rolledOverCount > 0
              ? `${open.length} open placement(s), plus ${rolledOverCount} rolled over`
              : `${open.length} placement(s)`
          }
        />
        <KpiCard label="Weighted profit rate" value={formatPercent(weightedRate, 2)} />
        <KpiCard
          label={`Maturing in 30 days (${currency})`}
          value={<Money kes={maturingSoon} />}
        />
        <KpiCard label="Custodians" value={custodians.length} />
      </Grid>

      <Card className="mt-3.5" title="Filter">
        <FormGrid>
          <Field label="Client">
            <Select value={clientID} onChange={(event) => setClientID(event.target.value)}>
              <option value={ALL}>All clients</option>
              {clients.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Custodian">
            <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
              <option value={ALL}>All custodians</option>
              {custodians.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          {rolledOverCount > 0 ? (
            <Field label="State">
              <Select value={state} onChange={(event) => setState(event.target.value as PlacementState)}>
                <option value={ALL_STATES}>Open and rolled over</option>
                <option value={OPEN_ONLY}>Open only</option>
                <option value={ROLLED_ONLY}>Rolled over only</option>
              </Select>
            </Field>
          ) : null}
        </FormGrid>
      </Card>

      <Card
        className="mt-3.5"
        title="Placements"
        action={<span className="muted">Select a placement to open its rollover chain and schedules</span>}
      >
        {rolledOverCount > 0 ? (
          <p className="muted mt-0">
            A placement that has been rolled over stays on this register, marked{" "}
            <Pill tone="blue">Rolled over</Pill> and naming the placement it became. Its own
            profit schedule stays open from the row. It is left out of the figures above — the
            placement it rolled into now carries that principal.
          </p>
        ) : null}
        <DataTable
          columns={columns(currency, rolledOverCount > 0)}
          rows={rows}
          rowKey={(row) => row.order_id}
          selectedKey={selectedPlacement?.order_id}
          onRowClick={setSelectedPlacement}
          empty="No placement matches this filter. Raise one with ＋ New Placement."
        />
      </Card>
      {selectedPlacement ? (
        <FixedDepositPlacementActivityModal
          placement={selectedPlacement}
          universe={universe}
          onClose={() => setSelectedPlacement(null)}
        />
      ) : null}
    </>
  );
}

function FixedDepositPlacementActivityModal({
  placement,
  universe,
  onClose,
}: {
  placement: AssetClassPlacement;
  universe: AssetClassPlacement[];
  onClose: () => void;
}) {
  const [events, setEvents] = useState<AuditLogEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchFixedDepositActivity(placement.order_id)
      .then((result) => {
        if (!cancelled) setEvents(result);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof ApiError
              ? cause.message
              : "The placement activity could not be loaded",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [placement.order_id]);

  const journey = rolloverJourney(placement, universe);

  return (
    <Modal
      open
      onClose={onClose}
    size="full"
    title={`Fixed deposit history — ${placement.order_number}`}
      description={`${placement.client_name || shortId(placement.client_id)} · ${placement.portfolio_name || shortId(placement.portfolio_id)} · ${placement.counterparty || placement.instrument_id}`}
    >
      <FormError message={error} />

      <Card
        title="Placement and rollover history"
        action={<span className="muted">{journey.length} placement leg(s)</span>}
      >
        <p className="muted mt-0">
          Each placement keeps its own principal and profit schedule. A rollover is shown nested
          inside the placement it followed.
        </p>
        {journey.length > 0 ? (
          <ol className="m-0 list-none space-y-3 p-0">
            <PlacementJourneyLeg leg={journey[0]} index={0} next={journey.slice(1)} />
          </ol>
        ) : null}
      </Card>

      <Card className="mt-3.5" title="Recorded activity">
        {events === null && !error ? <p className="muted">Loading activity…</p> : null}
        {events?.length ? (
          <ol className="m-0 grid gap-3 pl-5">
            {events.map((event) => (
              <li key={event.id} className="pl-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong>{event.action}</strong>
                  <time className="muted text-[11px]" dateTime={event.created_at}>
                    {formatTimestamp(event.created_at)}
                  </time>
                </div>
                {event.detail ? <p className="mb-1 mt-1 text-[12px]">{event.detail}</p> : null}
                <span className="muted text-[11px]">
                  {event.user_name || "System"} · {event.source}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
        {events && events.length === 0 ? (
          <p className="muted m-0">
            No exact-id activity is recorded yet. The placement journey above shows available
            start dates and rollover links. Some older audit entries use counterparty or
            instrument labels and cannot be assigned reliably to one placement; new actions
            will appear here.
          </p>
        ) : null}
        {events?.length ? (
          <p className="muted mb-0 mt-3 text-[11px]">
            Some earlier audit entries use counterparty or instrument labels and cannot be
            assigned reliably to one placement.
          </p>
        ) : null}
      </Card>
    </Modal>
  );
}

function PlacementJourneyLeg({
  leg,
  index,
  next,
}: {
  leg: AssetClassPlacement;
  index: number;
  next: AssetClassPlacement[];
}) {
  return (
    <li className="border-l-2 border-line pl-3">
      <Card
        title={`${index === 0 ? "Original placement" : `Rollover ${index}`} — ${leg.counterparty || leg.instrument_id}`}
        action={
          <span className="flex items-center gap-2">
            {isRolledOver(leg) ? (
              <Pill tone="blue">Rolled over</Pill>
            ) : (
              <StatusPill status={leg.status} />
            )}
            <span className="muted">{leg.order_number}</span>
          </span>
        }
      >
        <div className="mb-3 grid gap-x-4 gap-y-1 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
          <span>Started: {formatDate(leg.placement_date)}</span>
          <span>Maturity: {formatDate(leg.maturity_date)}</span>
          <span>
            Principal: <strong>{formatMoney(leg.amount, leg.currency || "KES")}</strong>
          </span>
          <span>Profit rate: {formatPercent(leg.price_rate, 2)}</span>
          <span>Custodian: {leg.custodian || "Unassigned"}</span>
          {leg.rollover_of_order_number ? (
            <span>Rolled over from: {leg.rollover_of_order_number}</span>
          ) : null}
          {leg.rolled_into_order_number ? (
            <span>Rolled over into: {leg.rolled_into_order_number}</span>
          ) : null}
        </div>
        <PlacementProfitSchedule orderID={leg.order_id} />
        {next.length > 0 ? (
          <ol className="mb-0 mt-4 list-none space-y-3 border-l-2 border-dashed border-line pl-3">
            <PlacementJourneyLeg leg={next[0]} index={index + 1} next={next.slice(1)} />
          </ol>
        ) : null}
      </Card>
    </li>
  );
}

function PlacementProfitSchedule({ orderID }: { orderID: string }) {
  const [schedule, setSchedule] = useState<FixedDepositProfitSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProfitSchedule(orderID)
      .then((result) => {
        if (!cancelled) setSchedule(result);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof ApiError
              ? cause.message
              : "The placement profit schedule could not be loaded",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orderID]);

  if (error) return <FormError message={error} />;
  if (!schedule) return <p className="muted">Loading this placement’s profit schedule…</p>;
  return <DepositProfitSchedule schedule={schedule} />;
}

function rolloverJourney(
  placement: AssetClassPlacement,
  universe: AssetClassPlacement[],
): AssetClassPlacement[] {
  const byOrderNumber = new Map(universe.map((row) => [row.order_number, row]));
  let first = placement;
  const visited = new Set([first.order_id]);
  while (first.rollover_of_order_number) {
    const predecessor = byOrderNumber.get(first.rollover_of_order_number);
    if (!predecessor || visited.has(predecessor.order_id)) break;
    first = predecessor;
    visited.add(first.order_id);
  }

  const journey = [first];
  while (true) {
    const current = journey[journey.length - 1];
    if (!current.rolled_into_order_number) break;
    const successor = byOrderNumber.get(current.rolled_into_order_number);
    if (!successor || visited.has(successor.order_id)) break;
    journey.push(successor);
    visited.add(successor.order_id);
  }
  return journey;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

const columns = (
  currency: string,
  /** Only worth a column of its own once something on the book has rolled. */
  showState: boolean,
): Column<AssetClassPlacement>[] => [
  { header: "Order", cell: (row) => row.order_number },
  {
    header: "Placement",
    cell: (row) => (
      <span>
        {row.counterparty || row.instrument_id}
        {row.rollover_of_order_number ? (
          <span
            className="muted block text-[10px]"
            title={`This placement is what ${row.rollover_of_order_number} was rolled over into`}
          >
            ↻ rolled over from {row.rollover_of_order_number}
          </span>
        ) : null}
      </span>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Custodian", cell: (row) => row.custodian },
  {
    header: "Principal",
    cell: (row) => formatMoney(row.amount, row.currency || "USD"),
    align: "right",
  },
  {
    header: `Principal (${currency})`,
    cell: (row) => <Money kes={row.amount_kes} />,
    align: "right",
  },
  { header: "Rate", cell: (row) => formatPercent(row.price_rate, 2), align: "right" },
  { header: "Start", cell: (row) => formatDate(row.placement_date) },
  {
    header: "Maturity",
    cell: (row) =>
      isRolledOver(row) ? `Matured ${formatDate(row.maturity_date)}` : formatDate(row.maturity_date),
  },
  // A rolled-over deposit is still on the register — it is part of what this
  // book placed — but never dressed as open money: this column says so, and
  // names the placement that now carries the principal.
  ...(showState
    ? [
        {
          header: "State",
          cell: (row: AssetClassPlacement) =>
            isRolledOver(row) ? (
              <span className="inline-flex flex-col gap-0.5">
                <Pill tone="blue">Rolled over</Pill>
                {row.rolled_into_order_number ? (
                  <span
                    className="muted text-[10px]"
                    title={`The principal on this placement is now carried by ${row.rolled_into_order_number}`}
                  >
                    ↻ into {row.rolled_into_order_number}
                  </span>
                ) : null}
              </span>
            ) : (
              <StatusPill status={row.status} />
            ),
        } satisfies Column<AssetClassPlacement>,
      ]
    : []),
  {
    header: "",
    align: "right",
    cell: () => <span className="muted text-[11px]">View history</span>,
  },
];

/** The distinct clients, or custodians, the placements name. */
function uniqueBy(
  placements: AssetClassPlacement[],
  field: "client" | "custodian",
): Array<[string, string]> {
  const seen = new Map<string, string>();
  for (const row of placements) {
    if (field === "client") {
      if (row.client_id) seen.set(row.client_id, row.client_name || shortId(row.client_id));
    } else {
      seen.set(row.custodian_id, row.custodian || "Unassigned");
    }
  }
  return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

/** True for a maturity date falling within the next `days` days. */
function withinDays(maturity: string | null, days: number): boolean {
  if (!maturity) return false;
  const date = new Date(maturity);
  if (Number.isNaN(date.getTime())) return false;
  const ahead = (date.getTime() - Date.now()) / 86_400_000;
  return ahead >= 0 && ahead <= days;
}
