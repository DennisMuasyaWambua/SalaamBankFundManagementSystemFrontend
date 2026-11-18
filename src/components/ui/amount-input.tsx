"use client";

import {
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
} from "react";

/**
 * A money amount, grouped by thousands as it is typed — "620,000,000" rather
 * than a run of digits nobody can place at a glance.
 *
 * The value it is given and the value it hands back through onChange are both
 * the plain digits, comma-free: only the display is grouped, so a caller
 * reads and writes exactly the string it always did with a plain Input, and
 * every existing `Number(value)` at the call site keeps working unchanged.
 * Swap `<Input inputMode="decimal" value={x} onChange={...}>` for
 * `<AmountInput value={x} onChange={...}>` and nothing else needs to move.
 */
export function AmountInput({
  value,
  onChange,
  onBlur,
  allowNegative = false,
  className = "",
  ...rest
}: {
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /**
   * By the time blur fires, React has already redrawn the field with the
   * grouped display — a caller reading event.target.value here wants the
   * plain digits it always got, so that read is rewritten too.
   */
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  /** A ledger movement runs either way; a placement or a holding never does. */
  allowNegative?: boolean;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "onBlur" | "type" | "inputMode"
>) {
  const ref = useRef<HTMLInputElement>(null);
  // Set on a keystroke, consumed once the re-render with the newly grouped
  // display has happened — the cursor cannot be placed against text that
  // has not been drawn yet. Counts digits *and* the decimal point, not just
  // digits — otherwise a cursor sitting right after "." (with no digits of
  // its own) restores to the same spot as one sitting right before it, so
  // every digit typed after the point lands before it instead ("0.31"
  // scrambles into "031.").
  const pendingSignificantBeforeCursor = useRef<number | null>(null);

  const formatted = groupThousands(value);

  useLayoutEffect(() => {
    const target = pendingSignificantBeforeCursor.current;
    if (target === null) return;
    pendingSignificantBeforeCursor.current = null;
    const el = ref.current;
    if (!el) return;
    const position = positionAfterSignificant(formatted, target);
    el.setSelectionRange(position, position);
  }, [formatted]);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const el = event.target;
    const displayed = el.value;
    const cursor = el.selectionStart ?? displayed.length;
    pendingSignificantBeforeCursor.current = countSignificant(displayed, cursor);

    // The caller only ever reads event.target.value, so the raw digits are
    // written back into the same event before it is handed on: everything
    // downstream of onChange behaves exactly as it did for a plain Input.
    el.value = sanitizeAmount(displayed, allowNegative);
    onChange(event);
  }

  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    if (!onBlur) return;
    // The prop is always the canonical raw string; the DOM element itself is
    // showing the grouped one by now, so the prop is what is written back.
    event.target.value = value;
    onBlur(event);
  }

  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`input tabular-nums ${className}`}
      value={formatted}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
}

/** Keeps digits, at most one decimal point, and a leading minus where allowed. */
function sanitizeAmount(input: string, allowNegative: boolean): string {
  const negative = allowNegative && input.trimStart().startsWith("-");
  let cleaned = input.replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot !== -1) {
    cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replaceAll(".", "");
  }
  return (negative ? "-" : "") + cleaned;
}

/** The integer part grouped in threes from the right; the decimal part as-is. */
function groupThousands(raw: string): string {
  if (!raw) return "";
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const dot = unsigned.indexOf(".");
  const intPart = dot === -1 ? unsigned : unsigned.slice(0, dot);
  const fracPart = dot === -1 ? "" : unsigned.slice(dot);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (negative ? "-" : "") + grouped + fracPart;
}

/** Digits and the decimal point both count — the point is a typed character
 * the cursor can sit after just as much as any digit. */
function countSignificant(text: string, upTo: number): number {
  let count = 0;
  for (let i = 0; i < upTo && i < text.length; i++) {
    if ((text[i] >= "0" && text[i] <= "9") || text[i] === ".") count++;
  }
  return count;
}

/** Where the cursor lands once `target` digits-or-the-point precede it. */
function positionAfterSignificant(text: string, target: number): number {
  if (target <= 0) return text.startsWith("-") ? 1 : 0;
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if ((text[i] >= "0" && text[i] <= "9") || text[i] === ".") {
      count++;
      if (count === target) return i + 1;
    }
  }
  return text.length;
}
