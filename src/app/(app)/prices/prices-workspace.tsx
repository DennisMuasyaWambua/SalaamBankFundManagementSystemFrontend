"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import {
  Field,
  FormError,
  FormGrid,
  FormSuccess,
  Input,
  Select,
  Textarea,
} from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  approvePriceOverride,
  ingestPrices,
  loadPriceFeed,
  previewPriceFeed,
  rejectPriceOverride,
  requestPriceOverride,
} from "@/lib/api/prices";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  Benchmark,
  PriceException,
  PriceExceptionReport,
  PriceOverrideRequest,
  PriceStalenessRule,
  Security,
} from "@/lib/types";

/**
 * The price master's working screen.
 *
 * Ordered by what someone actually does here in a morning: look at what the
 * book cannot value, fix it by loading the missing prices, and raise an
 * override only where there is genuinely no price to load. The windows and
 * the benchmarks are reference data and sit last.
 *
 * The buttons a reader cannot use are absent rather than disabled-and-silent:
 * every action here is gated on a grant, and two of them are gated again by
 * the server on identity — whoever asked for an override cannot approve it,
 * whatever permissions they hold.
 */
export function PricesWorkspace({
  report,
  rules,
  overrides,
  benchmarks,
  securities,
}: {
  report: PriceExceptionReport | null;
  rules: PriceStalenessRule[];
  overrides: PriceOverrideRequest[];
  benchmarks: Benchmark[];
  securities: Security[];
}) {
  const { can, user } = useAuth();
  const canLoad = can(PERMISSIONS.pricesWrite);
  const canRaise = can(PERMISSIONS.pricesOverride);
  const canDecide = can(PERMISSIONS.pricesOverrideApprove);

  return (
    <>
      <Card title="What the book cannot value" className="mt-3.5">
        <p className="muted mt-0">
          Read off what the portfolios actually hold, not the whole master — an instrument nobody
          holds having no price is not an exception. A hard exception is what stops a valuation
          being signed off; a soft one is reported and the reader decides.
        </p>
        <DataTable
          columns={exceptionColumns}
          rows={report?.exceptions ?? []}
          rowKey={(row) => `${row.security_id}-${row.kind}`}
          empty={
            report && report.holdings === 0
              ? "No holdings to price as at this date."
              : "Every holding has a price inside its window."
          }
        />
      </Card>

      {canLoad ? <LoadPrices securities={securities} /> : null}

      {canRaise ? <RaiseOverride securities={securities} /> : null}

      <Overrides
        overrides={overrides}
        canDecide={canDecide}
        actorID={user?.id ?? 0}
      />

      <Card title="How old a price may be" className="mt-3.5">
        <p className="muted mt-0">
          Per asset class, because the right answer differs: a sukuk a few days without a trade is
          normal, an equity three days stale is not, and a property valuation is annual by nature.
          Counted in business days, so a Friday price is one day old on Monday rather than three.
        </p>
        <DataTable
          columns={ruleColumns}
          rows={rules}
          rowKey={(row) => row.asset_class_code}
          empty="No windows on file. Until one exists a class falls back to three business days, hard."
        />
      </Card>

      <Card title="Benchmarks" className="mt-3.5">
        <p className="muted mt-0">
          Captured from now rather than when the performance reporting that compares against them
          is built: a benchmark is only useful as a series, and a level nobody recorded on the day
          cannot be recovered later.
        </p>
        <DataTable
          columns={benchmarkColumns}
          rows={benchmarks}
          rowKey={(row) => row.id}
          empty="No benchmarks yet."
        />
      </Card>
    </>
  );
}

/* ---- Loading ----------------------------------------------------------- */

/**
 * Two ways in, because both happen: one figure typed because somebody is
 * fixing a single instrument, and a whole file pasted because the daily list
 * has just been downloaded.
 */
function LoadPrices({ securities }: { securities: Security[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"one" | "file">("one");

  const [securityID, setSecurityID] = useState("");
  const [priceDate, setPriceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [priceType, setPriceType] = useState("CLOSE");
  const [price, setPrice] = useState("");
  const [source, setSource] = useState("CUSTODIAN");
  const [reference, setReference] = useState("");

  const [layout, setLayout] = useState("NSE_DAILY");
  const [content, setContent] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<string>) {
    setError(null);
    setNote(null);
    setPending(true);
    try {
      setNote(await action());
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load the price");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Load prices" className="mt-3.5">
      <p className="muted mt-0">
        A figure identical to the one already on file is left alone — a feed re-run is not a
        correction. A figure that differs supersedes the old one, which stays on file pointing at
        its replacement.
      </p>

      <FormGrid>
        <Field label="How">
          <Select value={mode} onChange={(event) => setMode(event.target.value as "one" | "file")}>
            <option value="one">One price</option>
            <option value="file">A file — the daily list</option>
          </Select>
        </Field>
      </FormGrid>

      {mode === "one" ? (
        <FormGrid>
          <Field label="Security">
            <Select value={securityID} onChange={(event) => setSecurityID(event.target.value)}>
              <option value="">Pick an instrument…</option>
              {securities.map((security) => (
                <option key={security.id} value={security.id}>
                  {security.code} — {security.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date">
            <Input
              type="date"
              value={priceDate}
              onChange={(event) => setPriceDate(event.target.value)}
            />
          </Field>
          <Field
            label="Type"
            hint="A clean price and a dirty one for the same sukuk differ by the accrued profit."
          >
            <Select value={priceType} onChange={(event) => setPriceType(event.target.value)}>
              <option value="CLOSE">Close</option>
              <option value="MID">Mid</option>
              <option value="CLEAN">Clean</option>
              <option value="DIRTY">Dirty</option>
              <option value="NAV">NAV</option>
              <option value="VALUATION">Valuation</option>
            </Select>
          </Field>
          <Field label="Price">
            <Input
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              placeholder="45.80"
            />
          </Field>
          <Field label="Where it came from">
            <Select value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="FEED_NSE">NSE feed</option>
              <option value="FEED_CBK">CBK feed</option>
              <option value="CUSTODIAN">Custodian</option>
              <option value="COUNTERPARTY">Counterparty</option>
              <option value="MODEL">Model</option>
              <option value="INDEPENDENT_VALUER">Independent valuer</option>
            </Select>
          </Field>
          <Field
            label="Reference"
            hint="Whatever identifies the figure at the source, so a disputed price can be taken back to it."
          >
            <Input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Statement 4471"
            />
          </Field>
        </FormGrid>
      ) : (
        <FormGrid>
          <Field label="Layout">
            <Select value={layout} onChange={(event) => setLayout(event.target.value)}>
              <option value="NSE_DAILY">NSE daily price list</option>
              <option value="CBK_BOND_PRICES">CBK bond prices</option>
              <option value="CUSTODIAN_VALUATION">Custodian valuation statement</option>
              <option value="SIMPLE">Code and price</option>
            </Select>
          </Field>
          <Field
            label="Date the file is for"
            hint="A daily list is named by its date rather than dated in its rows."
          >
            <Input
              type="date"
              value={priceDate}
              onChange={(event) => setPriceDate(event.target.value)}
            />
          </Field>
          <Field label="Where the file came from">
            <Input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="nse-20261024.csv"
            />
          </Field>
        </FormGrid>
      )}

      {mode === "file" ? (
        <Field
          label="The file"
          hint="Paste it, header row included. Comma or tab delimited. Columns are matched by name, so an extra column in the middle is harmless — but a file with no price column is refused whole rather than loaded as whatever sat in that position."
        >
          <Textarea
            rows={8}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={"Code,Closing Price\nEQ-KQ,45.80"}
          />
        </Field>
      ) : null}

      <FormError message={error} />
      <FormSuccess message={note} />

      <div className="flex gap-2 mt-2">
        {mode === "file" ? (
          <>
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={pending || content.trim() === ""}
              onClick={() =>
                void run(async () => {
                  const preview = await previewPriceFeed({
                    layout,
                    content,
                    price_date: priceDate,
                    reference,
                  });
                  return `${preview.rows} ${
                    preview.rows === 1 ? "price" : "prices"
                  } in the file. Nothing stored yet.`;
                })
              }
            >
              {pending ? "Reading…" : "Check the file"}
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending || content.trim() === ""}
              onClick={() =>
                void run(async () => {
                  const result = await loadPriceFeed({
                    layout,
                    content,
                    price_date: priceDate,
                    reference,
                  });
                  return summariseLoad(result);
                })
              }
            >
              {pending ? "Loading…" : "Load the file"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={pending || securityID === "" || price.trim() === ""}
            onClick={() =>
              void run(async () => {
                const result = await ingestPrices({
                  security_id: securityID,
                  price_date: priceDate,
                  price_type: priceType,
                  price: price.trim(),
                  source,
                  source_reference: reference,
                });
                return summariseLoad(result);
              })
            }
          >
            {pending ? "Loading…" : "Load the price"}
          </button>
        )}
      </div>
    </Card>
  );
}

function summariseLoad(result: {
  accepted: number;
  superseded: number;
  unchanged: number;
  rejected: number;
  results: { security_code: string; problem?: string }[];
}): string {
  const parts: string[] = [];
  if (result.accepted > 0) {
    parts.push(
      `${result.accepted} loaded${
        result.superseded > 0 ? ` (${result.superseded} superseding an earlier figure)` : ""
      }`,
    );
  }
  if (result.unchanged > 0) parts.push(`${result.unchanged} already on file unchanged`);
  if (result.rejected > 0) {
    const first = result.results.find((row) => row.problem);
    parts.push(
      `${result.rejected} rejected${first ? ` — ${first.security_code}: ${first.problem}` : ""}`,
    );
  }
  return parts.length > 0 ? parts.join(", ") : "Nothing to load.";
}

/* ---- Overrides --------------------------------------------------------- */

/** Asking for a price by hand. Nothing is priced by this — a second person
 *  has to agree, and the reason is on the record either way. */
function RaiseOverride({ securities }: { securities: Security[] }) {
  const router = useRouter();
  const [securityID, setSecurityID] = useState("");
  const [priceDate, setPriceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [priceType, setPriceType] = useState("CLOSE");
  const [proposed, setProposed] = useState("");
  const [reasonCode, setReasonCode] = useState("NO_FEED");
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const reasonShort = reason.trim().length < 20;

  return (
    <Card title="Ask for a price to be set by hand" className="mt-3.5">
      <p className="muted mt-0">
        For a date with genuinely no price to load. The reason is the record an inspector asks for
        when a valuation turns on a hand-typed figure, so it has to run to at least twenty
        characters and carry one of the listed causes. Nothing is priced until a second person
        agrees — and never the person who asked.
      </p>

      <FormGrid>
        <Field label="Security">
          <Select value={securityID} onChange={(event) => setSecurityID(event.target.value)}>
            <option value="">Pick an instrument…</option>
            {securities.map((security) => (
              <option key={security.id} value={security.id}>
                {security.code} — {security.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input
            type="date"
            value={priceDate}
            onChange={(event) => setPriceDate(event.target.value)}
          />
        </Field>
        <Field label="Type">
          <Select value={priceType} onChange={(event) => setPriceType(event.target.value)}>
            <option value="CLOSE">Close</option>
            <option value="MID">Mid</option>
            <option value="CLEAN">Clean</option>
            <option value="DIRTY">Dirty</option>
            <option value="NAV">NAV</option>
            <option value="VALUATION">Valuation</option>
          </Select>
        </Field>
        <Field label="Price asked for">
          <Input
            inputMode="decimal"
            value={proposed}
            onChange={(event) => setProposed(event.target.value)}
            placeholder="47.00"
          />
        </Field>
        <Field label="Cause">
          <Select value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
            <option value="NO_FEED">No feed published</option>
            <option value="STALE_FEED">The feed figure is stale</option>
            <option value="FEED_ERROR">The feed figure is wrong</option>
            <option value="CORPORATE_ACTION_ADJUSTMENT">A corporate action adjustment</option>
            <option value="ILLIQUID">The instrument does not trade</option>
            <option value="VALUER_REPORT">An independent valuation</option>
          </Select>
        </Field>
        <Field
          label="Valuation report"
          hint="Required when the cause is an independent valuation: an override citing a report without it on file cites nothing."
        >
          <Input
            value={evidence}
            onChange={(event) => setEvidence(event.target.value)}
            placeholder="Document id"
          />
        </Field>
      </FormGrid>

      <Field
        label="Why"
        hint={
          reasonShort
            ? `${20 - reason.trim().length} more characters needed — this is the record behind any valuation struck on the figure.`
            : "On the record for as long as the price is."
        }
      >
        <Textarea
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="The NSE list did not publish on 26 October and the custodian confirmed 47.00"
        />
      </Field>

      <FormError message={error} />
      <FormSuccess message={note} />

      <button
        type="button"
        className="btn-primary text-xs mt-2"
        disabled={pending || securityID === "" || proposed.trim() === "" || reasonShort}
        onClick={() => {
          setError(null);
          setNote(null);
          setPending(true);
          void (async () => {
            try {
              await requestPriceOverride({
                security_id: securityID,
                price_date: priceDate,
                price_type: priceType,
                proposed_price: proposed.trim(),
                reason_code: reasonCode,
                reason: reason.trim(),
                evidence_document_id: evidence.trim() || undefined,
              });
              setNote("Recorded, and waiting on a second person. Nothing is priced yet.");
              setReason("");
              setProposed("");
              router.refresh();
            } catch (cause) {
              setError(
                cause instanceof ApiError ? cause.message : "Could not record the request",
              );
            } finally {
              setPending(false);
            }
          })();
        }}
      >
        {pending ? "Recording…" : "Ask for the override"}
      </button>
    </Card>
  );
}

/** The register of hand-set prices: asked for, agreed, refused. Kept whole,
 *  because a refused override is as much a part of the record as an approved
 *  one. */
function Overrides({
  overrides,
  canDecide,
  actorID,
}: {
  overrides: PriceOverrideRequest[];
  canDecide: boolean;
  actorID: number;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);

  const columns: Column<PriceOverrideRequest>[] = [
    { header: "Date", cell: (row) => formatPeriodDate(row.price_date) },
    { header: "Type", cell: (row) => row.price_type },
    {
      header: "From",
      align: "right",
      cell: (row) =>
        row.previous_price ? (
          formatNumber(Number(row.previous_price))
        ) : (
          <span className="muted">no price</span>
        ),
    },
    {
      header: "To",
      align: "right",
      cell: (row) => <strong>{formatNumber(Number(row.proposed_price))}</strong>,
    },
    { header: "Cause", cell: (row) => row.reason_code.replace(/_/g, " ").toLowerCase() },
    { header: "Asked by", cell: (row) => row.requested_by_name ?? "—" },
    {
      header: "",
      cell: (row) =>
        row.state === "PENDING" ? (
          <Pill tone="amber">Awaiting a decision</Pill>
        ) : row.state === "APPROVED" ? (
          <Pill tone="green">Agreed</Pill>
        ) : (
          <Pill tone="red">Refused</Pill>
        ),
    },
  ];

  return (
    <Card title="Prices set by hand" className="mt-3.5">
      <DataTable
        columns={columns}
        rows={overrides}
        rowKey={(row) => row.id}
        empty="No price has been set by hand."
        expandedKey={expanded}
        onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
        renderExpanded={(row) => (
          <OverrideDetail
            request={row}
            canDecide={canDecide}
            askedByMe={row.requested_by_user_id === actorID}
            onDone={() => router.refresh()}
          />
        )}
      />
    </Card>
  );
}

function OverrideDetail({
  request,
  canDecide,
  askedByMe,
  onDone,
}: {
  request: PriceOverrideRequest;
  canDecide: boolean;
  askedByMe: boolean;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // The separation the server enforces, stated here so a reader knows why the
  // buttons are absent rather than guessing at a permissions problem.
  const mayDecide = canDecide && !askedByMe && request.state === "PENDING";

  async function run(label: string, action: () => Promise<unknown>) {
    setError(null);
    setPending(label);
    try {
      await action();
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      <p className="mt-0">
        <strong>Why:</strong> {request.reason}
      </p>
      {request.evidence_document_id ? (
        <p className="muted">Evidence on file: {request.evidence_document_id}</p>
      ) : null}
      {request.state !== "PENDING" ? (
        <p className="muted">
          {request.state === "APPROVED" ? "Agreed" : "Refused"} by{" "}
          {request.decided_by_name ?? "—"}
          {request.decided_at ? ` on ${formatDateTime(request.decided_at)}` : ""}
          {request.decision_note ? ` — ${request.decision_note}` : ""}
        </p>
      ) : null}

      {request.state === "PENDING" && askedByMe ? (
        <p className="muted">
          You asked for this one, so somebody else has to agree it. A price a single person can set
          and sign off is a price nobody checked.
        </p>
      ) : null}

      {mayDecide ? (
        <>
          <Field
            label="Note"
            hint="Required to refuse, in at least ten characters: a refusal the requester cannot act on is a dead end."
          >
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <FormError message={error} />
          <div className="flex gap-2 mt-2">
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending !== null}
              onClick={() =>
                void run("agree the override", () => approvePriceOverride(request.id, note))
              }
            >
              {pending === "agree the override" ? "Agreeing…" : "Agree — set the price"}
            </button>
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={pending !== null || note.trim().length < 10}
              onClick={() =>
                void run("refuse the override", () => rejectPriceOverride(request.id, note.trim()))
              }
            >
              {pending === "refuse the override" ? "Refusing…" : "Refuse"}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ---- Tables ------------------------------------------------------------ */

const exceptionColumns: Column<PriceException>[] = [
  {
    header: "Security",
    cell: (row) => (
      <>
        {row.security_code || row.security_id.slice(0, 8)}
        <span className="muted block">{row.asset_class_code}</span>
      </>
    ),
  },
  {
    header: "Problem",
    cell: (row) =>
      row.kind === "MISSING" ? (
        <Pill tone="red">No price</Pill>
      ) : (
        <Pill tone="amber">Stale</Pill>
      ),
  },
  {
    header: "Last priced",
    cell: (row) =>
      row.last_price_date ? (
        <>
          {formatPeriodDate(row.last_price_date)}
          {row.age_business_days ? (
            <span className="muted block">
              {row.age_business_days} business {row.age_business_days === 1 ? "day" : "days"} ago
            </span>
          ) : null}
        </>
      ) : (
        <span className="muted">never</span>
      ),
  },
  {
    header: "Stops a close",
    cell: (row) =>
      row.severity === "HARD" ? <Pill tone="red">Yes</Pill> : <Pill tone="grey">No</Pill>,
  },
  { header: "Detail", cell: (row) => <span className="muted">{row.detail}</span> },
];

const ruleColumns: Column<PriceStalenessRule>[] = [
  { header: "Asset class", cell: (row) => row.asset_class_code.replace(/_/g, " ") },
  {
    header: "Window",
    align: "right",
    cell: (row) =>
      row.max_age_business_days === 0 ? (
        <span className="muted">same day</span>
      ) : (
        `${row.max_age_business_days} business ${row.max_age_business_days === 1 ? "day" : "days"}`
      ),
  },
  {
    header: "Past it",
    cell: (row) =>
      row.severity === "HARD" ? (
        <Pill tone="red">Blocks a close</Pill>
      ) : (
        <Pill tone="grey">Reported only</Pill>
      ),
  },
  {
    header: "Carry forward",
    cell: (row) =>
      row.carry_forward_allowed ? (
        <Pill tone="green">Allowed</Pill>
      ) : (
        <Pill tone="grey">Valued on a schedule</Pill>
      ),
  },
  { header: "Notes", cell: (row) => <span className="muted">{row.notes ?? ""}</span> },
];

const benchmarkColumns: Column<Benchmark>[] = [
  { header: "Code", cell: (row) => row.code },
  { header: "Name", cell: (row) => row.name },
  { header: "Currency", cell: (row) => row.currency },
  {
    header: "",
    cell: (row) => (row.active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Retired</Pill>),
  },
];
