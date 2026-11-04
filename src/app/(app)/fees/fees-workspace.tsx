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
import { runFeeAccrual, setFeeTerms } from "@/lib/api/valuation";
import { useAuth } from "@/lib/auth/auth-context";
import { formatNumber, formatPeriodDate } from "@/lib/format";
import type {
  FeeAccrualResult,
  FeeAccrualState,
  MandateFeeTerms,
  Portfolio,
} from "@/lib/types";

/**
 * The schedules, the accrual, and what is sitting on the fee payable.
 *
 * The accrual reports before it posts, which matters more here than
 * elsewhere: a fee is money leaving the client's NAV, and the figure should
 * be read before it is committed. A run repeated on the same day posts
 * nothing — what gets posted is the delta of the rounded cumulative, so the
 * nightly job is safe to repeat and a year of accruals cannot drift from the
 * year's fee by the sum of 365 roundings.
 */
export function FeesWorkspace({
  terms,
  accruals,
  portfolios,
}: {
  terms: MandateFeeTerms[];
  accruals: FeeAccrualState[];
  portfolios: Portfolio[];
}) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.feesWrite);
  const canAccrue = can(PERMISSIONS.feesAccrue);

  const open = terms.filter((row) => !row.effective_to);
  const payable = accruals.reduce((total, row) => total + Number(row.cumulative_posted), 0);

  return (
    <>
      <Grid cols={3}>
        <KpiCard
          label="Schedules in force"
          value={open.length}
          hint={`${terms.length} on file, including those closed`}
        />
        <KpiCard
          label="Accrued and not invoiced"
          value={formatNumber(payable)}
          hint={`${accruals.length} ${accruals.length === 1 ? "period" : "periods"} running`}
        />
        <KpiCard
          label="Firm default"
          value={firmRate(open)}
          hint="What a mandate is charged where it has negotiated nothing else"
        />
      </Grid>

      {canAccrue ? <AccrueFees portfolios={portfolios} /> : null}

      {canWrite ? <SetSchedule portfolios={portfolios} /> : null}

      <Card title="Fee schedules" className="mt-3.5">
        <p className="muted mt-0">
          Most specific wins: a portfolio&apos;s own schedule, then its fund&apos;s, then the
          firm&apos;s default. Closed rows are kept — a fee charged under them still reads under
          them.
        </p>
        <DataTable
          columns={termsColumns}
          rows={terms}
          rowKey={(row) => row.id}
          empty="No fee schedule on file. Until the firm sets a default, nothing can be accrued."
        />
      </Card>

      <Card title="What is on the fee payable" className="mt-3.5">
        <p className="muted mt-0">
          The running total per period, so a balance on the payable can always be accounted for:
          which terms, which base, how far it has been accrued.
        </p>
        <DataTable
          columns={accrualColumns}
          rows={accruals}
          rowKey={(row) => `${row.portfolio_id}-${row.fee_type}-${row.period_start}`}
          empty="Nothing accrued yet."
        />
      </Card>
    </>
  );
}

/* ---- Accruing ---------------------------------------------------------- */

function AccrueFees({ portfolios }: { portfolios: Portfolio[] }) {
  const router = useRouter();
  const [portfolioID, setPortfolioID] = useState("");
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [checkerID, setCheckerID] = useState("");
  const [results, setResults] = useState<FeeAccrualResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function run(commit: boolean) {
    setError(null);
    setNote(null);
    setPending(commit ? "commit" : "dry");
    try {
      const report = await runFeeAccrual({
        as_of: asOf,
        portfolio_ids: portfolioID ? [portfolioID] : undefined,
        commit,
        checker_user_id: commit ? Number(checkerID) || undefined : undefined,
      });
      setResults(report.accruals);
      setNote(
        commit
          ? `${report.posted} posted, ${report.nothing_to_accrue} with nothing to accrue, ${report.skipped} skipped.`
          : "Nothing written. This is what a committed run would post.",
      );
      if (commit) router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The accrual could not be run");
    } finally {
      setPending(null);
    }
  }

  return (
    <Card title="Accrue the fee" className="mt-3.5">
      <p className="muted mt-0">
        Walks the days to the date given, resolving the schedule in force on each one and charging
        each day its own NAV — before the fee, because charging a fee on a NAV already net of the
        fee would compound it against the client. A repeat run on the same day posts nothing.
      </p>

      <FormGrid>
        <Field label="Portfolio">
          <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
            <option value="">Every portfolio with ledger activity</option>
            {portfolios.map((portfolio) => (
              <option key={portfolio.id} value={portfolio.id}>
                {portfolio.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Accrue to">
          <Input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} />
        </Field>
        <Field
          label="Checked by"
          hint="Needed only to post: a fee accrual is an entry in the client's book. Not you."
        >
          <Input
            inputMode="numeric"
            value={checkerID}
            onChange={(event) => setCheckerID(event.target.value)}
            placeholder="User id"
          />
        </Field>
      </FormGrid>

      <FormError message={error} />
      <FormSuccess message={note} />

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={pending !== null}
          onClick={() => void run(false)}
        >
          {pending === "dry" ? "Working it out…" : "Work it out — post nothing"}
        </button>
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={pending !== null || checkerID.trim() === ""}
          onClick={() => void run(true)}
        >
          {pending === "commit" ? "Posting…" : "Post the accrual"}
        </button>
      </div>

      {results && results.length > 0 ? (
        <div className="mt-3">
          <DataTable
            columns={resultColumns}
            rows={results}
            rowKey={(row) => row.portfolio_id + row.fee_type}
            empty="Nothing to accrue."
          />
        </div>
      ) : null}
    </Card>
  );
}

/* ---- Setting a schedule ------------------------------------------------ */

function SetSchedule({ portfolios }: { portfolios: Portfolio[] }) {
  const router = useRouter();
  const [scope, setScope] = useState("FIRM");
  const [portfolioID, setPortfolioID] = useState("");
  const [feeType, setFeeType] = useState("MANAGEMENT");
  const [feeBase, setFeeBase] = useState("AVERAGE_DAILY_NAV");
  const [bps, setBps] = useState("125");
  const [convention, setConvention] = useState("ACT_365");
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const rate = Number(bps);

  return (
    <Card title="Set a fee schedule" className="mt-3.5">
      <p className="muted mt-0">
        Opens new terms and closes whatever they replace the day before they start. Both stay on
        file, so a fee charged under the old schedule still reads under it. Rates are in basis
        points: 125 bps is 1.25% a year.
      </p>

      <FormGrid>
        <Field label="Applies to">
          <Select value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="FIRM">Every mandate — the firm&apos;s default</option>
            <option value="PORTFOLIO">One portfolio</option>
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
        <Field label="Fee">
          <Select value={feeType} onChange={(event) => setFeeType(event.target.value)}>
            <option value="MANAGEMENT">Management</option>
            <option value="ADMIN">Administration</option>
            <option value="PERFORMANCE">Performance</option>
          </Select>
        </Field>
        <Field label="Charged on">
          <Select value={feeBase} onChange={(event) => setFeeBase(event.target.value)}>
            <option value="AVERAGE_DAILY_NAV">The average daily NAV</option>
            <option value="CLOSING_NAV">The closing NAV</option>
            <option value="COMMITTED_CAPITAL">Committed capital</option>
          </Select>
        </Field>
        <Field label="Rate" hint={`${(rate / 100).toFixed(2)}% a year`}>
          <Input inputMode="numeric" value={bps} onChange={(event) => setBps(event.target.value)} />
        </Field>
        <Field
          label="Day count"
          hint="A year's fee on ACT/360 is 1.4% more than on ACT/365, so this is agreed rather than assumed."
        >
          <Select value={convention} onChange={(event) => setConvention(event.target.value)}>
            <option value="ACT_365">Actual / 365</option>
            <option value="ACT_360">Actual / 360</option>
            <option value="D30_360">30 / 360</option>
            <option value="ACT_ACT">Actual / Actual</option>
          </Select>
        </Field>
        <Field label="In force from">
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </Field>
      </FormGrid>

      <Field label="Notes" hint="What was agreed, and with whom.">
        <Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>

      <FormError message={error} />
      <FormSuccess message={note} />

      <button
        type="button"
        className="btn-primary text-xs mt-2"
        disabled={
          pending || !(rate > 0) || (scope === "PORTFOLIO" && portfolioID === "")
        }
        onClick={() => {
          setError(null);
          setNote(null);
          setPending(true);
          void (async () => {
            try {
              await setFeeTerms({
                scope,
                portfolio_id: scope === "PORTFOLIO" ? portfolioID : undefined,
                fee_type: feeType,
                fee_base: feeBase,
                annual_rate_bps: rate,
                day_count_convention: convention,
                effective_from: effectiveFrom,
                notes: notes.trim() || undefined,
              });
              setNote(`In force from ${effectiveFrom}. The schedule it replaces was closed the day before.`);
              router.refresh();
            } catch (cause) {
              setError(cause instanceof ApiError ? cause.message : "Could not set the schedule");
            } finally {
              setPending(false);
            }
          })();
        }}
      >
        {pending ? "Setting…" : "Set the schedule"}
      </button>
    </Card>
  );
}

/* ---- Tables ------------------------------------------------------------ */

function firmRate(open: MandateFeeTerms[]): string {
  const firm = open.find(
    (row) => row.scope === "FIRM" && row.fee_type === "MANAGEMENT",
  );
  if (!firm || firm.annual_rate_bps == null) return "—";
  return `${firm.annual_rate_bps} bps`;
}

const termsColumns: Column<MandateFeeTerms>[] = [
  {
    header: "Applies to",
    cell: (row) =>
      row.scope === "FIRM" ? (
        <>
          Every mandate
          <span className="muted block">the firm&apos;s default</span>
        </>
      ) : (
        <>
          {row.scope === "PORTFOLIO" ? "One portfolio" : "One fund"}
          <span className="muted block">
            {(row.portfolio_id ?? row.fund_id ?? "").slice(0, 8)}
          </span>
        </>
      ),
  },
  { header: "Fee", cell: (row) => row.fee_type.toLowerCase() },
  {
    header: "Rate",
    align: "right",
    cell: (row) =>
      row.tiers && row.tiers.length > 0 ? (
        <>
          tiered
          <span className="muted block">{row.tiers.length} bands</span>
        </>
      ) : row.annual_rate_bps == null ? (
        <span className="muted">—</span>
      ) : (
        <>
          {row.annual_rate_bps} bps
          <span className="muted block">{(row.annual_rate_bps / 100).toFixed(2)}% a year</span>
        </>
      ),
  },
  {
    header: "Charged on",
    cell: (row) => (
      <>
        {row.fee_base.replace(/_/g, " ").toLowerCase()}
        <span className="muted block">{row.day_count_convention.replace("_", "/")}</span>
      </>
    ),
  },
  { header: "From", cell: (row) => formatPeriodDate(row.effective_from) },
  {
    header: "",
    cell: (row) =>
      row.effective_to ? (
        <Pill tone="grey">Closed {formatPeriodDate(row.effective_to)}</Pill>
      ) : (
        <Pill tone="green">In force</Pill>
      ),
  },
];

const accrualColumns: Column<FeeAccrualState>[] = [
  {
    header: "Period",
    cell: (row) => (
      <>
        {formatPeriodDate(row.period_start)} — {formatPeriodDate(row.period_end)}
        <span className="muted block">{row.fee_type.toLowerCase()}</span>
      </>
    ),
  },
  { header: "Portfolio", cell: (row) => row.portfolio_id.slice(0, 8) },
  { header: "Accrued to", cell: (row) => formatPeriodDate(row.accrued_to) },
  {
    header: "Terms",
    cell: (row) => (
      <>
        {row.annual_rate_bps} bps
        <span className="muted block">
          {row.convention.replace("_", "/")} on {row.fee_base.replace(/_/g, " ").toLowerCase()}
        </span>
      </>
    ),
  },
  {
    header: "On the payable",
    align: "right",
    cell: (row) => <strong>{formatNumber(Number(row.cumulative_posted))}</strong>,
  },
];

const resultColumns: Column<FeeAccrualResult>[] = [
  {
    header: "Portfolio",
    cell: (row) => row.portfolio_name || row.portfolio_id.slice(0, 8),
  },
  {
    header: "Days",
    align: "right",
    cell: (row) => (row.days > 0 ? row.days : <span className="muted">—</span>),
  },
  {
    header: "Last base",
    align: "right",
    cell: (row) =>
      row.last_base && Number(row.last_base) > 0 ? (
        formatNumber(Number(row.last_base))
      ) : (
        <span className="muted">nothing to charge on</span>
      ),
  },
  {
    header: "Period to date",
    align: "right",
    cell: (row) => (row.cumulative ? formatNumber(Number(row.cumulative)) : "—"),
  },
  {
    header: "This run posts",
    align: "right",
    cell: (row) => {
      if (row.problem) return <Pill tone="red">Skipped</Pill>;
      const delta = Number(row.delta ?? 0);
      if (delta === 0) return <span className="muted">nothing</span>;
      return <strong>{formatNumber(delta)}</strong>;
    },
  },
  {
    header: "",
    cell: (row) =>
      row.problem ? (
        <span className="muted">{row.problem}</span>
      ) : row.reference ? (
        <Pill tone="green">{row.reference}</Pill>
      ) : null,
  },
];
