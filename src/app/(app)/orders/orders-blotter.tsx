"use client";

import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { useCurrency } from "@/components/currency/currency-context";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { FilterSelect, SearchInput, Toolbar } from "@/components/ui/toolbar";
import { formatMoney, shortId } from "@/lib/format";
import type { OrderSummary } from "@/lib/types";
import { OrderActions } from "./order-actions";

const ALL_CLASSES = "All asset classes";
const ALL_STATUS = "All statuses";

/**
 * Every class's execution in one blotter. The classes differ in how an order
 * is captured, not in what it becomes: each is an order against a portfolio,
 * so they list, filter and total together here, with the terms peculiar to
 * each class carried in its own column rather than a table of its own.
 */
export function OrdersBlotter({ orders }: { orders: OrderSummary[] }) {
  const { currency } = useCurrency();
  const [assetClass, setAssetClass] = useState(ALL_CLASSES);
  const [status, setStatus] = useState(ALL_STATUS);
  const [query, setQuery] = useState("");

  const assetClasses = useMemo(
    () => [
      ALL_CLASSES,
      ...new Set(orders.map((row) => row.asset_class).filter((name): name is string => !!name)),
    ],
    [orders],
  );
  const statuses = useMemo(
    () => [ALL_STATUS, ...new Set(orders.map((row) => row.status).filter(Boolean))],
    [orders],
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return orders.filter(
      (row) =>
        (assetClass === ALL_CLASSES || row.asset_class === assetClass) &&
        (status === ALL_STATUS || row.status === status) &&
        (!needle ||
          [row.order_number, row.instrument_id, row.counterparty, row.portfolio_name, row.maker_name]
            .join(" ")
            .toLowerCase()
            .includes(needle)),
    );
  }, [orders, assetClass, status, query]);

  return (
    <>
      <Toolbar>
        <SearchInput
          placeholder="Search order number, instrument, counterparty, portfolio"
          value={query}
          onChange={setQuery}
        />
        <FilterSelect
          label="Asset class"
          options={assetClasses}
          value={assetClass}
          onChange={setAssetClass}
        />
        <FilterSelect label="Status" options={statuses} value={status} onChange={setStatus} />
        <span className="muted ml-auto">
          {rows.length} of {orders.length} order{orders.length === 1 ? "" : "s"}
        </span>
      </Toolbar>

      <DataTable
        columns={columns(currency)}
        rows={rows}
        rowKey={(row) => row.id}
        empty={
          orders.length
            ? "No order matches this filter."
            : "No orders raised yet."
        }
      />
    </>
  );
}

const columns = (currency: string): Column<OrderSummary>[] => [
  { header: "Order", cell: (row) => row.order_number || shortId(row.id) },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Asset class", cell: (row) => row.asset_class || <span className="muted">—</span> },
  {
    header: "Instrument",
    cell: (row) => (
      <>
        <span>{row.instrument_id}</span>
        {row.counterparty ? <div className="muted">{row.counterparty}</div> : null}
      </>
    ),
  },
  { header: "Side", cell: (row) => row.side },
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
  { header: "Price/Rate", cell: (row) => row.price_rate || "—", align: "right" },
  { header: "Terms", cell: (row) => <TermsCell order={row} /> },
  { header: "Maker", cell: (row) => row.maker_name || "—" },
  { header: "Stage", cell: (row) => <StageCell order={row} /> },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  { header: "Action", cell: (row) => <OrderActions order={row} /> },
];

/** What this order carries that only its own asset class asks for. */
function TermsCell({ order }: { order: OrderSummary }) {
  const entries = Object.entries(order.details ?? {}).filter(([, value]) => value);
  if (!entries.length) return <span className="muted">—</span>;
  return (
    <div className="grid gap-0.5">
      {entries.map(([key, value]) => (
        <div key={key}>
          <span className="muted">{labelFor(key)}: </span>
          {value}
        </div>
      ))}
    </div>
  );
}

/** A detail key read back as words, for a class whose spec is not loaded here. */
function labelFor(key: string): string {
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function StageCell({ order }: { order: OrderSummary }) {
  const stage = order.approval?.stage;
  if (!stage) return <span className="muted">—</span>;
  if (stage === "APPROVED") return <Pill tone="green">Approved</Pill>;
  if (stage === "REJECTED") return <Pill tone="red">Rejected</Pill>;
  return <Pill tone="amber">{stage === "CHECKER" ? "Awaiting checker" : "Awaiting approver"}</Pill>;
}
