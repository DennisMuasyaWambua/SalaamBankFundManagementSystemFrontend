import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/charts";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { RISK_LIMITS, type DemoRiskLimit } from "@/lib/demo/control";

export const metadata: Metadata = { title: "Risk & Limits | Salaam Fund Management" };

const columns: Column<DemoRiskLimit>[] = [
  { header: "Risk Limit", cell: (row) => row.limitName },
  { header: "Limit", cell: (row) => row.limit, align: "right" },
  { header: "Current", cell: (row) => row.current, align: "right" },
  {
    header: "Utilisation",
    cell: (row) => (
      <div className="flex items-center gap-2 min-w-[140px]">
        <div className="flex-1">
          <ProgressBar value={row.utilisation} />
        </div>
        <span>{row.utilisation}%</span>
      </div>
    ),
  },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function RiskPage() {
  return (
    <>
      <PageHeader
        title="Risk & Limits"
        description="Automated pre-trade and post-trade monitoring against approved limits."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/risk/limits" />
            <button type="button" className="btn-secondary" disabled>
              Limit Report
            </button>
          </>
        }
      />

      <Card>
        <DataTable columns={columns} rows={RISK_LIMITS} rowKey={(row) => row.limitName} />
      </Card>
    </>
  );
}
