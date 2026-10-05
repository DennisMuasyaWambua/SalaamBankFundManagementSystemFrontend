"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { FormError, FormSuccess, Input } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { updateAmlRiskFactor } from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import type { AmlRiskFactor, AmlRiskGrid } from "@/lib/types";

/**
 * The weighted risk grid.
 *
 * Weights are relative within a dimension, not percentages: the dimension
 * divides by the total of its own weights, so doubling every weight in it
 * changes nothing. The share column says what each factor actually counts
 * for, which is the figure worth reading.
 *
 * Everyone who may read an assessment may read this screen. Only a holder of
 * aml_risk:configure — an administrator or the risk/compliance desk — sees
 * the inputs.
 */
export function AmlRiskModel({ grid }: { grid: AmlRiskGrid }) {
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canConfigure = can(PERMISSIONS.amlRiskConfigure);

  return (
    <>
      <FormError message={error} />
      <FormSuccess message={message} />

      {canConfigure ? null : (
        <Card className="mb-3.5">
          <p className="muted mt-0 mb-0">
            Shown so you can see what each factor counts for when you rate it. Changing a weight
            needs <code>{PERMISSIONS.amlRiskConfigure}</code>, which an administrator or the
            risk/compliance desk holds.
          </p>
        </Card>
      )}

      {grid.dimensions.map((dimension) => (
        <Card
          key={dimension.dimension}
          className="mt-3.5"
          title={dimension.name}
          action={<span className="muted text-[11px]">Weights total {dimension.total_weight}</span>}
        >
          <div className="overflow-x-auto">
            <table className="table table-dense">
              <thead>
                <tr>
                  <th>Factor</th>
                  <th>What it covers</th>
                  <th className="text-right">Weight</th>
                  <th className="text-right" title="What this factor actually counts for in its dimension">
                    Share
                  </th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {dimension.factors.map((factor) => (
                  <FactorRow
                    key={factor.id}
                    factor={factor}
                    totalWeight={dimension.total_weight}
                    canConfigure={canConfigure}
                    onDone={(text) => {
                      setMessage(text);
                      setError(null);
                    }}
                    onFailed={(text) => {
                      setError(text);
                      setMessage(null);
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <Card className="mt-3.5" title="Due diligence bands">
        <p className="muted mt-0">
          Each dimension scores 1–3, and the four added give a total of 4–12. Where that total lands
          decides what the customer is taken on under.
        </p>
        <div className="overflow-x-auto">
          <table className="table table-dense">
            <thead>
              <tr>
                <th>Risk level</th>
                <th>Total score</th>
                <th>Due diligence required</th>
              </tr>
            </thead>
            <tbody>
              {grid.bands.map((band) => (
                <tr key={band.level}>
                  <td>
                    <Pill
                      tone={band.level === "LOW" ? "green" : band.level === "MEDIUM" ? "amber" : "red"}
                    >
                      {band.level}
                    </Pill>
                  </td>
                  <td>{band.range}</td>
                  <td>{band.due_diligence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function FactorRow({
  factor,
  totalWeight,
  canConfigure,
  onDone,
  onFailed,
}: {
  factor: AmlRiskFactor;
  totalWeight: number;
  canConfigure: boolean;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const router = useRouter();
  const [weight, setWeight] = useState(String(factor.weight));
  const [busy, setBusy] = useState(false);

  const share = totalWeight > 0 ? (factor.weight / totalWeight) * 100 : 0;

  async function apply(payload: { weight?: number; active?: boolean }, done: string) {
    setBusy(true);
    try {
      await updateAmlRiskFactor(factor.id, payload);
      onDone(done);
      router.refresh();
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The factor could not be changed");
      setWeight(String(factor.weight));
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr className={factor.active ? undefined : "opacity-60"}>
      <td>
        <span className="font-semibold">{factor.name}</span>
        <div className="muted text-[11px]">{factor.code}</div>
      </td>
      <td className="muted text-[12px]">{factor.description || "—"}</td>
      <td className="text-right">
        {canConfigure ? (
          <Input
            className="w-20 text-right"
            type="number"
            min="0.01"
            max="100"
            step="0.25"
            value={weight}
            disabled={busy}
            onChange={(event) => setWeight(event.target.value)}
            onBlur={() => {
              const next = Number(weight);
              if (Number.isFinite(next) && next !== factor.weight) {
                apply({ weight: next }, `${factor.name} now counts ${next} in its dimension.`);
              }
            }}
          />
        ) : (
          factor.weight
        )}
      </td>
      <td className="muted text-right">{factor.active ? `${share.toFixed(1)}%` : "—"}</td>
      <td>
        {canConfigure ? (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={busy}
            onClick={() =>
              apply(
                { active: !factor.active },
                factor.active
                  ? `${factor.name} is no longer assessed.`
                  : `${factor.name} is assessed again.`,
              )
            }
          >
            {factor.active ? "Stop assessing" : "Assess again"}
          </button>
        ) : (
          <Pill tone={factor.active ? "green" : "grey"}>{factor.active ? "Assessed" : "Retired"}</Pill>
        )}
      </td>
    </tr>
  );
}
