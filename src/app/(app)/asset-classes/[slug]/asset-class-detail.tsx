"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import {
  ClientProfitScheduleButton,
  DepositProfitScheduleButton,
} from "@/components/investments/profit-schedule";
import { FacilityScheduleButton } from "@/components/investments/facility-schedule";
import { useCurrency } from "@/components/currency/currency-context";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormGrid, Select } from "@/components/ui/form";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import type { AssetClassPlacement, AssetClassSummary, CustodianCashBalance } from "@/lib/types";

const ALL = "";

/** The one class whose placements earn a month-by-month profit schedule. */
const FIXED_DEPOSIT = "fixed deposit";
/** The one class whose placements open their own pricing detail page. */
const SUKUK = "sukuk";
/**
 * The one class whose placements are financing facilities, each with its own
 * reducing-balance repayment schedule. "Private Financing" is the name the
 * class went by before it was renamed — orders raised under it are still on
 * the book and still belong here; see isPrivateFinancingClass on the Go side.
 */
const PRIVATE_CREDIT = "private credit";
const PRIVATE_FINANCING = "private financing";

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
  return <PlacementsDetail summary={summary} />;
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
  return (
    <>
      <Grid cols={2}>
        <KpiCard label={`Total cash (${currency})`} value={<Money kes={summary.total_kes} />} />
        <KpiCard label="Custodian accounts" value={balances.length} />
      </Grid>
      <Card className="mt-3.5" title="Cash by custodian">
        <DataTable
          columns={custodianBalanceColumns(currency)}
          rows={balances}
          rowKey={(row) => row.custodian_id || row.custodian}
          empty="No custodian holds any cash."
        />
      </Card>
    </>
  );
}

const custodianBalanceColumns = (currency: string): Column<CustodianCashBalance>[] => [
  { header: "Custodian account", cell: (row) => row.custodian },
  {
    header: `Cash balance (${currency})`,
    cell: (row) => <Money kes={row.amount_kes} />,
    align: "right",
  },
];

function PlacementsDetail({ summary }: { summary: AssetClassSummary }) {
  const router = useRouter();
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);
  const normalisedClass = summary.asset_class.trim().toLowerCase();
  const schedulable = normalisedClass === FIXED_DEPOSIT;
  const sukuk = normalisedClass === SUKUK;
  const facility = normalisedClass === PRIVATE_CREDIT || normalisedClass === PRIVATE_FINANCING;

  const clients = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of summary.placements) {
      if (row.client_id) seen.set(row.client_id, row.client_name || shortId(row.client_id));
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [summary.placements]);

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
    for (const row of summary.placements) {
      seen.set(row.custodian_id, row.custodian || "Unassigned");
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [summary.placements]);

  const filtered = useMemo(
    () =>
      summary.placements.filter(
        (row) =>
          (clientID === ALL || row.client_id === clientID) &&
          (custodianID === ALL || row.custodian_id === custodianID),
      ),
    [summary.placements, clientID, custodianID],
  );

  const filteredTotalKES = filtered.reduce((total, row) => total + row.amount_kes, 0);
  const filtering = clientID !== ALL || custodianID !== ALL;

  return (
    <>
      <Grid cols={3}>
        <KpiCard label={`Total placed (${currency})`} value={<Money kes={summary.total_kes} />} />
        <KpiCard
          label={filtering ? `Filtered total (${currency})` : "Placements"}
          value={filtering ? <Money kes={filteredTotalKES} /> : filtered.length}
          hint={filtering ? `${filtered.length} placement(s)` : undefined}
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
        action={sukuk ? <span className="muted">Open a sukuk to see its pricing sheet</span> : null}
      >
        <DataTable
          columns={placementColumns(currency, schedulable, sukuk, facility)}
          rows={filtered}
          rowKey={(row) => row.order_id}
          onRowClick={sukuk ? (row) => router.push(`/sukuk/${row.order_id}`) : undefined}
          empty="No approved placement matches this filter."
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
): Column<AssetClassPlacement>[] => [
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  // A sukuk's own instrument is its ISIN — called out on its own column
  // rather than folded into "Placement" below, which otherwise shows the
  // ISIN only when no counterparty was also entered.
  ...(isSukuk
    ? [{ header: "ISIN", cell: (row: AssetClassPlacement) => row.instrument_id } satisfies Column<AssetClassPlacement>]
    : []),
  { header: "Custodian", cell: (row) => row.custodian },
  { header: "Placement", cell: (row) => row.counterparty || row.instrument_id },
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
  { header: "Maturity", cell: (row) => formatDate(row.maturity_date) },
  ...(schedulable
    ? [
        {
          header: "",
          align: "right",
          cell: (row: AssetClassPlacement) => (
            <DepositProfitScheduleButton
              orderID={row.order_id}
              name={row.counterparty || row.instrument_id}
            />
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
];
