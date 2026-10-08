"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AmlAddQuestion } from "@/components/clients/aml-add-question";
import { Card } from "@/components/ui/card";
import { FormError, FormSuccess, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { setAmlRiskFactorRules, updateAmlRiskFactor } from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import type { AmlRiskFactor, AmlRiskFactorRule, AmlRiskGrid } from "@/lib/types";

/**
 * The weighted risk grid every customer AML/CFT/CPF assessment is computed
 * against: what each factor reads off the client's own file, what counts as
 * low, medium or high within it (the factor's rules), and what the factor
 * counts for against its neighbours (its weight).
 *
 * Weights are relative within a dimension, not percentages: the dimension
 * divides by the total of its own weights, so doubling every weight in it
 * changes nothing. The share column says what each factor actually counts
 * for, which is the figure worth reading.
 *
 * Everyone who may read an assessment may read this screen — an assessor
 * has to see the policy to make sense of a computed rating. Only a holder
 * of aml_risk:configure — an administrator or the risk/compliance desk —
 * sees the inputs that change it.
 */
export function AmlRiskModel({ grid }: { grid: AmlRiskGrid }) {
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openFactorId, setOpenFactorId] = useState<string | null>(null);

  const canConfigure = can(PERMISSIONS.amlRiskConfigure);

  return (
    <>
      <FormError message={error} />
      <FormSuccess message={message} />

      {canConfigure ? (
        <Card className="mb-3.5">
          <p className="muted mt-0 mb-0">
            Every assessment is computed from these rules. The ones seeded with this install are
            deliberately placeholders — set your real policy here before relying on the
            assessments for actual customers.
          </p>
        </Card>
      ) : (
        <Card className="mb-3.5">
          <p className="muted mt-0 mb-0">
            Shown so you can see what each factor counts for and what it is computed from.
            Changing it needs <code>{PERMISSIONS.amlRiskConfigure}</code>, which an administrator
            or the risk/compliance desk holds.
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
                  <th>No match / no input</th>
                  <th>State</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {dimension.factors.map((factor) => (
                  <FactorRows
                    key={factor.id}
                    factor={factor}
                    totalWeight={dimension.total_weight}
                    canConfigure={canConfigure}
                    open={openFactorId === factor.id}
                    onToggle={() =>
                      setOpenFactorId((current) => (current === factor.id ? null : factor.id))
                    }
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

      {canConfigure ? (
        <AmlAddQuestion
          onDone={(text) => {
            setMessage(text);
            setError(null);
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}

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

const RATING_LABELS: Record<number, string> = { 1: "1 · Low", 2: "2 · Medium", 3: "3 · High" };

function FactorRows({
  factor,
  totalWeight,
  canConfigure,
  open,
  onToggle,
  onDone,
  onFailed,
}: {
  factor: AmlRiskFactor;
  totalWeight: number;
  canConfigure: boolean;
  open: boolean;
  onToggle: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const router = useRouter();
  const [weight, setWeight] = useState(String(factor.weight));
  const [defaultRating, setDefaultRating] = useState(factor.default_rating);
  const [busy, setBusy] = useState(false);

  const share = totalWeight > 0 ? (factor.weight / totalWeight) * 100 : 0;

  async function apply(
    payload: { weight?: number; active?: boolean; default_rating?: number },
    done: string,
  ) {
    setBusy(true);
    try {
      await updateAmlRiskFactor(factor.id, payload);
      onDone(done);
      router.refresh();
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The factor could not be changed");
      setWeight(String(factor.weight));
      setDefaultRating(factor.default_rating);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <tr className={factor.active ? undefined : "opacity-60"}>
        <td>
          <span className="font-semibold">{factor.name}</span>
          <div className="muted text-[11px]">{factor.code}</div>
          {factor.source === "CUSTOM" && factor.prompt ? (
            <div className="muted mt-0.5 text-[11px] italic">
              Asked at onboarding: &ldquo;{factor.prompt}&rdquo;
            </div>
          ) : null}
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
            <Select
              className="w-auto"
              value={String(defaultRating)}
              disabled={busy}
              onChange={(event) => {
                const next = Number(event.target.value);
                setDefaultRating(next);
                apply(
                  { default_rating: next },
                  `${factor.name} now defaults to ${RATING_LABELS[next]} when nothing matches.`,
                );
              }}
            >
              {[1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  {RATING_LABELS[value]}
                </option>
              ))}
            </Select>
          ) : (
            <Pill tone={defaultRating === 1 ? "green" : defaultRating === 2 ? "amber" : "red"}>
              {RATING_LABELS[defaultRating]}
            </Pill>
          )}
        </td>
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
        <td>
          <button type="button" className="btn-secondary !py-1 !px-2 text-[11px]" onClick={onToggle}>
            {open ? "Hide rules" : `Rules (${(factor.rules ?? []).length})`}
          </button>
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={7} className="bg-bg">
            <RuleEditor
              factor={factor}
              canConfigure={canConfigure}
              onDone={onDone}
              onFailed={onFailed}
            />
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** One factor's whole scoring table, editable as a set. */
function RuleEditor({
  factor,
  canConfigure,
  onDone,
  onFailed,
}: {
  factor: AmlRiskFactor;
  canConfigure: boolean;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const router = useRouter();
  const isThreshold = factor.rule_type === "THRESHOLD";
  // The API may hand back no rules at all for a freshly created factor —
  // normalised defensively here regardless of what the backend sends.
  const existingRules = factor.rules ?? [];
  const [rows, setRows] = useState<AmlRiskFactorRule[]>(() =>
    existingRules.length
      ? existingRules.map((rule) => ({ ...rule }))
      : [
          isThreshold
            ? { id: "", factor_id: factor.id, match_value: "", upper_bound: null, rating: 2, sort_order: 0 }
            : { id: "", factor_id: factor.id, match_value: "", upper_bound: null, rating: 2, sort_order: 0 },
        ],
  );
  const [busy, setBusy] = useState(false);

  function updateRow(index: number, patch: Partial<AmlRiskFactorRule>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    setRows((current) => [
      ...current,
      { id: "", factor_id: factor.id, match_value: "", upper_bound: 0, rating: 2, sort_order: current.length },
    ]);
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
  }

  async function save() {
    setBusy(true);
    try {
      await setAmlRiskFactorRules(
        factor.id,
        rows.map((row) => ({
          match_value: isThreshold ? undefined : row.match_value,
          upper_bound: isThreshold ? row.upper_bound : undefined,
          rating: row.rating,
        })),
      );
      onDone(`${factor.name}'s scoring table is saved.`);
      router.refresh();
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The rules could not be saved");
    } finally {
      setBusy(false);
    }
  }

  if (!canConfigure) {
    return (
      <div className="p-3">
        {rows.length === 0 ? (
          <p className="muted m-0">
            No rules configured — every customer scores {RATING_LABELS[factor.default_rating]} on
            this factor until the risk desk sets one up.
          </p>
        ) : (
          <table className="table table-dense">
            <thead>
              <tr>
                <th>{isThreshold ? "Up to" : "Matches"}</th>
                <th>Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.id || i}>
                  <td>{isThreshold ? row.upper_bound ?? "Anything higher" : row.match_value}</td>
                  <td>
                    <Pill tone={row.rating === 1 ? "green" : row.rating === 2 ? "amber" : "red"}>
                      {RATING_LABELS[row.rating]}
                    </Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  return (
    <div className="p-3">
      <p className="muted mt-0 mb-2">
        {isThreshold
          ? "The first row the amount does not exceed decides the rating. Leave the last row's \"up to\" blank to catch everything above the others."
          : "Compared to the client's captured value, case-insensitively. A value that matches nothing here scores the default rating above."}
      </p>
      <table className="table table-dense">
        <thead>
          <tr>
            <th>{isThreshold ? "Up to (KES, blank = catch-all)" : "Matches (exact value)"}</th>
            <th>Rating</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id || i}>
              <td>
                {isThreshold ? (
                  <Input
                    type="number"
                    min="0"
                    className="w-32"
                    value={row.upper_bound ?? ""}
                    placeholder="No limit"
                    onChange={(event) =>
                      updateRow(i, {
                        upper_bound: event.target.value === "" ? null : Number(event.target.value),
                      })
                    }
                  />
                ) : (
                  <Input
                    className="w-48"
                    value={row.match_value}
                    onChange={(event) => updateRow(i, { match_value: event.target.value })}
                  />
                )}
              </td>
              <td>
                <Select
                  className="w-auto"
                  value={String(row.rating)}
                  onChange={(event) => updateRow(i, { rating: Number(event.target.value) })}
                >
                  {[1, 2, 3].map((value) => (
                    <option key={value} value={value}>
                      {RATING_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </td>
              <td>
                <button
                  type="button"
                  className="border-0 bg-transparent text-muted cursor-pointer text-[11px]"
                  onClick={() => removeRow(i)}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-secondary !py-1 !px-2 text-[11px]" onClick={addRow}>
          ＋ Add row
        </button>
        <button
          type="button"
          className="btn-primary !py-1 !px-2 text-[11px]"
          disabled={busy || rows.length === 0}
          onClick={save}
        >
          {busy ? "Saving…" : "Save scoring table"}
        </button>
      </div>
    </div>
  );
}
