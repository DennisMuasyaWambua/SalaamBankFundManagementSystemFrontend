/**
 * Spreadsheet-style arithmetic for amount fields.
 *
 * A user who knows the quarterly rent is a year's rent over four types
 * `52894.40/4`, or `=158683.2*129.5` to restate dollars in shillings, and the
 * field works it out the way a cell would. The grammar is deliberately small —
 * numbers, + − × ÷, ^ for powers, brackets, a trailing % and the k / m / b
 * shorthands — and it is parsed by hand: nothing here is ever passed to eval.
 */

const SUFFIX_MULTIPLIER: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/** True when the text is something more than a plain number. */
export function isExpression(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed === "") return false;
  if (trimmed.startsWith("=")) return true;
  return !/^[+-]?[\d,]*\.?\d*$/.test(trimmed);
}

/**
 * Evaluates an expression to a finite number, or null when it does not parse.
 * A plain number passes straight through, so callers can hand every amount
 * field to this and not care whether the user typed a sum.
 */
export function evaluateExpression(text: string): number | null {
  let source = text.trim();
  if (source.startsWith("=")) source = source.slice(1);
  if (source === "") return null;

  const parser = new Parser(source);
  try {
    const value = parser.parseExpression();
    if (!parser.atEnd()) return null;
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * The number a field holds once evaluated, rounded to cents. Null when the
 * field is blank or cannot be evaluated.
 */
export function toAmount(text: string): number | null {
  const value = evaluateExpression(text);
  if (value === null) return null;
  return Math.round(value * 100) / 100;
}

/* ---- Recursive-descent parser ----
   expression := term (('+' | '-') term)*
   term       := factor (('*' | '/') factor)*
   factor     := unary ('^' factor)?
   unary      := ('+' | '-') unary | primary
   primary    := number | '(' expression ')'
   number     := digits[,digits]*[.digits] [k|m|b] [%]                */

class Parser {
  private readonly src: string;
  private pos = 0;

  constructor(src: string) {
    this.src = src;
  }

  atEnd(): boolean {
    this.skipSpace();
    return this.pos >= this.src.length;
  }

  parseExpression(): number {
    let value = this.parseTerm();
    for (;;) {
      this.skipSpace();
      const op = this.src[this.pos];
      if (op === "+" || op === "-" || op === "−") {
        this.pos++;
        const right = this.parseTerm();
        value = op === "+" ? value + right : value - right;
      } else {
        return value;
      }
    }
  }

  private parseTerm(): number {
    let value = this.parseFactor();
    for (;;) {
      this.skipSpace();
      const op = this.src[this.pos];
      if (op === "*" || op === "×") {
        this.pos++;
        value *= this.parseFactor();
      } else if (op === "/" || op === "÷") {
        this.pos++;
        const divisor = this.parseFactor();
        if (divisor === 0) throw new Error("division by zero");
        value /= divisor;
      } else {
        return value;
      }
    }
  }

  private parseFactor(): number {
    const base = this.parseUnary();
    this.skipSpace();
    if (this.src[this.pos] === "^") {
      this.pos++;
      return base ** this.parseFactor();
    }
    return base;
  }

  private parseUnary(): number {
    this.skipSpace();
    const sign = this.src[this.pos];
    if (sign === "-" || sign === "−") {
      this.pos++;
      return -this.parseUnary();
    }
    if (sign === "+") {
      this.pos++;
      return this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    this.skipSpace();
    if (this.src[this.pos] === "(") {
      this.pos++;
      const value = this.parseExpression();
      this.skipSpace();
      if (this.src[this.pos] !== ")") throw new Error("expected )");
      this.pos++;
      return value;
    }
    return this.parseNumber();
  }

  private parseNumber(): number {
    const match = /^(\d[\d,]*\.?\d*|\.\d+)\s*([kKmMbB])?(?![A-Za-z])\s*(%)?/.exec(this.src.slice(this.pos));
    if (!match) throw new Error("expected a number");
    const [whole, digits, suffix, percent] = match;
    this.pos += whole.length;

    let value = Number(digits.replace(/,/g, ""));
    if (Number.isNaN(value)) throw new Error("bad number");
    if (suffix) value *= SUFFIX_MULTIPLIER[suffix.toLowerCase()];
    if (percent) value /= 100;
    return value;
  }

  private skipSpace(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) this.pos++;
  }
}
