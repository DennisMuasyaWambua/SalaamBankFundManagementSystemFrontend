import { Pill, type PillTone } from "@/components/ui/pill";
import { formatKsh } from "@/lib/format";
import type { Eligibility } from "@/lib/types";

/**
 * Where a client stands against the gate a portfolio must clear: the KYC file,
 * the compliance screening and, past a size, the financial assessment.
 *
 * Shown both while a portfolio is being opened and on the portfolio itself, so
 * that a refusal to activate is something the reader can see coming and act
 * on rather than only meet as an error.
 */

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

export function GatePanel({ eligibility }: { eligibility: Eligibility | null }) {
  if (!eligibility) return null;

  const rows: Array<{ label: string; met: boolean; detail: string }> = [
    {
      label: `KYC ${eligibility.kyc.score.toFixed(1)}% of ${eligibility.kyc.threshold}%`,
      met: eligibility.kyc.met,
      detail: eligibility.kyc.outstanding.length
        ? eligibility.kyc.outstanding.slice(0, 4).join(", ")
        : "Nothing outstanding",
    },
    {
      label: `Compliance screening — ${eligibility.compliance.state.replace(/_/g, " ").toLowerCase()}`,
      met: eligibility.compliance.met,
      detail: `Rating ${eligibility.compliance.rating}${
        eligibility.compliance.valid_until ? `, valid to ${eligibility.compliance.valid_until}` : ""
      }`,
    },
    {
      label: `Financial assessment — ${eligibility.financial.state.replace(/_/g, " ").toLowerCase()}`,
      met: eligibility.financial.met,
      detail: eligibility.financial.required
        ? `Capacity ${formatKsh(eligibility.financial.assessed_capacity)}`
        : "Not required at this placement",
    },
  ];

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <h4 className="font-semibold m-0">Eligibility</h4>
        <Pill tone={eligibility.eligible ? "green" : eligibility.advisory ? "blue" : "red"}>
          {eligibility.state.replace(/_/g, " ")}
        </Pill>
        <Pill tone={RATING_TONES[eligibility.overall_risk_rating] ?? "grey"}>
          Overall {eligibility.overall_risk_rating}
        </Pill>
      </div>
      {eligibility.advisory ? (
        <p className="muted mt-0 mb-2">
          A historical client: KYC was never a requirement for them, so these rows are shown for
          information and nothing here is enforced.
        </p>
      ) : null}
      {eligibility.reason ? <p className="muted mt-0 mb-2">{eligibility.reason}</p> : null}
      <ul className="list-none p-0 m-0">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2 py-1">
            <Pill tone={row.met ? "green" : eligibility.advisory ? "grey" : "red"}>
              {row.met ? "Met" : "Outstanding"}
            </Pill>
            <span>{row.label}</span>
            <span className="muted">{row.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
