import type { Metadata } from "next";
import Link from "next/link";
import { SuitabilityMatrixCard } from "@/components/compliance/suitability-matrix";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { SuitabilityRule } from "@/lib/types";

export const metadata: Metadata = { title: "Rules & Configuration | Salaam Fund Management" };

/**
 * The guide names four things here: AML scoring, the risk profile
 * questionnaire, fee schedules and firm-level limits.
 *
 * Three of those already have screens of their own, built before this one
 * and in daily use — so they are linked rather than rendered again. A second
 * copy of the AML grid or the Board's limits would be two places to change
 * one rule, which is the thing this system has already had to clean up once.
 *
 * What was genuinely missing is the suitability matrix: the rules behind
 * reg 4's suitability check, held as data and read by every pre-trade check,
 * with a complete API and permissions on the Go side and no screen that
 * ever reached it. That is what this page adds.
 */
export default async function RulesPage() {
  const matrix = await getFromBackend<SuitabilityRule[]>(BACKEND_ROUTES.suitability.matrix);

  if (matrix.forbidden) {
    return (
      <>
        <PageHeader
          title="Rules & Configuration"
          description="The rules the system decides by, held as data rather than code."
        />
        <ApiErrorPanel error={matrix.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Rules & Configuration"
        description="The rules the system decides by, held as data rather than code — so changing one is an edit with an owner and an audit entry, not a deploy."
        actions={<DataSourceNote live endpoint="GET /api/compliance/suitability-matrix" />}
      />

      <ApiErrorPanel error={matrix.error} />

      <SuitabilityMatrixCard rules={matrix.data ?? []} />

      <Card className="mt-3.5" title="The rest of the configuration">
        <p className="muted mt-0">
          The other rules this screen covers already have screens of their own and are kept there
          rather than copied here — one rule, one place to change it.
        </p>
        <ul className="m-0 pl-5">
          <li>
            <Link href="/risk/aml-model">AML Risk Model</Link>{" "}
            <span className="muted">
              — the weighted grid every customer AML assessment scores against, and the
              value-to-rating tables behind it.
            </span>
          </li>
          <li>
            <Link href="/risk">Risk Appetite</Link>{" "}
            <span className="muted">
              — the Board&rsquo;s own firm-level limits, versioned and measured against.
            </span>
          </li>
          <li>
            <Link href="/fees">Fees &amp; Billing</Link>{" "}
            <span className="muted">
              — fee terms per mandate, which is where a fee schedule&rsquo;s rate, base and period
              are set. A fee run may not use a rate that is not in the mandate.
            </span>
          </li>
        </ul>
      </Card>
    </>
  );
}
