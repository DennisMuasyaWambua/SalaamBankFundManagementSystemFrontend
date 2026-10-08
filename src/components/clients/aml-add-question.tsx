"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Field, FormGrid, Input, Select } from "@/components/ui/form";
import { ApiError } from "@/lib/api/http";
import { createAmlRiskFactor } from "@/lib/api/risk";
import type { AmlDimension, AmlFactorRuleInput, AmlInputType } from "@/lib/types";

/**
 * Adds a factor to the risk model, and with it the question the onboarding
 * clerk is asked to feed it.
 *
 * This is the senior risk desk deciding what is collected from a client, not
 * only what an answer counts for — the two halves of the same decision, which
 * is why they are taken together here. A question added on this screen is on
 * the capture form immediately; no release is involved.
 *
 * For a multiple-choice question the options and the scoring table are one
 * thing: each row is an answer the clerk may give and the rating it carries.
 * That is deliberate — it makes it impossible to offer an answer whose risk
 * nobody has decided.
 */

const DIMENSIONS: Array<{ value: AmlDimension; label: string }> = [
  { value: "CUSTOMER", label: "Customer" },
  { value: "PRODUCT", label: "Product" },
  { value: "GEOGRAPHIC", label: "Geographic" },
  { value: "TRANSACTIONAL", label: "Transactional" },
];

const INPUT_TYPES: Array<{ value: AmlInputType; label: string; hint: string }> = [
  {
    value: "SELECT",
    label: "Choose from a list",
    hint: "The clerk picks one of the answers you set below.",
  },
  {
    value: "NUMBER",
    label: "An amount or count",
    hint: "The clerk types a number, which falls into one of the bands you set below.",
  },
  {
    value: "BOOLEAN",
    label: "Yes or no",
    hint: "The clerk answers yes or no; set what each one counts for below.",
  },
];

const RATINGS = [
  { value: 1, label: "1 · Low" },
  { value: 2, label: "2 · Medium" },
  { value: 3, label: "3 · High" },
];

/** One row of the scoring table as it is being typed. */
type DraftRule = { match: string; bound: string; rating: number };

const BLANK_RULE: DraftRule = { match: "", bound: "", rating: 2 };

/** A code is the factor's stable identity, so it is derived from the name. */
function codeFrom(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function AmlAddQuestion({
  onDone,
  onFailed,
}: {
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [dimension, setDimension] = useState<AmlDimension>("CUSTOMER");
  const [inputType, setInputType] = useState<AmlInputType>("SELECT");
  const [weight, setWeight] = useState("1");
  const [defaultRating, setDefaultRating] = useState(2);
  const [rules, setRules] = useState<DraftRule[]>([{ ...BLANK_RULE }]);

  // A yes/no question has exactly two answers, and the server insists its
  // rules be keyed TRUE and FALSE — so they are not the officer's to type.
  const booleanRules = inputType === "BOOLEAN";
  const threshold = inputType === "NUMBER";

  function reset() {
    setName("");
    setPrompt("");
    setDimension("CUSTOMER");
    setInputType("SELECT");
    setWeight("1");
    setDefaultRating(2);
    setRules([{ ...BLANK_RULE }]);
  }

  /** The scoring table as the API takes it, or null if it is not usable. */
  function rulePayload(): AmlFactorRuleInput[] | null {
    if (booleanRules) {
      return [
        { match_value: "TRUE", rating: rules[0]?.rating ?? 3 },
        { match_value: "FALSE", rating: rules[1]?.rating ?? 1 },
      ];
    }
    const rows: AmlFactorRuleInput[] = [];
    for (const rule of rules) {
      if (threshold) {
        // A blank bound is the catch-all band for everything above the rest.
        const bound = rule.bound.trim();
        rows.push({
          upper_bound: bound === "" ? null : Number(bound),
          rating: rule.rating,
        });
        continue;
      }
      const match = rule.match.trim();
      if (match === "") continue;
      rows.push({ match_value: match, rating: rule.rating });
    }
    if (!threshold && rows.length === 0) return null;
    return rows;
  }

  async function submit() {
    const trimmedName = name.trim();
    const trimmedPrompt = prompt.trim();
    if (trimmedName === "" || trimmedPrompt === "") {
      onFailed("A question needs a short name for the grid and the question itself.");
      return;
    }
    const payload = rulePayload();
    if (payload === null) {
      onFailed("Set at least one answer the clerk can choose, and what it counts for.");
      return;
    }

    setBusy(true);
    try {
      await createAmlRiskFactor({
        dimension,
        code: codeFrom(trimmedName),
        name: trimmedName,
        prompt: trimmedPrompt,
        input_type: inputType,
        weight: Number(weight) || 1,
        default_rating: defaultRating,
        rules: payload,
      });
      onDone(`${trimmedName} is now asked at onboarding and scored against the model.`);
      reset();
      setOpen(false);
      router.refresh();
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The question could not be added");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Card className="mt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="muted mt-0 mb-0">
            Need something the grid above does not cover? Add a factor together with the question
            the onboarding clerk is asked to feed it.
          </p>
          <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
            Add a question
          </button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="mt-3.5" title="Add a question to the onboarding form">
      <p className="muted mt-0">
        The question appears on the capture form straight away. The clerk answers it; the answer is
        scored by the table below and counts towards the customer&rsquo;s total, which the risk
        officer then decides on.
      </p>

      <FormGrid>
        <Field label="Name on the grid" hint="Short — it is the row label on assessments.">
          <Input
            value={name}
            disabled={busy}
            placeholder="e.g. Cash-intensive business"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Dimension" hint="Which of the four scores this question feeds.">
          <Select
            value={dimension}
            disabled={busy}
            onChange={(event) => setDimension(event.target.value as AmlDimension)}
          >
            {DIMENSIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="The question, as the clerk is asked it"
          full
          hint="Written out in full — this is the field label on the onboarding form."
        >
          <Input
            value={prompt}
            disabled={busy}
            placeholder="e.g. Is the client's business cash intensive?"
            onChange={(event) => setPrompt(event.target.value)}
          />
        </Field>
        <Field label="How it is answered" hint={INPUT_TYPES.find((o) => o.value === inputType)?.hint}>
          <Select
            value={inputType}
            disabled={busy}
            onChange={(event) => {
              setInputType(event.target.value as AmlInputType);
              setRules([{ ...BLANK_RULE }, { ...BLANK_RULE, rating: 1 }]);
            }}
          >
            {INPUT_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Weight" hint="Relative to the other factors in its dimension.">
          <Input
            type="number"
            min="0.01"
            max="100"
            step="0.25"
            value={weight}
            disabled={busy}
            onChange={(event) => setWeight(event.target.value)}
          />
        </Field>
        <Field
          label="If it is left unanswered"
          hint="What the factor counts for when the clerk does not answer."
        >
          <Select
            value={String(defaultRating)}
            disabled={busy}
            onChange={(event) => setDefaultRating(Number(event.target.value))}
          >
            {RATINGS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </FormGrid>

      <p className="mt-3.5 mb-1 font-semibold text-[12px]">
        {booleanRules
          ? "What each answer counts for"
          : threshold
            ? "Bands"
            : "The answers on offer, and what each counts for"}
      </p>
      <p className="muted mt-0 mb-2 text-[11px]">
        {booleanRules
          ? "A yes/no question has exactly these two answers."
          : threshold
            ? "Each band is an inclusive upper limit. Leave the last one blank — it catches everything above the others."
            : "Each row is an answer the clerk may pick. Nothing else can be answered, so no answer can go unscored."}
      </p>

      <div className="overflow-x-auto">
        <table className="table table-dense">
          <thead>
            <tr>
              <th>{booleanRules ? "Answer" : threshold ? "Up to and including" : "Answer"}</th>
              <th>Counts as</th>
              {!booleanRules ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {(booleanRules ? rules.slice(0, 2) : rules).map((rule, index) => (
              <tr key={index}>
                <td>
                  {booleanRules ? (
                    <span className="font-semibold">{index === 0 ? "Yes" : "No"}</span>
                  ) : threshold ? (
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={rule.bound}
                      disabled={busy}
                      placeholder="blank = everything above"
                      onChange={(event) =>
                        setRules((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, bound: event.target.value } : row,
                          ),
                        )
                      }
                    />
                  ) : (
                    <Input
                      value={rule.match}
                      disabled={busy}
                      placeholder="e.g. MOSTLY_CASH"
                      onChange={(event) =>
                        setRules((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, match: event.target.value } : row,
                          ),
                        )
                      }
                    />
                  )}
                </td>
                <td>
                  <Select
                    className="w-auto"
                    value={String(rule.rating)}
                    disabled={busy}
                    onChange={(event) =>
                      setRules((current) =>
                        current.map((row, i) =>
                          i === index ? { ...row, rating: Number(event.target.value) } : row,
                        ),
                      )
                    }
                  >
                    {RATINGS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </td>
                {!booleanRules ? (
                  <td>
                    {rules.length > 1 ? (
                      <button
                        type="button"
                        className="btn-secondary !py-1 !px-2 text-[11px]"
                        disabled={busy}
                        onClick={() =>
                          setRules((current) => current.filter((_, i) => i !== index))
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!booleanRules ? (
        <button
          type="button"
          className="btn-secondary mt-2 !py-1 !px-2 text-[11px]"
          disabled={busy}
          onClick={() => setRules((current) => [...current, { ...BLANK_RULE }])}
        >
          Add a row
        </button>
      ) : null}

      <div className="mt-3.5 flex gap-2">
        <button type="button" className="btn" disabled={busy} onClick={submit}>
          {busy ? "Adding…" : "Add the question"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          Cancel
        </button>
      </div>
    </Card>
  );
}
