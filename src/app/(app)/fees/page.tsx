import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { FeeAccrualState, MandateFeeTerms, Portfolio } from "@/lib/types";
import { FeesWorkspace } from "./fees-workspace";

export const metadata: Metadata = { title: "Fees & Billing | Salaam Fund Management" };

/**
 * What the firm charges for running each mandate, and the accrual that makes
 * a fee a liability of the portfolio as it is earned rather than a surprise
 * when the invoice is raised.
 *
 * Two rules on this screen are the server's, and both are the fix for a way
 * fee accruals go wrong. A schedule is never edited: changing a fee closes
 * the current row and opens a new one, because a fee charged last month was
 * charged under the terms in force then and an edited row would restate it.
 * And the terms are resolved per day, not per run — a rate that changes on
 * the first of the month does not touch the last day of the previous one.
 */
export default async function FeesPage() {
  const [terms, accruals, portfolios] = await Promise.all([
    getFromBackend<MandateFeeTerms[]>(BACKEND_ROUTES.fees.terms),
    getFromBackend<FeeAccrualState[]>(BACKEND_ROUTES.fees.accruals),
    getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list),
  ]);

  if (terms.forbidden) {
    return (
      <>
        <PageHeader
          title="Fees & Billing"
          description="What each mandate is charged, and what has been accrued."
        />
        <ApiErrorPanel error={terms.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Fees & Billing"
        description="The fee schedule each mandate is charged under, and the accrual that makes it a liability day by day. A schedule is never edited — changing a fee closes the current terms and opens new ones, so a fee charged last month still reads under the terms in force then."
        actions={<DataSourceNote live endpoint="GET /api/fees/terms" />}
      />

      <ApiErrorPanel error={terms.error} />

      <FeesWorkspace
        terms={terms.data ?? []}
        accruals={accruals.data ?? []}
        portfolios={portfolios.data ?? []}
      />
    </>
  );
}
