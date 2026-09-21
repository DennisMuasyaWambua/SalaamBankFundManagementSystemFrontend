"use client";

import { useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { evaluateExpression, isExpression } from "@/lib/calc";

/**
 * An amount field that works like a spreadsheet cell: type a number, or a
 * sum such as `52894.40/4` or `=1.5m*129.5`, and it is evaluated when the
 * field is left or Enter is pressed. While a sum is being typed the result
 * shows underneath, so the figure is never a surprise.
 *
 * Controlled through a string so the parent keeps exactly what was typed;
 * `toAmount` from lib/calc turns it into a number at submit time.
 */
export function CalcInput({
  value,
  onChange,
  className = "",
  ...rest
}: {
  value: string;
  onChange: (text: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  const [focused, setFocused] = useState(false);

  const expression = isExpression(value);
  const result = expression ? evaluateExpression(value) : null;

  function settle() {
    if (!expression) return;
    if (result === null) return; // leave what was typed for the user to fix
    onChange(formatPlain(result));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      settle();
    }
  }

  return (
    <div>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        className={`input tabular-nums ${className}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={(event) => {
          setFocused(true);
          rest.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          settle();
          rest.onBlur?.(event);
        }}
        onKeyDown={onKeyDown}
      />
      {expression ? (
        <p className={`muted mt-1 mb-0 tabular-nums ${result === null ? "text-negative" : ""}`}>
          {result === null
            ? "Cannot work that out — use numbers, + − × ÷ and brackets"
            : `= ${result.toLocaleString("en-KE", { maximumFractionDigits: 2 })}${focused ? " · Enter to apply" : ""}`}
        </p>
      ) : null}
    </div>
  );
}

/** A number as digits the field can hold and the parser can read back. */
function formatPlain(value: number): string {
  return String(Math.round(value * 100) / 100);
}
