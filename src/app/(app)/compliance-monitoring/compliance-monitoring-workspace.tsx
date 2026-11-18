"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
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
  evaluateMandate,
  reviewMandateBreach,
  runMandateSweep,
  setMandateRule,
} from "@/lib/api/compliance-ops";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTime, formatPeriodDate } from "@/lib/format";
import type {
  MandateBreach,
  MandateEvaluation,
  MandateRule,
  Portfolio,
  RuleEvaluation,
} from "@/lib/types";

/**
 * The rules, what they say about a portfolio right now, and the breaches
 * waiting on somebody's judgement.
 *
 * Measuring and raising are deliberately separate. Checking a portfolio reads
 * its rules and writes nothing, so it can be done at any time without
 * consequence; the sweep is what puts a dated breach on file, and the day
 * close waits on those being reviewed. Reviewing one is a decision — corrected
 * or accepted, with a reason — rather than a tick.
 */
export function ComplianceMonitoringWorkspace({
  rules,
  breaches,
  portfolios,
}: {
  rules: MandateRule[];
  breaches: MandateBreach[];
  portfolios: Portfolio[];
}) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.mandateRulesWrite);
  const canReview = can(PERMISSIONS.mandateBreachReview);

  const unreviewed = breaches.filter((row) => row.status === "OPEN");
  const hard = unreviewed.filter((row) => row.severity === "HARD");

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="Rules in force"
          value={rules.length}
          hint="Portfolio, fund and firm, all applying at once"
        />
        <KpiCard
          label="Unreviewed breaches"
          value={unreviewed.length}
          tone={unreviewed.length === 0 ? "positive" : "negative"}
          hint="The day cannot close while any stands"
        />
        <KpiCard
          label="On a hard rule"
          value={hard.length}
          tone={hard.length === 0 ? "neutral" : "negative"}
          hint="Of those, the ones on a hard restriction"
        />
        <KpiCard
          label="Reviewed"
          value={breaches.length - unreviewed.length}
          hint={`of ${breaches.length} raised`}
        />
      </Grid>

      <CheckPortfolio portfolios={portfolios} canSweep={canWrite} />

      <Card title="Breaches" className="mt-3.5">
        <p className="muted mt-0">
          A passive breach is the market having moved a percentage — the holding did not change,
          its share of the portfolio did. An active one is a trade that broke a rule. Both need a
          decision; only one needs somebody to explain a trade.
        </p>
        <BreachList breaches={breaches} canReview={canReview} />
      </Card>

      {canWrite ? <AddRule portfolios={portfolios} /> : null}

      <Card title="Rules in force" className="mt-3.5">
        <p className="muted mt-0">
          A rule is never edited: changing one closes the current version and opens a new one,
          because a trade allowed last month was allowed under the rules in force then. Where a
          rule names a risk-appetite limit, the threshold is the Board&apos;s figure rather than a
          copy of it.
        </p>
        <DataTable
          columns={ruleColumns}
          rows={rules}
          rowKey={(row) => row.id}
          empty="No rules in force. Only the related-party cap is seeded from regulation; the rest belong to mandates somebody negotiated."
        />
      </Card>
    </>
  );
}

/* ---- Checking ---------------------------------------------------------- */

function CheckPortfolio({
  portfolios,
  canSweep,
}: {
  portfolios: Portfolio[];
  canSweep: boolean;
}) {
  const router = useRouter();
  const [portfolioID, setPortfolioID] = useState("");
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [evaluation, setEvaluation] = useState<MandateEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function run(label: string, action: () => Promise<string>) {
    setError(null);
    setNote(null);
    setPending(label);
    try {
      setNote(await action());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <Card title="Check a portfolio" className="mt-3.5">
        <p className="muted mt-0">
          Reads the rules and writes nothing, so it can be run at any time. The sweep is what puts
          a dated breach on file — run it after the day&apos;s trading and after the valuation,
          because a percentage of NAV needs the NAV.
        </p>

        <FormGrid>
          <Field label="Portfolio">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">Every portfolio with activity</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="As at">
            <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
          </Field>
        </FormGrid>

        <FormError message={error} />
        <FormSuccess message={note} />

        <div className="flex gap-2 mt-2">
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={pending !== null || portfolioID === ""}
            onClick={() =>
              void run("check the portfolio", async () => {
                const result = await evaluateMandate(portfolioID, asOf);
                setEvaluation(result);
                return result.failed === 0
                  ? `Every rule in force is satisfied as at ${asOf}.`
                  : `${result.failed} ${result.failed === 1 ? "rule" : "rules"} outside their limits, ${result.hard_failed} on a hard restriction. Nothing recorded.`;
              })
            }
          >
            {pending === "check the portfolio" ? "Measuring…" : "Measure the rules"}
          </button>
          {canSweep ? (
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={pending !== null}
              onClick={() =>
                void run("run the sweep", async () => {
                  const report = await runMandateSweep(
                    asOf,
                    portfolioID ? [portfolioID] : undefined,
                  );
                  router.refresh();
                  return `${report.rules_evaluated} rules across ${report.portfolios} ${
                    report.portfolios === 1 ? "portfolio" : "portfolios"
                  }: ${report.breaches_raised} new ${
                    report.breaches_raised === 1 ? "breach" : "breaches"
                  }, ${report.breaches_already_open} already open.`;
                })
              }
            >
              {pending === "run the sweep" ? "Sweeping…" : "Run the sweep"}
            </button>
          ) : null}
        </div>
      </Card>

      {evaluation ? (
        <Card title={`${evaluation.portfolio_name ?? "Portfolio"} as at ${evaluation.as_of}`} className="mt-3.5">
          {evaluation.net_asset_value ? (
            <p className="muted mt-0">
              Measured against a NAV of {evaluation.net_asset_value}. A rule whose figure cannot
              be worked out is shown rather than reported as satisfied.
            </p>
          ) : (
            <p className="muted mt-0">
              No valuation on file for that date, so the percentage rules cannot be measured.
              Value the portfolio first.
            </p>
          )}
          <DataTable
            columns={evaluationColumns}
            rows={evaluation.rules}
            rowKey={(row) => row.rule_id}
            empty="No rules in force for this portfolio."
          />
        </Card>
      ) : null}
    </>
  );
}

/* ---- Breaches ---------------------------------------------------------- */

function BreachList({
  breaches,
  canReview,
}: {
  breaches: MandateBreach[];
  canReview: boolean;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <DataTable
      columns={breachColumns}
      rows={breaches}
      rowKey={(row) => row.id}
      empty="No breach has been raised."
      expandedKey={expanded}
      onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
      renderExpanded={(row) => (
        <BreachReview breach={row} canReview={canReview} onDone={() => router.refresh()} />
      )}
    />
  );
}

function BreachReview({
  breach,
  canReview,
  onDone,
}: {
  breach: MandateBreach;
  canReview: boolean;
  onDone: () => void;
}) {
  const [status, setStatus] = useState("CORRECTED");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div>
      <p className="mt-0">{breach.description}</p>
      {breach.reviewed_at ? (
        <p className="muted">
          {breach.status === "ACCEPTED" ? "Accepted" : "Corrected"} by{" "}
          {breach.reviewed_by_name} on {formatDateTime(breach.reviewed_at)} —{" "}
          {breach.review_note}
        </p>
      ) : null}

      {canReview && breach.status === "OPEN" ? (
        <>
          <FormGrid>
            <Field label="What was decided">
              <Select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="CORRECTED">Corrected — the position has been brought back</option>
                <option value="ACCEPTED">Accepted — left as it is, for a reason</option>
                <option value="REVIEWED">Reviewed — looked at, no action needed</option>
              </Select>
            </Field>
          </FormGrid>
          <Field
            label="Why"
            hint="At least ten characters. Accepting a breach is a legitimate answer; it just has to be somebody's decision on the record."
          >
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </Field>
          <FormError message={error} />
          <button
            type="button"
            className="btn-primary text-xs mt-2"
            disabled={pending || note.trim().length < 10}
            onClick={() => {
              setError(null);
              setPending(true);
              void (async () => {
                try {
                  await reviewMandateBreach(breach.id, status, note.trim());
                  onDone();
                } catch (cause) {
                  setError(
                    cause instanceof ApiError ? cause.message : "Could not record the review",
                  );
                } finally {
                  setPending(false);
                }
              })();
            }}
          >
            {pending ? "Recording…" : "Record the review"}
          </button>
        </>
      ) : null}
    </div>
  );
}

/* ---- Adding a rule ----------------------------------------------------- */

function AddRule({ portfolios }: { portfolios: Portfolio[] }) {
  const router = useRouter();
  const [scope, setScope] = useState("PORTFOLIO");
  const [portfolioID, setPortfolioID] = useState("");
  const [ruleType, setRuleType] = useState("ASSET_CLASS_BAND");
  const [scopeKey, setScopeKey] = useState("");
  const [operator, setOperator] = useState("LTE");
  const [thresholdMin, setThresholdMin] = useState("");
  const [thresholdMax, setThresholdMax] = useState("");
  const [severity, setSeverity] = useState("HARD");
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [clause, setClause] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const needsKey = [
    "ASSET_CLASS_BAND",
    "ISSUER_CAP",
    "CURRENCY_CAP",
    "SINGLE_SECURITY_CAP",
    "COUNTERPARTY_CAP",
  ].includes(ruleType);
  const measure = ruleType === "MAX_TENOR_MONTHS" ? "MONTHS" : "PCT_OF_PORTFOLIO_NAV";

  return (
    <Card title="Add a rule" className="mt-3.5">
      <p className="muted mt-0">
        Opens a new version and closes the one it replaces the day before it starts. Both stay on
        file, so a trade allowed under the old rule still reads under it.
      </p>

      <FormGrid>
        <Field label="Applies to">
          <Select value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="PORTFOLIO">One portfolio</option>
            <option value="FIRM">Every mandate</option>
          </Select>
        </Field>
        {scope === "PORTFOLIO" ? (
          <Field label="Portfolio">
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              <option value="">Pick a portfolio…</option>
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Restriction">
          <Select value={ruleType} onChange={(event) => setRuleType(event.target.value)}>
            <option value="ASSET_CLASS_BAND">An asset class&apos;s share of NAV</option>
            <option value="SINGLE_SECURITY_CAP">One instrument&apos;s share of NAV</option>
            <option value="ISSUER_CAP">One issuer&apos;s share of NAV</option>
            <option value="CURRENCY_CAP">One currency&apos;s share of NAV</option>
            <option value="MIN_CASH">A floor on cash</option>
            <option value="MAX_TENOR_MONTHS">A ceiling on tenor</option>
          </Select>
        </Field>
        {needsKey ? (
          <Field
            label="About what"
            hint="An asset class code, an issuer, a currency, an instrument code."
          >
            <Input
              value={scopeKey}
              onChange={(event) => setScopeKey(event.target.value)}
              placeholder="SUKUK"
            />
          </Field>
        ) : null}
        <Field label="Test">
          <Select value={operator} onChange={(event) => setOperator(event.target.value)}>
            <option value="LTE">At most</option>
            <option value="GTE">At least</option>
            <option value="BETWEEN">Within a band</option>
          </Select>
        </Field>
        {operator !== "LTE" ? (
          <Field label={operator === "GTE" ? "At least" : "Band floor"}>
            <Input
              inputMode="decimal"
              value={thresholdMin}
              onChange={(event) => setThresholdMin(event.target.value)}
              placeholder="5"
            />
          </Field>
        ) : null}
        {operator !== "GTE" ? (
          <Field label={operator === "LTE" ? "At most" : "Band ceiling"}>
            <Input
              inputMode="decimal"
              value={thresholdMax}
              onChange={(event) => setThresholdMax(event.target.value)}
              placeholder="30"
            />
          </Field>
        ) : null}
        <Field
          label="If it fails"
          hint="A hard rule's unreviewed breach stops the day being closed."
        >
          <Select value={severity} onChange={(event) => setSeverity(event.target.value)}>
            <option value="HARD">Hard — stops the day close</option>
            <option value="SOFT">Soft — reported only</option>
          </Select>
        </Field>
        <Field label="In force from">
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </Field>
        <Field label="Where it comes from" hint="The IPS clause, or the regulation.">
          <Input
            value={clause}
            onChange={(event) => setClause(event.target.value)}
            placeholder="IPS 4.3"
          />
        </Field>
      </FormGrid>

      <FormError message={error} />
      <FormSuccess message={note} />

      <button
        type="button"
        className="btn-primary text-xs mt-2"
        disabled={
          pending ||
          (scope === "PORTFOLIO" && portfolioID === "") ||
          (needsKey && scopeKey.trim() === "") ||
          (thresholdMin.trim() === "" && thresholdMax.trim() === "")
        }
        onClick={() => {
          setError(null);
          setNote(null);
          setPending(true);
          void (async () => {
            try {
              await setMandateRule({
                scope,
                portfolio_id: scope === "PORTFOLIO" ? portfolioID : undefined,
                rule_type: ruleType,
                measure,
                scope_key: needsKey ? scopeKey.trim() : undefined,
                operator,
                threshold_min: thresholdMin.trim() || undefined,
                threshold_max: thresholdMax.trim() || undefined,
                severity,
                source_clause: clause.trim() || undefined,
                effective_from: effectiveFrom,
              });
              setNote(`In force from ${effectiveFrom}.`);
              router.refresh();
            } catch (cause) {
              setError(cause instanceof ApiError ? cause.message : "Could not add the rule");
            } finally {
              setPending(false);
            }
          })();
        }}
      >
        {pending ? "Adding…" : "Add the rule"}
      </button>
    </Card>
  );
}

/* ---- Tables ------------------------------------------------------------ */

const ruleColumns: Column<MandateRule>[] = [
  {
    header: "Restriction",
    cell: (row) => (
      <>
        {row.rule_type.replace(/_/g, " ").toLowerCase()}
        {row.scope_key ? <span className="muted block">{row.scope_key}</span> : null}
      </>
    ),
  },
  {
    header: "Applies to",
    cell: (row) =>
      row.scope === "FIRM" ? (
        "every mandate"
      ) : (
        <>
          {row.scope.toLowerCase()}
          <span className="muted block">
            {(row.portfolio_id ?? row.fund_id ?? "").slice(0, 8)}
          </span>
        </>
      ),
  },
  {
    header: "Limit",
    align: "right",
    cell: (row) => (
      <>
        {describeLimit(row)}
        {row.limit_code ? (
          <span className="muted block" title="Read from the Board's register">
            {row.limit_code}
          </span>
        ) : null}
      </>
    ),
  },
  {
    header: "When",
    cell: (row) => (
      <span className="muted">
        {row.applies_pre_trade && row.applies_post_trade
          ? "before and after a trade"
          : row.applies_pre_trade
            ? "before a trade"
            : "after a trade"}
      </span>
    ),
  },
  { header: "From", cell: (row) => formatPeriodDate(row.effective_from) },
  {
    header: "",
    cell: (row) =>
      row.severity === "HARD" ? (
        <Pill tone="red">Hard</Pill>
      ) : (
        <Pill tone="grey">Soft</Pill>
      ),
  },
];

function describeLimit(rule: MandateRule): string {
  const unit = rule.measure === "MONTHS" ? " months" : "%";
  const min = rule.threshold_min ? Number(rule.threshold_min).toFixed(2) : null;
  const max = rule.threshold_max ? Number(rule.threshold_max).toFixed(2) : null;
  if (min && max) return `${min} to ${max}${unit}`;
  if (max) return `at most ${max}${unit}`;
  if (min) return `at least ${min}${unit}`;
  return "nothing held";
}

const evaluationColumns: Column<RuleEvaluation>[] = [
  {
    header: "Restriction",
    cell: (row) => (
      <>
        {row.rule_type.replace(/_/g, " ").toLowerCase()}
        {row.scope_key ? <span className="muted block">{row.scope_key}</span> : null}
      </>
    ),
  },
  {
    header: "Measured",
    align: "right",
    cell: (row) =>
      row.measured_value ? row.measured_value : <span className="muted">not measurable</span>,
  },
  {
    header: "Against",
    align: "right",
    cell: (row) => (
      <>
        {row.threshold_min && row.threshold_max
          ? `${row.threshold_min} to ${row.threshold_max}`
          : (row.threshold_max ?? row.threshold_min ?? "—")}
        {row.threshold_source && row.threshold_source !== "the rule" ? (
          <span className="muted block">{row.threshold_source}</span>
        ) : null}
      </>
    ),
  },
  {
    header: "",
    cell: (row) =>
      row.passed ? (
        <Pill tone="green">Within</Pill>
      ) : row.severity === "HARD" ? (
        <Pill tone="red">Outside by {row.excess}</Pill>
      ) : (
        <Pill tone="amber">Outside by {row.excess}</Pill>
      ),
  },
  { header: "Detail", cell: (row) => <span className="muted">{row.detail}</span> },
];

const breachColumns: Column<MandateBreach>[] = [
  { header: "As at", cell: (row) => formatPeriodDate(row.as_of) },
  {
    header: "Restriction",
    cell: (row) => (
      <>
        {row.rule_type.replace(/_/g, " ").toLowerCase()}
        {row.scope_key ? <span className="muted block">{row.scope_key}</span> : null}
      </>
    ),
  },
  { header: "Measured", align: "right", cell: (row) => row.measured_value },
  {
    header: "Outside by",
    align: "right",
    cell: (row) =>
      Number(row.excess) === 0 ? (
        <span className="muted">—</span>
      ) : (
        <span className="text-negative">{row.excess}</span>
      ),
  },
  {
    header: "Cause",
    cell: (row) =>
      row.origin === "ACTIVE" ? (
        <Pill tone="red">A trade</Pill>
      ) : (
        <Pill tone="amber">The market moved</Pill>
      ),
  },
  {
    header: "",
    cell: (row) =>
      row.status === "OPEN" ? (
        <Pill tone="red">Unreviewed</Pill>
      ) : row.status === "ACCEPTED" ? (
        <Pill tone="blue">Accepted</Pill>
      ) : (
        <Pill tone="green">{row.status.toLowerCase()}</Pill>
      ),
  },
];
