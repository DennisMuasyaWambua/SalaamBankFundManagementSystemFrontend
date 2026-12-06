"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import {
  ClientProfitScheduleButton,
  DepositProfitScheduleButton,
} from "@/components/investments/profit-schedule";
import { FacilityScheduleButton } from "@/components/investments/facility-schedule";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { SukukShareSplitButton } from "@/components/investments/asset-share-split";
import { SukukCouponScheduleButton } from "@/components/investments/sukuk-coupon-schedule";
import { AssetClassProfitShareCard } from "@/components/investments/asset-class-profit-share";
import { CashControlAccountCard } from "@/components/accounting/cash-control-account";
import { CashStatements } from "@/components/accounting/cash-statement";
import { useCurrency } from "@/components/currency/currency-context";
import { DrilldownModal, useDrilldown } from "@/app/(app)/accounting/drilldown";
import { FigureButton } from "@/app/(app)/dashboard/dashboard-drilldown";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Pill, StatusPill } from "@/components/ui/pill";
import { Field, FormGrid, Select } from "@/components/ui/form";
import { DataTable, type Column } from "@/components/ui/table";
import { SearchInput, Toolbar } from "@/components/ui/toolbar";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import {
  ALL_STATES,
  OPEN_ONLY,
  ROLLED_ONLY,
  isRolledOver,
  matchesState,
  placementChain,
  placementUniverse,
  type PlacementState,
} from "@/lib/rollover";
import type {
  AssetClassPlacement,
  AssetClassSummary,
  CustodianCashBalance,
  PrivateCreditBook,
  PrivateCreditFacility,
} from "@/lib/types";

const ALL = "";

/** The one class whose placements earn a month-by-month profit schedule. */
const FIXED_DEPOSIT = "fixed deposit";
/** The one class whose placements open their own pricing detail page. */
const SUKUK = "sukuk";
/**
 * The one class whose placements are financing facilities, each with its own
 * repayment schedule. "Private Financing" is the name the class went by
 * before it was renamed — orders raised under it are still on the book and
 * still belong here; see isPrivateFinancingClass on the Go side.
 *
 * It is also the one class whose ticket says almost nothing about what was
 * bought: a facility is described by what it will earn and when, so the
 * section shows a line per facility worked out from its own schedule in
 * place of the generic placement rows every other class gets.
 */
const PRIVATE_CREDIT = "private credit";
const PRIVATE_FINANCING = "private financing";
/**
 * The one class whose placements earn over terms this firm does not set, so
 * there is no schedule to push against here: the fund manager declares what
 * the holding earned and what it is worth, month by month, against the whole
 * holding rather than any one subscription. That is recorded, divided and
 * posted on the fund's own monthly schedule — see /special-fund — which is
 * why these rows carry a link to it rather than an action of their own.
 */
const SPECIAL_FUND = "special fund";


/**
 * The class's placements, with two independent filters: narrow to one
 * client, one custodian, or both. The total re-sums from what is currently
 * shown rather than trusting the book-wide figure once a filter narrows it.
 *
 * On fixed deposits the screen goes one step further: each client holding
 * the class opens their own profit schedule across every deposit they hold,
 * and each placement opens its own.
 */
export function AssetClassDetail({ summary }: { summary: AssetClassSummary }) {
  if (summary.custodian_balances) {
    return <CashByCustodian summary={summary} balances={summary.custodian_balances} />;
  }

  const normalisedClass = summary.asset_class.trim().toLowerCase();
  // The only classes a default profit share actually feeds a schedule for —
  // see configuredClientSharePctFor on the Go side. Proposing one for any
  // other class is harmless but reads nowhere yet, so the card stays off
  // classes it would otherwise mislead.
  const hasConfigurableSplit =
    normalisedClass === FIXED_DEPOSIT ||
    normalisedClass === PRIVATE_CREDIT ||
    normalisedClass === PRIVATE_FINANCING;

  if (summary.private_credit) {
    return (
      <>
        <PrivateCreditDetail summary={summary} book={summary.private_credit} />
        {hasConfigurableSplit ? <AssetClassProfitShareCard assetClass={summary.asset_class} /> : null}
      </>
    );
  }
  return (
    <>
      <PlacementsDetail summary={summary} />
      {hasConfigurableSplit ? <AssetClassProfitShareCard assetClass={summary.asset_class} /> : null}
    </>
  );
}

/**
 * The cash class: never "placed" via an order, so there is nothing to
 * filter by client or custodian — only the balance each custodian account
 * holds, largest first.
 */
function CashByCustodian({
  summary,
  balances,
}: {
  summary: AssetClassSummary;
  balances: CustodianCashBalance[];
}) {
  const { currency } = useCurrency();
  const [query, setQuery] = useState("");
  const drilldown = useDrilldown();

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return balances;
    return balances.filter((row) => row.custodian.toLowerCase().includes(needle));
  }, [balances, query]);

  // Every custody account behind this figure, at the rate each posting was
  // actually struck at — not the same as the total above, which is those
  // same accounts revalued at today's rate. A currency that has moved since
  // a posting will not sum back to exactly the figure that was clicked; see
  // CustodianCashBalance.account_codes.
  const drilldownCaption =
    "Every posting behind this figure, each at the rate it was actually struck at. The total above " +
    "is the same accounts revalued at today's rate, so the postings below will not sum to exactly " +
    "it when a currency has moved since one was made — that gap is Custody & Reconciliation's own to catch.";

  const openCustodian = (row: CustodianCashBalance) =>
    drilldown.open({
      title: row.custodian,
      caption: drilldownCaption,
      params: { accounts: row.account_codes },
    });

  const openTotal = () =>
    drilldown.open({
      title: "Total cash",
      caption: drilldownCaption,
      params: { accounts: balances.flatMap((row) => row.account_codes) },
    });

  return (
    <>
      <Grid cols={2}>
        <KpiCard
          label={`Total cash (${currency})`}
          value={
            <FigureButton onOpen={openTotal} title="Show the postings behind the book's total cash">
              <Money kes={summary.total_kes} />
            </FigureButton>
          }
        />
        <KpiCard label="Custodian accounts" value={balances.length} />
      </Grid>
      <Card className="mt-3.5" title="Cash by custodian">
        <p className="muted mt-0">
          Each bank&rsquo;s custody cash accounts, summed to their closing balance — the same
          ledger the statement below totals to, rather than a separate running total of its own.
          Converted to {currency} at today&rsquo;s rate for this total, since the accounts
          themselves hold more than one currency.
        </p>
        <Toolbar>
          <SearchInput placeholder="Search custodian…" value={query} onChange={setQuery} />
          <span className="muted ml-auto">
            {filtered.length} of {balances.length} custodian{balances.length === 1 ? "" : "s"}
          </span>
        </Toolbar>
        <DataTable
          columns={custodianBalanceColumns(currency, openCustodian)}
          rows={filtered}
          rowKey={(row) => row.custodian_id || row.custodian}
          empty={balances.length === 0 ? "No custodian holds any cash." : "No custodian matches this search."}
        />
      </Card>
      {summary.cash_statements && summary.cash_statements.length > 0 ? (
        <Card className="mt-3.5" title="Custody cash statements">
          <p className="muted mt-0">
            Every posting against each custody cash account, read off the general ledger the way
            the custodian&rsquo;s own statement reads it: an opening balance, each movement in
            date order, a running balance, and the period&rsquo;s totals. Figures are in the
            account&rsquo;s own currency — what it actually holds — not converted, since a
            statement that mixed currencies would no longer agree with the custodian&rsquo;s own.
            Click any debit or credit to follow it through to where it came from.
          </p>
          <CashStatements
            statements={summary.cash_statements}
            cashControlPanel={<CashControlAccountCard />}
          />
        </Card>
      ) : null}
      <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
    </>
  );
}

const custodianBalanceColumns = (
  currency: string,
  onOpen: (row: CustodianCashBalance) => void,
): Column<CustodianCashBalance>[] => [
  { header: "Custodian account", cell: (row) => row.custodian },
  {
    header: `Cash balance (${currency})`,
    cell: (row) => (
      <FigureButton onOpen={() => onOpen(row)} title="Show the postings behind this bank's cash balance">
        <Money kes={row.amount_kes} />
      </FigureButton>
    ),
    align: "right",
  },
];

function PlacementsDetail({ summary }: { summary: AssetClassSummary }) {
  const router = useRouter();
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);
  const [state, setState] = useState<PlacementState>(ALL_STATES);
  const [query, setQuery] = useState("");
  const normalisedClass = summary.asset_class.trim().toLowerCase();
  const schedulable = normalisedClass === FIXED_DEPOSIT;
  const sukuk = normalisedClass === SUKUK;
  // Private credit ordinarily renders its own section in place of these rows
  // — see PrivateCreditDetail. This stays as the fallback for a summary that
  // arrives without the facility book, which leaves a facility's schedule
  // reachable from the generic row rather than not at all.
  const facility = normalisedClass === PRIVATE_CREDIT || normalisedClass === PRIVATE_FINANCING;
  const specialFund = normalisedClass === SPECIAL_FUND;

  const universe = useMemo(
    () => placementUniverse(summary.placements, summary.rolled_over_placements),
    [summary.placements, summary.rolled_over_placements],
  );
  const rolledOverCount = universe.filter(isRolledOver).length;

  // On fixed deposits, a rollover's own leg never gets a row of its own: the
  // register shows the chain once, under the placement it started as, and
  // every subsequent rollover (and what each one earned) is read from the
  // rollover chain and activity its own Profit schedule button opens. Every
  // other class still lists every leg, unchanged.
  const chainHeads = useMemo(() => universe.filter((row) => !row.rollover_of_order_number), [universe]);
  const rolledOverChainCount = chainHeads.filter(isRolledOver).length;

  const clients = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of universe) {
      if (row.client_id) seen.set(row.client_id, row.client_name || shortId(row.client_id));
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [universe]);

  /** What each client holds in this class, for the holdings table. */
  const clientHoldings = useMemo(
    () =>
      clients.map(([id, name]) => {
        const held = summary.placements.filter((row) => row.client_id === id);
        return {
          id,
          name,
          placements: held.length,
          totalKES: held.reduce((total, row) => total + row.amount_kes, 0),
        };
      }),
    [clients, summary.placements],
  );

  const custodians = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of universe) {
      seen.set(row.custodian_id, row.custodian || "Unassigned");
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [universe]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return universe.filter(
      (row) =>
        (clientID === ALL || row.client_id === clientID) &&
        (custodianID === ALL || row.custodian_id === custodianID) &&
        matchesState(row, state) &&
        (!needle ||
          [
            row.order_number,
            row.portfolio_name,
            row.client_name,
            row.custodian,
            row.counterparty,
            row.instrument_id,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [universe, clientID, custodianID, state, query]);

  // Rolled-over rows carry no money of their own into any figure on this
  // page: the placement each one became is in the same list and holds it,
  // so counting both would double it.
  const filteredTotalKES = filtered
    .filter((row) => !isRolledOver(row))
    .reduce((total, row) => total + row.amount_kes, 0);
  const filtering =
    clientID !== ALL || custodianID !== ALL || state !== ALL_STATES || query.trim() !== "";

  // What the table actually renders: every leg for every other class, but
  // on fixed deposits only each chain's own starting placement — a rollover
  // leg is reached by clicking it, not listed beside it.
  const tableRows = schedulable ? filtered.filter((row) => !row.rollover_of_order_number) : filtered;
  const tableUniverseCount = schedulable ? chainHeads.length : universe.length;

  return (
    <>
      <Grid cols={3}>
        <KpiCard label={`Total placed (${currency})`} value={<Money kes={summary.total_kes} />} />
        <KpiCard
          label={filtering ? `Filtered total (${currency})` : "Placements"}
          value={filtering ? <Money kes={filteredTotalKES} /> : summary.placements.length}
          hint={
            filtering
              ? `${filtered.length} placement(s) shown, open money only`
              : schedulable
                ? rolledOverChainCount > 0
                  ? `plus ${rolledOverChainCount} since rolled over at least once`
                  : undefined
                : rolledOverCount > 0
                  ? `open, plus ${rolledOverCount} rolled over`
                  : undefined
          }
        />
        <KpiCard label="Clients holding this class" value={clients.length} />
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

      {schedulable ? (
        <Card
          className="mt-3.5"
          title="Clients holding this class"
          action={<span className="muted">Open a client to see their profit schedule</span>}
        >
          <DataTable
            columns={clientColumns}
            rows={clientHoldings}
            rowKey={(row) => row.id}
            selectedKey={clientID || null}
            onRowClick={(row) => setClientID(clientID === row.id ? ALL : row.id)}
            empty="No client holds a placement in this class."
          />
        </Card>
      ) : null}

      <Card
        className="mt-3.5"
        title="Placements"
        action={
          sukuk ? (
            <span className="muted">Open a sukuk to see its pricing sheet</span>
          ) : schedulable ? (
            <span className="muted">Open a placement&rsquo;s profit schedule to see its rollover chain and activity too</span>
          ) : null
        }
      >
        {schedulable && rolledOverChainCount > 0 ? (
          <p className="muted mt-0">
            A placement that has since been rolled over keeps the one row it started with, marked{" "}
            <Pill tone="blue">Rolled over</Pill> — its Profit schedule button opens every rollover
            it went through since, each one&rsquo;s own schedule, and the activity recorded against
            the whole chain. The rollover legs themselves are not listed here, to avoid listing the
            same money twice.
          </p>
        ) : !schedulable && rolledOverCount > 0 ? (
          <p className="muted mt-0">
            A placement that has been rolled over stays on this list, marked{" "}
            <Pill tone="blue">Rolled over</Pill> and naming what it became. It carries no amount
            into the totals above — the placement it rolled into is on the same list and holds
            that money.
          </p>
        ) : null}
        <Toolbar>
          <SearchInput
            placeholder="Search order, portfolio, client, custodian, counterparty…"
            value={query}
            onChange={setQuery}
          />
          <span className="muted ml-auto">
            {tableRows.length} of {tableUniverseCount} placement
            {tableUniverseCount === 1 ? "" : "s"}
          </span>
        </Toolbar>
        <DataTable
          columns={placementColumns(
            currency,
            schedulable,
            sukuk,
            facility,
            specialFund,
            schedulable ? rolledOverChainCount > 0 : rolledOverCount > 0,
            () => router.refresh(),
            universe,
          )}
          rows={tableRows}
          rowKey={(row) => row.order_id}
          onRowClick={sukuk ? (row) => router.push(`/sukuk/${row.order_id}`) : undefined}
          empty="No placement matches this filter."
        />
      </Card>
    </>
  );
}

interface ClientHolding {
  id: string;
  name: string;
  placements: number;
  totalKES: number;
}

/** One row per client, each opening that client's whole profit schedule. */
const clientColumns: Column<ClientHolding>[] = [
  { header: "Client", cell: (row) => row.name },
  { header: "Placements", cell: (row) => row.placements, align: "right" },
  { header: "Placed", cell: (row) => <Money kes={row.totalKES} />, align: "right" },
  {
    header: "",
    align: "right",
    cell: (row) => (
      <ClientProfitScheduleButton
        clientID={row.id}
        clientName={row.name}
        label="Profit schedule"
      />
    ),
  },
];

const placementColumns = (
  currency: string,
  schedulable: boolean,
  isSukuk: boolean,
  isFacility: boolean,
  isSpecialFund: boolean,
  /** Only worth a column of its own once something in the class has rolled. */
  showState: boolean,
  onDistributionRecorded?: () => void,
  /** Every leg of every chain in the class — walked per row to find the
   *  rollover chain its own Profit schedule button opens. */
  universe?: AssetClassPlacement[],
): Column<AssetClassPlacement>[] => [
  { header: "Order", cell: (row) => row.order_number },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  // A sukuk's own instrument is its ISIN — called out on its own column
  // rather than folded into "Placement" below, which otherwise shows the
  // ISIN only when no counterparty was also entered.
  ...(isSukuk
    ? [{ header: "ISIN", cell: (row: AssetClassPlacement) => row.instrument_id } satisfies Column<AssetClassPlacement>]
    : []),
  { header: "Custodian", cell: (row) => row.custodian },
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
  {
    header: "Amount",
    cell: (row) => formatMoney(row.amount, row.currency || "USD"),
    align: "right",
  },
  {
    header: `Amount (${currency})`,
    cell: (row) => <Money kes={row.amount_kes} />,
    align: "right",
  },
  { header: "Rate", cell: (row) => formatPercent(row.price_rate, 2), align: "right" },
  { header: "Placed", cell: (row) => formatDate(row.placement_date) },
  {
    header: "Maturity",
    cell: (row) => (isRolledOver(row) ? `Matured ${formatDate(row.maturity_date)}` : formatDate(row.maturity_date)),
  },
  // A matured leg is still shown — it is part of what this class placed —
  // but never as though it were open money: this is the column that says so,
  // and names the placement that now holds the amount.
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
                    title={`The amount on this placement is now carried by ${row.rolled_into_order_number}`}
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
  ...(schedulable
    ? [
        {
          header: "",
          align: "right",
          cell: (row: AssetClassPlacement) => (
            <DepositProfitScheduleButton
              orderID={row.order_id}
              name={row.counterparty || row.instrument_id}
              chain={universe ? placementChain(row, universe) : undefined}
            />
          ),
        } satisfies Column<AssetClassPlacement>,
      ]
    : []),
  // A sukuk's own split editor: the row itself opens the pricing sheet, so
  // this sits beside it rather than behind it, the same way a deposit's
  // split editor lives inside its own Profit schedule dialog.
  ...(isSukuk
    ? [
        {
          header: "",
          align: "right",
          cell: (row: AssetClassPlacement) => (
            <span className="inline-flex gap-1.5">
              <SukukCouponScheduleButton orderID={row.order_id} name={row.counterparty || row.instrument_id} />
              <SukukShareSplitButton orderID={row.order_id} name={row.counterparty || row.instrument_id} />
            </span>
          ),
        } satisfies Column<AssetClassPlacement>,
      ]
    : []),
  // A facility's own equivalent: the reducing-balance repayment schedule,
  // with collect-repayment, close-facility and the profit-split editor all
  // reached from inside it — the same place a deposit's push-profit button
  // lives, for the same reason: nothing is actioned blind.
  ...(isFacility
    ? [
        {
          header: "",
          align: "right",
          cell: (row: AssetClassPlacement) => (
            <FacilityScheduleButton
              orderID={row.order_id}
              name={row.counterparty || row.instrument_id}
            />
          ),
        } satisfies Column<AssetClassPlacement>,
      ]
    : []),
  // A special fund has no per-placement action: its profit is declared for
  // the whole holding one month at a time, so it is recorded, divided and
  // posted on the fund's own monthly schedule instead.
  ...(isSpecialFund
    ? [
        {
          header: "",
          align: "right",
          cell: () => (
            <Link className="btn-secondary !py-1 !px-2 no-underline" href="/special-fund">
              Monthly schedule
            </Link>
          ),
        } satisfies Column<AssetClassPlacement>,
      ]
    : []),
  // Corrects the order's own terms — amount, dates, counterparty, the
  // class's own detail fields. Only an open placement's own terms can
  // move this way; a rolled-over or matured one keeps what it was struck
  // at, so the edit control stays off those rows rather than offer a
  // correction the server would refuse.
  {
    header: "",
    align: "right",
    cell: (row: AssetClassPlacement) =>
      row.status === "APPROVED" && !isRolledOver(row) ? (
        <OrderCaptureModal
          label="Edit"
          mode="edit"
          orderID={row.order_id}
          className="btn-secondary !py-1 !px-2"
        />
      ) : null,
  } satisfies Column<AssetClassPlacement>,
];

/* ---- Private credit: the facilities themselves ---- */

/**
 * Private credit as the desk's own workbook shows it: a line per facility
 * carrying what it will earn over its whole term, rather than what its
 * ticket said. Every other class is adequately described by an amount, a
 * rate and two dates; a facility is not.
 *
 * Every figure here is worked out from the same schedule the facility is
 * billed on — the server derives both in one place — so a total on this
 * screen and a total inside a facility's own schedule cannot disagree.
 *
 * The client and custodian filters work as they do on every other class,
 * and the totals re-sum from what is showing once one narrows them.
 */
function PrivateCreditDetail({
  summary,
  book,
}: {
  summary: AssetClassSummary;
  book: PrivateCreditBook;
}) {
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);
  const [query, setQuery] = useState("");

  const clients = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of book.facilities) {
      if (row.client_id) seen.set(row.client_id, row.client_name || shortId(row.client_id));
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [book.facilities]);

  const custodians = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of book.facilities) {
      seen.set(row.custodian_id, row.custodian || "Unassigned");
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [book.facilities]);

  const facilities = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return book.facilities.filter(
      (row) =>
        (clientID === ALL || row.client_id === clientID) &&
        (custodianID === ALL || row.custodian_id === custodianID) &&
        (!needle ||
          [row.counterparty, row.instrument_id, row.client_name, row.custodian, row.order_number, row.structure]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [book.facilities, clientID, custodianID, query]);

  const filtering = clientID !== ALL || custodianID !== ALL || query.trim() !== "";
  const sum = (pick: (row: PrivateCreditFacility) => number) =>
    Math.round(facilities.reduce((total, row) => total + pick(row), 0) * 100) / 100;

  // The own-currency totals only mean anything on a single-currency book,
  // which is what the desk actually runs. On a mixed one they are suppressed
  // rather than added up as though a dollar were a shilling — the KES
  // figures above them are the ones that cross currencies.
  const currencies = [...new Set(facilities.map((row) => row.currency))];
  const single = currencies.length === 1 ? currencies[0] : null;
  const money = (value: number) => (single ? formatMoney(value, single) : "Mixed");

  const arrears = facilities.filter((row) => row.repayments_due_unpaid > 0).length;
  const unscheduled = facilities.filter((row) => row.unscheduled);

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label={`Principal advanced (${currency})`}
          value={
            <Money kes={filtering ? sum((row) => row.principal_kes) : book.total_principal_kes} />
          }
          hint={
            filtering ? `${facilities.length} of ${book.facilities.length} facilities` : undefined
          }
        />
        <KpiCard label="Facilities" value={facilities.length} />
        <KpiCard
          label={`Outstanding Balance (${currency})`}
          value={
            <Money
              kes={filtering ? sum((row) => row.outstanding_kes) : book.total_outstanding_kes}
            />
          }
          hint="Principal not yet repaid"
        />
        <KpiCard
          label="In arrears"
          value={arrears}
          hint={arrears > 0 ? "A repayment has fallen due unpaid" : "Every repayment due is in"}
          tone={arrears > 0 ? "negative" : "positive"}
        />
      </Grid>

      <Grid cols={4} className="mt-3.5">
        <KpiCard
          label="Profit over the term"
          value={money(sum((row) => row.total_profit))}
          hint={single ? "What every facility earns to maturity" : "Facilities in more than one currency"}
        />
        <KpiCard
          label="Cost price"
          value={money(sum((row) => row.cost_price))}
          hint={single ? "Financed principal + profit" : "Facilities in more than one currency"}
        />
        <KpiCard
          label="Client share"
          value={money(sum((row) => row.total_client_share))}
          hint={single ? "Of the profit left after the custody fee" : "Facilities in more than one currency"}
        />
        <KpiCard
          label="SIBK share"
          value={money(sum((row) => row.total_firm_share))}
          hint={
            single
              ? `${formatMoney(sum((row) => row.total_custody_fee), single)} custody fee taken first`
              : "Facilities in more than one currency"
          }
        />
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
        </FormGrid>
      </Card>

      <Card
        className="mt-3.5"
        title={`${summary.asset_class} facilities`}
        action={
          <div className="flex items-center gap-2">
            <span className="muted">Open a facility to see its repayment schedule</span>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => exportFacilities(facilities)}
            >
              Excel
            </button>
          </div>
        }
      >
        <Toolbar>
          <SearchInput
            placeholder="Search facility, client, custodian, order…"
            value={query}
            onChange={setQuery}
          />
          <span className="muted ml-auto">
            {facilities.length} of {book.facilities.length} facilit
            {book.facilities.length === 1 ? "y" : "ies"}
          </span>
        </Toolbar>
        <DataTable
          columns={facilityColumns}
          rows={facilities}
          rowKey={(row) => row.order_id}
          empty="No approved facility matches this filter."
        />
      </Card>

      {unscheduled.length > 0 ? (
        <p className="muted">
          {unscheduled.length === 1 ? "One facility carries" : `${unscheduled.length} facilities carry`}{" "}
          no schedule yet, so they count towards the principal above but earn nothing in it.
          Capture the missing terms against them:{" "}
          {unscheduled
            .map((row) => `${row.counterparty || row.instrument_id} (${row.unscheduled})`)
            .join("; ")}
          .
        </p>
      ) : null}
    </>
  );
}

function exportFacilities(facilities: PrivateCreditFacility[]) {
  downloadCsv(
    "private-credit-facilities.csv",
    [
      "Facility",
      "Order",
      "Client",
      "Portfolio",
      "Custodian",
      "Structure",
      "CCY",
      "Principal",
      "Advance",
      "Financed",
      "Rate",
      "Basis",
      "Years",
      "Repayments",
      "Frequency",
      "Payment",
      "Total profit",
      "Cost price",
      "Custody fee",
      "Client share",
      "SIBK share",
      "Collected",
      "Due unpaid",
      "Outstanding",
      "Next due",
      "Final due",
      "Status",
    ],
    facilities.map((row) => [
      row.counterparty || row.instrument_id,
      row.order_number,
      row.client_name,
      row.portfolio_name,
      row.custodian,
      row.structure,
      row.currency,
      row.principal,
      row.advance,
      row.financed_principal,
      row.profit_rate,
      row.profit_basis === "reducing_balance" ? "Reducing balance" : "Flat",
      row.years,
      row.repayments,
      row.repayment_frequency,
      row.payment_per_repayment,
      row.total_profit,
      row.cost_price,
      row.total_custody_fee,
      row.total_client_share,
      row.total_firm_share,
      `${row.repayments_collected} of ${row.repayments}`,
      row.repayments_due_unpaid,
      row.outstanding,
      row.next_due,
      row.final_due,
      row.status,
    ]),
  );
}

/**
 * One row per facility, in the order the workbook reads: what it is, what
 * was lent, what it earns, how it repays, and how far through it is.
 */
const facilityColumns: Column<PrivateCreditFacility>[] = [
  {
    header: "Facility",
    cell: (row) => (
      <>
        <div className="font-semibold">{row.counterparty || row.instrument_id}</div>
        <div className="muted">{row.order_number}</div>
      </>
    ),
  },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Structure", cell: (row) => row.structure || "—" },
  {
    header: "Principal",
    align: "right",
    cell: (row) => (
      <>
        <div>{formatMoney(row.principal, row.currency)}</div>
        {row.advance > 0 ? (
          <div className="muted">{formatMoney(row.advance, row.currency)} advanced</div>
        ) : null}
      </>
    ),
  },
  {
    header: "Total profit",
    align: "right",
    cell: (row) =>
      row.unscheduled ? (
        <span className="muted" title={row.unscheduled}>
          No schedule
        </span>
      ) : (
        <>
          <div>{formatMoney(row.total_profit, row.currency)}</div>
          <div className="muted">{formatMoney(row.cost_price, row.currency)} cost price</div>
        </>
      ),
  },
  { header: "Rate", align: "right", cell: (row) => formatPercent(row.profit_rate, 2) },
  {
    header: "Period",
    cell: (row) => (
      <>
        <div>
          {row.years} year{row.years === 1 ? "" : "s"}
          {row.profit_basis === "reducing_balance" ? " · reducing" : ""}
        </div>
        <div className="muted">
          {formatDate(row.disbursed_on)} → {formatDate(row.final_due)}
        </div>
      </>
    ),
  },
  {
    header: "Repayments",
    align: "right",
    cell: (row) => (
      <>
        <div>
          {row.repayments_collected} / {row.repayments}
        </div>
        <div className="muted">{row.repayment_frequency.toLowerCase()}</div>
      </>
    ),
  },
  {
    header: "Payment",
    align: "right",
    cell: (row) =>
      row.unscheduled ? "—" : formatMoney(row.payment_per_repayment, row.currency),
  },
  {
    header: "Split",
    align: "right",
    cell: (row) =>
      `${formatPercent(row.client_share_pct, 0)} / ${formatPercent(row.firm_share_pct, 0)}`,
  },
  {
    header: "Outstanding",
    align: "right",
    cell: (row) => formatMoney(row.outstanding, row.currency),
  },
  {
    header: "State",
    cell: (row) =>
      row.repayments_due_unpaid > 0 ? (
        <Pill tone="amber">{row.repayments_due_unpaid} due unpaid</Pill>
      ) : (
        <StatusPill status={row.status} />
      ),
  },
  {
    header: "",
    align: "right",
    cell: (row) => (
      <span className="inline-flex items-center gap-1.5">
        <FacilityScheduleButton
          orderID={row.order_id}
          name={row.counterparty || row.instrument_id}
        />
        {row.status === "APPROVED" ? (
          <OrderCaptureModal
            label="Edit"
            mode="edit"
            orderID={row.order_id}
            className="btn-secondary !py-1 !px-2"
          />
        ) : null}
      </span>
    ),
  },
];
