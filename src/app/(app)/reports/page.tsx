import type { Metadata } from "next";
import Link from "next/link";
import { DataSourceNote, MenuCard } from "@/components/ui/feedback";
import { ReportLink } from "@/components/ui/gated";
import { ReportScopePicker } from "@/components/reports/report-scope-picker";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Reports | Salaam Fund Management" };

interface ReportItem {
  title: string;
  description: string;
  kind: string;
  signPath?: string;
  reportPath?: string;
  /** Show the General / By-client scope picker instead of a plain link. */
  scoped?: boolean;
}

const REPORTS: Array<ReportItem> = [
  {
    title: "Management Pack",
    description: "AUM, invested and cash totals, client and portfolio counts, allocation by asset class.",
    kind: "management-pack",
    signPath: "/sign?document=management-pack",
  },
  {
    title: "Portfolio Statement",
    description: "Every portfolio with its client, mandate, custodian, manager, AUM and cash.",
    kind: "portfolios",
    reportPath: "/reports/portfolios",
    scoped: true,
  },
  {
    title: "Fund Statement",
    description: "Every fund's participating clients, asset mix and holdings by valuation date.",
    kind: "funds",
    reportPath: "/reports/funds",
    scoped: true,
  },
  {
    title: "Client Register",
    description: "Client profiles with type, onboarding status, risk tolerance and KYC progress.",
    kind: "clients",
  },
  {
    title: "Order Blotter",
    description: "All orders with amount, rate, status, approval stage, maker and maturity.",
    kind: "orders",
  },
  {
    title: "Cash Position",
    description: "Cash per portfolio and how much of it approved orders have committed.",
    kind: "cash",
  },
  {
    title: "Maturity Report",
    description: "Dated approved instruments bucketed 0-30, 31-90 and 90+ days.",
    kind: "maturity",
  },
  {
    title: "KYC Statement",
    description: "Document completeness and verification outcome per client, for CMA reporting.",
    kind: "kyc-compliance",
    reportPath: "/reports/kyc",
    scoped: true,
  },
  {
    title: "AML Completeness",
    // TODO: confirm whether the backend has (or should get) a report kind
    // distinct from "kyc-compliance" for AML specifically — right now this
    // reuses the combined kind until that's split server-side too.
    description: "Screening coverage and outstanding AML checks across the client register.",
    kind: "kyc-compliance",
  },
  {
    title: "Approval Register",
    description: "Every approval with its stage, checker, approver and decision time.",
    kind: "approvals",
    signPath: "/sign?document=approval-register",
  },
];

export default function ReportsPage() {
  return (
    <>
      <PageHeader
        title="Reporting Centre"
        description="Generate management, client, fund, accounting and regulatory reports from the same data."
        actions={<DataSourceNote live endpoint="GET /api/reports/{kind}" />}
      />

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map((report) => (
          <MenuCard
            key={report.title}
            title={report.title}
            description={report.description}
            action={
              <div className="flex flex-col gap-2">
                <ReportLink kind={report.kind} label="Generate CSV" />

                {report.scoped && report.reportPath ? (
                  <ReportScopePicker basePath={report.reportPath} label="View & Sign" />
                ) : (
                  <>
                    {report.reportPath && (
                      <Link
                        href={report.reportPath}
                        className="btn-secondary text-xs text-center no-underline inline-block"
                      >
                        View & Sign
                      </Link>
                    )}
                    {report.signPath && (
                      <Link
                        href={report.signPath}
                        className="btn-secondary text-xs text-center no-underline inline-block"
                      >
                        Authorize & Sign
                      </Link>
                    )}
                  </>
                )}
              </div>
            }
          />
        ))}

        <MenuCard
          title="Custodian Reconciliation"
          description="Ledger against the positions approved orders imply, run on demand."
          action={
            <Link href="/custody" className="btn-secondary no-underline inline-block">
              Open
            </Link>
          }
        />

        <MenuCard
          title="CMA Capital Adequacy"
          description="SIBK's own Risk-Based Capital Adequacy return, filed with the Capital Markets Authority each period."
          action={
            <Link href="/reports/cma" className="btn-secondary no-underline inline-block">
              Open
            </Link>
          }
        />
      </div>

      <p className="muted mt-4">
        Every export is built from live records — nothing here is generated from placeholder
        figures. Shariah screening and profit attribution are not exported yet because neither is
        recorded in the data model.
      </p>
    </>
  );
}