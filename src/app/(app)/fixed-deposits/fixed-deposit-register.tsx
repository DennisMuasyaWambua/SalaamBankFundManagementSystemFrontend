"use client";

import { useMemo, useState } from "react";
import { useCurrency } from "@/components/currency/currency-context";
import { Money } from "@/components/currency/currency-switcher";
import { DepositProfitScheduleButton } from "@/components/investments/profit-schedule";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormGrid, Select } from "@/components/ui/form";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import type { AssetClassPlacement, AssetClassSummary } from "@/lib/types";

const ALL = "";

/**
 * Every Wakala fixed deposit on the book, with its own profit schedule a
 * click away: the month-by-month gross profit, the withholding tax, custody
 * fee, VAT and excise that come off it, and the split between the client and
 * the firm over the placement's whole term.
 */
export function FixedDepositRegister({ summary }: { summary: AssetClassSummary }) {
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);

  const clients = useMemo(() => uniqueBy(summary.placements, "client"), [summary.placements]);
  const custodians = useMemo(() => uniqueBy(summary.placements, "custodian"), [summary.placements]);

  const rows = useMemo(
    () =>
      summary.placements.filter(
        (row) =>
          (clientID === ALL || row.client_id === clientID) &&
          (custodianID === ALL || row.custodian_id === custodianID),
      ),
    [summary.placements, clientID, custodianID],
  );

  const placed = rows.reduce((total, row) => total + row.amount_kes, 0);
  // Weighted on what was actually placed, so a large deposit counts for more
  // than a small one — the plain average of the rates would not.
  const weightedRate = placed
    ? rows.reduce((total, row) => total + row.price_rate * row.amount_kes, 0) / placed
    : 0;
  const maturingSoon = rows
    .filter((row) => withinDays(row.maturity_date, 30))
    .reduce((total, row) => total + row.amount_kes, 0);

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label={`Placed (${currency})`}
          value={<Money kes={placed} />}
          hint={`${rows.length} placement(s)`}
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
        </FormGrid>
      </Card>

      <Card
        className="mt-3.5"
        title="Placements"
        action={<span className="muted">Open a placement for its month-by-month profit</span>}
      >
        <DataTable
          columns={columns(currency)}
          rows={rows}
          rowKey={(row) => row.order_id}
          empty="No approved placement matches this filter. Raise one with ＋ New Placement."
        />
      </Card>
    </>
  );
}

const columns = (currency: string): Column<AssetClassPlacement>[] => [
  { header: "Placement", cell: (row) => row.counterparty || row.instrument_id },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Custodian", cell: (row) => row.custodian },
  {
    header: "Principal",
    cell: (row) => formatMoney(row.amount, row.currency || "KES"),
    align: "right",
  },
  {
    header: `Principal (${currency})`,
    cell: (row) => <Money kes={row.amount_kes} />,
    align: "right",
  },
  { header: "Rate", cell: (row) => formatPercent(row.price_rate, 2), align: "right" },
  { header: "Start", cell: (row) => formatDate(row.placement_date) },
  { header: "Maturity", cell: (row) => formatDate(row.maturity_date) },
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
