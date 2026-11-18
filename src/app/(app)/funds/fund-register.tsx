"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import type { FundView } from "@/lib/types";
import { NewFundModal } from "./new-fund-modal";

export function FundRegister({ funds }: { funds: FundView[] }) {
  const router = useRouter();

  const totals = useMemo(
    () => ({
      aum: funds.reduce((sum, fund) => sum + fund.aum_usd, 0),
      active: funds.filter((fund) => fund.status === "ACTIVE").length,
      participants: funds.reduce((sum, fund) => sum + fund.participant_count, 0),
      breaches: funds.reduce(
        (sum, fund) => sum + fund.class_mix.filter((row) => !row.within_band).length,
        0,
      ),
    }),
    [funds],
  );

  const columns: Column<FundView>[] = [
    {
      header: "Fund",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.code}</span>
          <div className="muted">{row.name}</div>
        </>
      ),
    },
    { header: "Type", cell: (row) => row.fund_type.toLowerCase() },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    { header: "Participants", align: "right", cell: (row) => row.participant_count },
    { header: "AUM", align: "right", cell: (row) => <Money kes={row.aum_usd} /> },
    {
      header: "Last valued",
      cell: (row) => (row.last_valuation_on ? formatDate(row.last_valuation_on) : "Never"),
    },
    {
      header: "Within bands",
      cell: (row) => {
        const outside = row.class_mix.filter((mix) => !mix.within_band).length;
        if (!row.class_mix.length) return <span className="muted">Nothing held</span>;
        return outside ? (
          <Pill tone="amber">{`${outside} class${outside === 1 ? "" : "es"} outside`}</Pill>
        ) : (
          <Pill tone="green">All</Pill>
        );
      },
    },
    { header: "Custodian", cell: (row) => row.custodian || "—" },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Funds" value={funds.length} hint={`${totals.active} active`} />
        <KpiCard label="Total AUM" value={<Money kes={totals.aum} />} hint="From the last final valuation of each" />
        <KpiCard label="Participating clients" value={totals.participants} />
        <KpiCard
          label="Classes outside their band"
          value={totals.breaches}
          tone={totals.breaches ? "negative" : "neutral"}
          hint="Flagged at valuation, never blocked"
        />
      </Grid>

      <Card title="Funds" action={<NewFundModal />}>
        <DataTable
          columns={columns}
          rows={funds}
          rowKey={(row) => row.id}
          empty="No funds yet. Create one to start admitting clients and recording holdings."
          onRowClick={(row) => router.push(`/funds/${row.id}`)}
        />
      </Card>

    </>
  );
}
