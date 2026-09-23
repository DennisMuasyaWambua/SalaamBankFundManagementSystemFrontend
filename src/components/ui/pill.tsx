import type { ReactNode } from "react";

export type PillTone = "green" | "amber" | "red" | "blue" | "grey";

export function Pill({ tone = "grey", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

const TONE_BY_KEYWORD: Array<[RegExp, PillTone]> = [
  [/^(active|complete|completed|approved|passed|pass|matched|current|within|normal|verified|paid)$/i, "green"],
  [/^(pending|pending_approval|review due|monitor|near limit|processing_review|suspended|part paid)$/i, "amber"],
  [/^(overdue|rejected|breach|failed|exception|error|expired)$/i, "red"],
  [/^(processing|submitted|in progress|settlement|draft|upcoming)$/i, "blue"],
];

/** Maps a backend status string onto the prototype's pill colours. */
export function StatusPill({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  const match = TONE_BY_KEYWORD.find(([pattern]) => pattern.test(label.trim()));
  return <Pill tone={match?.[1] ?? "grey"}>{titleCase(label)}</Pill>;
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}
