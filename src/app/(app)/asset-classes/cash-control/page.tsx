import type { Metadata } from "next";
import Link from "next/link";
import { CashControlAccountCard } from "@/components/accounting/cash-control-account";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Cash Control | Salaam Fund Management" };

/**
 * The cash control account, as its own segment of the investment universe.
 *
 * A static route deliberately placed beside [slug]: every other segment here
 * is an asset class resolved from the register, and this one is not a class
 * at all — it is the control account those classes draw their cash from. Next
 * resolves a static segment ahead of the dynamic one, so this never reaches
 * the asset-class lookup that would not find it.
 */
export default function CashControlPage() {
  return (
    <>
      <PageHeader
        title="Cash Control"
        description="Every custody cash account consolidated into one running balance: what the accounts held at the opening date, then every debit and credit since — placements out, liquidations and profit in, fees out — each named by the asset class that caused it and by the account on the other side of it."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/asset-classes/cash-control" />
            <Link className="btn-secondary no-underline" href="/asset-classes">
              ← Investment universe
            </Link>
          </>
        }
      />
      <CashControlAccountCard />
    </>
  );
}
