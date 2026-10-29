"use client";

import { useMemo, useState } from "react";
import { useCurrency } from "@/components/currency/currency-context";
import { Money } from "@/components/currency/currency-switcher";
import { DepositProfitScheduleButton } from "@/components/investments/profit-schedule";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormGrid, Select } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import {
  ALL_STATES,
  OPEN_ONLY,
  ROLLED_ONLY,
  isRolledOver,
  matchesState,
  placementUniverse,
  type PlacementState,
} from "@/lib/rollover";
import type { AssetClassPlacement, AssetClassSummary } from "@/lib/types";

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
        action={<span className="muted">Open a placement for its month-by-month profit</span>}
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
          empty="No placement matches this filter. Raise one with ＋ New Placement."
        />
      </Card>
    </>
  );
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
    cell: (row) => (
      <DepositProfitScheduleButton
        orderID={row.order_id}
        name={row.counterparty || row.instrument_id}
      />
    ),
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
