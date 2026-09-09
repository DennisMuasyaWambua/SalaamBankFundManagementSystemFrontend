import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { CheckLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { IPS_MANDATES, type DemoIps } from "@/lib/demo/setup";

export const metadata: Metadata = { title: "IPS & Mandates | Salaam Fund Management" };

const columns: Column<DemoIps>[] = [
  { header: "IPS", cell: (row) => row.ips },
  { header: "Portfolio", cell: (row) => row.portfolio },
  { header: "Min Cash", cell: (row) => row.minCash, align: "right" },
  { header: "Sukuk Max", cell: (row) => row.sukukMax, align: "right" },
  { header: "Property Max", cell: (row) => row.propertyMax, align: "right" },
  { header: "Financing Max", cell: (row) => row.financingMax, align: "right" },
  { header: "Review", cell: (row) => row.review },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

export default function IpsPage() {
  return (
    <>
      <PageHeader
        title="IPS & Mandates"
        description="Capture investment policy rules once and enforce them automatically during every transaction."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/ips (models.IPSMandate)" />
            <button type="button" className="btn-primary" disabled>
              ＋ New IPS
            </button>
          </>
        }
      />

      <Card>
        <DataTable columns={columns} rows={IPS_MANDATES} rowKey={(row) => row.ips} />
      </Card>

      <Card title="Rule Engine Example" className="mt-3.5">
        <CheckLine>
          Before a KSh 100M Sukuk order, the system checks available cash, issuer concentration,
          Sukuk allocation, client mandate and Shariah eligibility.
        </CheckLine>
        <CheckLine>
          If a limit is breached, execution is blocked or escalated according to configured
          authority.
        </CheckLine>
      </Card>
    </>
  );
}
