"use client";

import { useEffect, useState } from "react";
import { Field, FormGrid, Input, Select } from "@/components/ui/form";
import { listAmlOnboardingQuestions } from "@/lib/api/risk";
import type { AmlAnswers, AmlQuestion } from "@/lib/types";

/**
 * The questions the senior risk officer added to the onboarding form, asked
 * of the clerk here alongside the template's own fields.
 *
 * The fields are rendered from the risk model rather than written out in this
 * file, which is the whole point: the senior risk desk decides what is
 * collected from a client — and what each answer counts for — without a
 * release. A SELECT's options are the factor's own scoring rows, so every
 * answer on offer is one whose risk has already been decided.
 *
 * Nothing here knows what any answer scores. The clerk captures; the preview
 * panel above shows what the server makes of it; the risk officer decides.
 */

function titleCaseOption(value: string): string {
  const words = value.replace(/_/g, " ").toLowerCase().split(/\s+/);
  return words.map((word) => (word ? word[0].toUpperCase() + word.slice(1) : "")).join(" ");
}

export function AmlQuestions({
  answers,
  onChange,
}: {
  answers: AmlAnswers;
  onChange: (factorCode: string, value: string) => void;
}) {
  const [questions, setQuestions] = useState<AmlQuestion[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    listAmlOnboardingQuestions()
      .then((result) => {
        if (!cancelled) setQuestions(result);
      })
      .catch(() => {
        // A role that may capture a client but not read the risk model. The
        // template's own fields still carry the assessment, so the form goes
        // on working rather than failing the capture.
        if (!cancelled) setQuestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Nothing added to the model, nothing to ask. Most installs sit here, and
  // the section should not appear at all in that case.
  if (!questions || questions.length === 0) return null;

  return (
    <>
      <p className="muted mt-4 mb-0 text-[12px]">
        Additional questions set by the senior risk officer. The answers are scored against the
        firm&rsquo;s risk model in the same way as the fields above.
      </p>
      <FormGrid>
        {questions.map((question) => {
          const value = answers[question.factor_code] ?? "";

          if (question.input_type === "SELECT") {
            return (
              <Field key={question.factor_code} label={question.prompt}>
                <Select
                  value={value}
                  onChange={(event) => onChange(question.factor_code, event.target.value)}
                >
                  <option value="">Not stated</option>
                  {question.options.map((option) => (
                    <option key={option} value={option}>
                      {titleCaseOption(option)}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          }

          if (question.input_type === "BOOLEAN") {
            return (
              <Field key={question.factor_code} label={question.prompt}>
                <Select
                  value={value}
                  onChange={(event) => onChange(question.factor_code, event.target.value)}
                >
                  <option value="">Not stated</option>
                  <option value="TRUE">Yes</option>
                  <option value="FALSE">No</option>
                </Select>
              </Field>
            );
          }

          return (
            <Field key={question.factor_code} label={question.prompt}>
              <Input
                type="number"
                min="0"
                step="any"
                value={value}
                onChange={(event) => onChange(question.factor_code, event.target.value)}
              />
            </Field>
          );
        })}
      </FormGrid>
    </>
  );
}
