import type { Metadata } from "next";
import { Card, SplitGrid } from "@/components/ui/card";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { RECONCILIATION, type DemoReconciliation } from "@/lib/demo/operations";

export const metadata: Metadata = { title: "Custody & Reconciliation | Salaam Fund Management" };

const columns: Column<DemoReconciliation>[] = [
  { header: "Account / Security", cell: (row) => row.account },
  { header: "Internal", cell: (row) => row.internal, align: "right" },
  { header: "External", cell: (row) => row.external, align: "right" },
  { header: "Difference", cell: (row) => row.difference, align: "right" },
  { header: "Reason", cell: (row) => row.reason },
  {
    header: "Action",
    cell: (row) =>
      row.matched ? (
        <Pill tone="green">Matched</Pill>
      ) : (
        <button type="button" className="btn-secondary" disabled>
          Investigate
        </button>
      ),
  },
];

export default function CustodyPage() {
  return (
    <>
      <PageHeader
        title="Custody & Reconciliation"
        description="Reconcile bank, custodian cash and securities against the internal ledger."
        actions={
          <>
            <DataSourceNote endpoint="POST /api/reconciliation/run" />
            <button type="button" className="btn-primary" disabled>
              Run Reconciliation
            </button>
          </>
        }
      />

      <SplitGrid>
        <Card title="Custodian 1">
          <div className="value">KSh 1.24B</div>
          <Pill tone="green">98.7% Matched</Pill>
        </Card>
        <Card title="Custodian 2">
          <div className="value">KSh 0.90B</div>
          <Pill tone="amber">2 Exceptions</Pill>
        </Card>
      </SplitGrid>

      <Card className="mt-3.5">
        <DataTable columns={columns} rows={RECONCILIATION} rowKey={(row) => row.account} />
      </Card>
    </>
  );
}
