import type { Metadata } from "next";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { AccountingSummary, LedgerAccount, PortfolioSummary } from "@/lib/types";
import { AccountingWorkspace } from "./accounting-workspace";
import type { PortfolioOption } from "./funds-panels";

export const metadata: Metadata = { title: "Accounting | Salaam Fund Management" };

/**
 * The hub's shell is rendered server-side with the three things every tab
 * needs — the KPI totals, the portfolios a movement can belong to and the
 * chart of accounts a journal can address. Each tab then loads its own panel.
 *
 * Client options are derived from portfolios rather than fetched from
 * /api/clients, so a role with accounting:read but not clients:read still gets
 * a working statement picker.
 */
export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const [summary, portfolios, accounts] = await Promise.all([
    getFromBackend<AccountingSummary>(BACKEND_ROUTES.accounting.summary),
    getFromBackend<PortfolioSummary[]>(BACKEND_ROUTES.portfolios.list),
    getFromBackend<LedgerAccount[]>(BACKEND_ROUTES.accounting.accounts),
  ]);

  if (summary.forbidden) {
    return (
      <>
        <PageHeader
          title="Accounting"
          description="Client money, investments, income, fees and the general ledger."
        />
        <ApiErrorPanel error={summary.error} forbidden />
      </>
    );
  }

  const options: PortfolioOption[] = (portfolios.data ?? []).map((portfolio) => ({
    id: portfolio.id,
    name: portfolio.name,
    clientId: portfolio.client_id,
    clientName: portfolio.client_name,
  }));

  return (
    <>
      <AccountingWorkspace
        initialSummary={summary.data}
        portfolios={options}
        accounts={accounts.data ?? []}
        initialTab={tab}
      />
      <ApiErrorPanel error={summary.error} />
    </>
  );
}
