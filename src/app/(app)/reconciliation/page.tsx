import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { Portfolio, Reconciliation, ReconciliationBreak } from "@/lib/types";
import { ReconciliationWorkspace } from "./reconciliation-workspace";

export const metadata: Metadata = { title: "Trust Reconciliation | Salaam Fund Management" };

/**
 * Proving the book against the bank — the control Conduct of Business
 * regulations 28 to 30 are actually about.
 *
 * Client money sits in trust accounts, and the only evidence it is all still
 * there is that the bank's statement and the firm's ledger say the same thing
 * about the same account on the same day. Two things follow, and both are
 * enforced by the server rather than by this screen: a reconciliation signed
 * off by whoever prepared it is not evidence of anything, and a break closed
 * without a written explanation is a break nobody investigated.
 */
export default async function ReconciliationPage() {
  const [reconciliations, breaks, portfolios] = await Promise.all([
    getFromBackend<Reconciliation[]>(BACKEND_ROUTES.reconciliation.list),
    getFromBackend<ReconciliationBreak[]>(
      `${BACKEND_ROUTES.reconciliation.breaks}?status=OPEN_ANY`,
    ),
    getFromBackend<Portfolio[]>(BACKEND_ROUTES.portfolios.list),
  ]);

  if (reconciliations.forbidden) {
    return (
      <>
        <PageHeader
          title="Trust Reconciliation"
          description="The book against the bank."
        />
        <ApiErrorPanel error={reconciliations.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Trust Reconciliation"
        description="The bank's record of client money against the firm's. Matching is deliberately conservative — an exact amount within three business days, and everything else left for a person, because a matcher that pairs figures because they agree is how a reconciliation comes out clean while the money is in the wrong place."
        actions={<DataSourceNote live endpoint="POST /api/reconciliation/cash/run" />}
      />

      <ApiErrorPanel error={reconciliations.error} />

      <ReconciliationWorkspace
        reconciliations={reconciliations.data ?? []}
        openBreaks={breaks.data ?? []}
        portfolios={portfolios.data ?? []}
      />
    </>
  );
}
