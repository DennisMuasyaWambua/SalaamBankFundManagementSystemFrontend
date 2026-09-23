import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { FundView } from "@/lib/types";
import { FundRegister } from "./fund-register";

export const metadata: Metadata = { title: "Funds | Salaam Fund Management" };

/**
 * The fund register. A fund is the vehicle: clients participate in it, it may
 * hold a defined set of asset classes, and it is valued on a date to produce
 * the holdings report the custodian extract mirrors.
 */
export default async function FundsPage() {
  const funds = await getFromBackend<FundView[]>(BACKEND_ROUTES.funds.list);

  if (funds.forbidden) {
    return (
      <>
        <PageHeader title="Funds" description="The fund register." />
        <ApiErrorPanel error={funds.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Funds"
        description="A fund and its holdings are opened together: the scheme, what it holds line by line, and the date the statement is as at. Admitting a client runs the same eligibility gate a portfolio does — joining a fund is placing money."
        actions={<DataSourceNote live endpoint="GET /api/funds" />}
      />
      <ApiErrorPanel error={funds.error} />
      <FundRegister funds={funds.data ?? []} />
    </>
  );
}
