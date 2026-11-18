"use client";

import { useEffect, useState } from "react";
import { Pill, type PillTone } from "@/components/ui/pill";
import { previewAmlAssessment } from "@/lib/api/risk";
import type { AmlPreview, AmlPreviewPayload } from "@/lib/types";

/**
 * The customer's AML/CFT/CPF risk, tabulated inside the onboarding form as it
 * is filled in — so the clerk sees what the file scores without leaving for
 * the assessment screen.
 *
 * The scoring is the server's, not this component's: it posts the form's
 * current values to the preview endpoint, which runs the same code the save
 * itself runs. Nothing here works out a rating, which is why what the form
 * shows and what gets recorded on save cannot drift apart.
 */

const LEVEL_TONES: Record<string, PillTone> = {
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
};

const RATING_LABELS: Record<number, string> = { 1: "Low", 2: "Medium", 3: "High" };

export function AmlScorePanel({ input }: { input: AmlPreviewPayload }) {
  const [preview, setPreview] = useState<AmlPreview | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  // Serialised so the effect re-runs on a real change of values rather than
  // on every keystroke that rebuilds the object identity.
  const key = JSON.stringify(input);

  useEffect(() => {
    let cancelled = false;
    // Debounced: the amount and countries fields are typed into, and each
    // keystroke would otherwise be its own round trip.
    const timer = setTimeout(() => {
      previewAmlAssessment(JSON.parse(key) as AmlPreviewPayload)
        .then((result) => {
          if (cancelled) return;
          setPreview(result);
          setUnavailable(false);
        })
        .catch(() => {
          // A role that may capture a client but not read the risk model, or
          // a grid with nothing configured in it yet. The form still works;
          // it just cannot show the score, so it says nothing rather than
          // failing the capture.
          if (cancelled) return;
          setUnavailable(true);
        });
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  if (unavailable) {
    return (
      <p className="muted mt-3 mb-0 text-[12px]">
        The AML/CFT/CPF score cannot be shown here, but it is still computed and recorded when
        this client is saved.
      </p>
    );
  }

  if (!preview) {
    return <p className="muted mt-3 mb-0 text-[12px]">Scoring…</p>;
  }

  const band = preview.bands.find((row) => row.level === preview.risk_level);

  return (
    <div className="mt-4 rounded-lg border border-line p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[12px]">AML/CFT/CPF risk score</span>
        <span className="flex items-center gap-2">
          <span className="muted text-[11px]">
            {preview.total_score.toFixed(2)} of 12
          </span>
          {preview.risk_level ? (
            <Pill tone={LEVEL_TONES[preview.risk_level] ?? "grey"}>
              {preview.risk_level}
              {band ? ` — ${band.due_diligence}` : ""}
            </Pill>
          ) : null}
        </span>
      </div>

      <p className="muted mt-0 mb-2 text-[11px]">
        Computed from the values above against the firm&rsquo;s risk model. Recorded against the
        client when this form is saved; the risk desk reviews it before onboarding goes ahead.
      </p>

      <div className="overflow-x-auto">
        <table className="table table-dense">
          <thead>
            <tr>
              <th>Dimension</th>
              <th>Factor</th>
              <th className="text-right">Weight</th>
              <th>Rating</th>
              <th>Computed from</th>
            </tr>
          </thead>
          <tbody>
            {preview.dimensions.map((dimension) =>
              dimension.ratings.map((row, index) => (
                <tr key={`${dimension.dimension}-${row.factor_code}`}>
                  {index === 0 ? (
                    <td rowSpan={dimension.ratings.length} className="align-top">
                      <span className="font-semibold">{dimension.name}</span>
                      <div className="muted text-[11px]">
                        Score {dimension.score ? dimension.score.toFixed(4) : "—"}
                      </div>
                    </td>
                  ) : null}
                  <td>{row.factor_name}</td>
                  <td className="text-right">{row.weight}</td>
                  <td>
                    <Pill
                      tone={row.rating === 1 ? "green" : row.rating === 2 ? "amber" : "red"}
                    >
                      {RATING_LABELS[row.rating] ?? "—"}
                    </Pill>
                  </td>
                  <td className="muted text-[11px]">{row.basis || "—"}</td>
                </tr>
              )),
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={3}>Total score</td>
              <td colSpan={2}>
                {preview.total_score.toFixed(4)} — {preview.risk_level || "not scored"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
