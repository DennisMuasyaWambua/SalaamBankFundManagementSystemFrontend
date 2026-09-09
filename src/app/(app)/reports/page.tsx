import type { Metadata } from "next";
import { DataSourceNote, MenuCard } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { REPORTS } from "@/lib/demo/reporting";

export const metadata: Metadata = { title: "Reports | Salaam Fund Management" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reporting Centre"
        description="Generate management, client, fund, accounting and regulatory reports from the same data."
        actions={<DataSourceNote endpoint="POST /api/reports/{type}" />}
      />

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map((report) => (
          <MenuCard
            key={report.title}
            title={report.title}
            description={report.description}
            action={
              <button type="button" className="btn-secondary" disabled>
                Generate
              </button>
            }
          />
        ))}
      </div>
    </>
  );
}
