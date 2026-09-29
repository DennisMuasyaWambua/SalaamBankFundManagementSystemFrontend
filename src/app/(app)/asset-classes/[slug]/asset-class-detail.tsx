"use client";

import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { useCurrency } from "@/components/currency/currency-context";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormGrid, Select } from "@/components/ui/form";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import type { AssetClassPlacement, AssetClassSummary } from "@/lib/types";

const ALL = "";

/**
 * The class's placements, with two independent filters: narrow to one
 * client, one custodian, or both. The total re-sums from what is currently
 * shown rather than trusting the book-wide figure once a filter narrows it.
 */
export function AssetClassDetail({ summary }: { summary: AssetClassSummary }) {
  const { currency } = useCurrency();
  const [clientID, setClientID] = useState(ALL);
  const [custodianID, setCustodianID] = useState(ALL);

  const clients = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of summary.placements) {
      if (row.client_id) seen.set(row.client_id, row.client_name || shortId(row.client_id));
    }
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [summary.placements]);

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

      <Card className="mt-3.5" title="Placements">
        <DataTable
          columns={placementColumns(currency)}
          rows={filtered}
          rowKey={(row) => row.order_id}
          empty="No approved placement matches this filter."
        />
      </Card>
    </>
  );
}

const placementColumns = (currency: string): Column<AssetClassPlacement>[] => [
  { header: "Portfolio", cell: (row) => row.portfolio_name || shortId(row.portfolio_id) },
  { header: "Client", cell: (row) => row.client_name || shortId(row.client_id) },
  { header: "Custodian", cell: (row) => row.custodian },
  { header: "Placement", cell: (row) => row.counterparty || row.instrument_id },
  {
    header: "Amount",
    cell: (row) => formatMoney(row.amount, row.currency || "KES"),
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
];
