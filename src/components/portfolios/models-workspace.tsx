"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { FormError, FormSuccess } from "@/components/ui/form";
import { Select } from "@/components/ui/form";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import {
  approveModelPortfolio,
  fetchDrift,
  fetchRebalanceProposal,
  retireModelPortfolio,
} from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-context";
import { formatMoney, formatNumber } from "@/lib/format";
import type {
  DriftLine,
  ModelPortfolio,
  PortfolioDrift,
  RebalanceLine,
  RebalanceProposal,
} from "@/lib/types";

/**
 * Models, drift and rebalancing — the three the guide asks for on one
 * screen, because they are one chain: a model states the split, drift
 * measures how far each mandate has moved from it, and a proposal says what
 * it would take to close the gap.
 *
 * The proposal is arithmetic, not an instruction. A model is stated at
 * asset-class level, so "buy 1.3m of fixed deposit" still leaves which
 * bank, which term and which rate to a dealer — on the orders screen, under
 * the approval every other order gets. Nothing here raises an order.
 */
export function ModelsWorkspace({
  models,
  initialDrift,
}: {
  models: ModelPortfolio[];
  initialDrift: PortfolioDrift[];
}) {
  const { can } = useAuth();
  const router = useRouter();

  const [modelID, setModelID] = useState("");
  const [drift, setDrift] = useState<PortfolioDrift[]>(initialDrift);
  const [proposal, setProposal] = useState<RebalanceProposal | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canApprove = can(PERMISSIONS.portfoliosPartialApprove);

  async function reload(nextModelID: string) {
    setModelID(nextModelID);
    setBusy("drift");
    setError(null);
    setProposal(null);
    try {
      setDrift(await fetchDrift(nextModelID || undefined));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Drift could not be measured");
    } finally {
      setBusy(null);
    }
  }

  async function propose() {
    setBusy("propose");
    setError(null);
    setMessage(null);
    try {
      setProposal(await fetchRebalanceProposal(modelID || undefined));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The proposal could not be built");
    } finally {
      setBusy(null);
    }
  }

  async function act(id: string, action: () => Promise<unknown>, note: string) {
    setBusy(id);
    setError(null);
    try {
      await action();
      setMessage(note);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The model could not be updated");
    } finally {
      setBusy(null);
    }
  }

  const needing = drift.filter((row) => row.needs_rebalancing);
  const unmeasured = drift.filter((row) => row.target_source === "NONE");

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Models" value={formatNumber(models.length)} hint={`${formatNumber(models.filter((m) => m.status === "ACTIVE").length)} approved`} />
        <KpiCard label="Mandates measured" value={formatNumber(drift.length - unmeasured.length)} hint={`of ${formatNumber(drift.length)}`} />
        <KpiCard
          label="Need rebalancing"
          value={formatNumber(needing.length)}
          tone={needing.length > 0 ? "negative" : "positive"}
          hint="Something sits outside its band"
        />
        <KpiCard
          label="No target at all"
          value={formatNumber(unmeasured.length)}
          tone={unmeasured.length > 0 ? "negative" : "positive"}
          hint="No model and no approved allocation"
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card className="mt-3.5" title="Models" action={<span className="muted">A target many mandates follow</span>}>
        <p className="muted mt-0">
          A model drives what many clients&rsquo; money is traded towards, so it is approved by
          someone other than whoever wrote it, and an approved model is retired and replaced rather
          than edited — the mandates following it are already being traded against it.
        </p>
        <DataTable
          columns={modelColumns(canApprove, busy, act)}
          rows={models}
          rowKey={(row) => row.id}
          empty="No model yet."
        />
      </Card>

      <Card
        className="mt-3.5"
        title="Drift"
        action={
          <div className="flex items-center gap-2">
            <Select value={modelID} onChange={(event) => reload(event.target.value)} className="!w-auto">
              <option value="">All mandates</option>
              {models
                .filter((model) => model.status === "ACTIVE")
                .map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.code}
                  </option>
                ))}
            </Select>
            <button type="button" className="btn-secondary !py-1 !px-2" disabled={busy === "propose"} onClick={propose}>
              {busy === "propose" ? "Working…" : "Propose rebalance"}
            </button>
          </div>
        }
      >
        <p className="muted mt-0">
          How far each mandate has moved from the target that governs it — its model, or its own
          approved allocation where it follows none. A mandate can sit well inside its band and
          still be off target, so both are shown. {busy === "drift" ? "Measuring…" : null}
        </p>
        {drift.length === 0 ? (
          <p className="muted">No mandate to measure.</p>
        ) : (
          drift.map((row) => <DriftCard key={row.portfolio_id} drift={row} />)
        )}
      </Card>

      {proposal ? <ProposalCard proposal={proposal} /> : null}
    </>
  );
}

const modelColumns = (
  canApprove: boolean,
  busy: string | null,
  act: (id: string, action: () => Promise<unknown>, note: string) => void,
): Column<ModelPortfolio>[] => [
  { header: "Code", cell: (row) => row.code },
  { header: "Name", cell: (row) => row.name },
  {
    header: "For",
    cell: (row) => row.risk_tolerance || <span className="muted">Any tolerance</span>,
  },
  {
    header: "Allocation",
    cell: (row) =>
      row.lines && row.lines.length > 0 ? (
        <span className="muted text-[11px]">
          {row.lines
            .map((line) => `${line.asset_class?.name ?? "?"} ${line.target_pct}%`)
            .join(" · ")}
        </span>
      ) : (
        <span className="muted">No lines</span>
      ),
  },
  {
    header: "Drift tolerance",
    cell: (row) => `±${row.drift_tolerance_pct}%`,
    align: "right",
  },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  {
    header: "",
    align: "right",
    cell: (row) => {
      if (!canApprove) return null;
      if (row.status === "DRAFT") {
        return (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={busy === row.id}
            onClick={() =>
              act(row.id, () => approveModelPortfolio(row.id), `${row.code} approved and in use.`)
            }
          >
            Approve
          </button>
        );
      }
      if (row.status === "ACTIVE") {
        return (
          <button
            type="button"
            className="btn-secondary !py-1 !px-2"
            disabled={busy === row.id}
            onClick={() =>
              act(
                row.id,
                () => retireModelPortfolio(row.id),
                `${row.code} retired — mandates following it fall back to their own allocation.`,
              )
            }
          >
            Retire
          </button>
        );
      }
      return null;
    },
  },
];

function DriftCard({ drift }: { drift: PortfolioDrift }) {
  return (
    <div className="border border-line rounded-lg p-3 mb-2">
      <div className="flex flex-wrap items-center gap-2">
        <b>{drift.portfolio_name}</b>
        {drift.client_name ? <span className="muted">{drift.client_name}</span> : null}
        {drift.target_source === "MODEL" ? (
          <Pill tone="blue">{drift.model_code}</Pill>
        ) : drift.target_source === "ALLOCATION" ? (
          <Pill tone="grey">Own allocation</Pill>
        ) : (
          <Pill tone="amber">No target</Pill>
        )}
        {drift.needs_rebalancing ? <Pill tone="red">Needs rebalancing</Pill> : null}
        <span className="muted ml-auto">
          {formatMoney(drift.total_value, drift.currency)} · worst drift{" "}
          {drift.max_drift_pct.toFixed(2)}%
        </span>
      </div>

      {drift.note ? (
        <p className="muted mt-2 mb-0">{drift.note}</p>
      ) : (
        <div className="mt-2">
          <DataTable
            columns={driftColumns(drift.currency)}
            rows={drift.lines}
            rowKey={(row) => row.asset_class_name}
            empty="Nothing held and nothing targeted."
          />
        </div>
      )}
    </div>
  );
}

const driftColumns = (currency: string): Column<DriftLine>[] => [
  {
    header: "Asset class",
    cell: (row) => (
      <span>
        {row.asset_class_name}
        {row.off_model ? (
          <span className="block">
            <Pill tone="red">Not in the model</Pill>
          </span>
        ) : null}
      </span>
    ),
  },
  { header: "Target", cell: (row) => `${row.target_pct.toFixed(2)}%`, align: "right" },
  { header: "Actual", cell: (row) => `${row.actual_pct.toFixed(2)}%`, align: "right" },
  {
    header: "Drift",
    cell: (row) => (
      <span className={row.outside_band ? "text-negative" : ""}>
        {row.drift_pct > 0 ? "+" : ""}
        {row.drift_pct.toFixed(2)}%
      </span>
    ),
    align: "right",
  },
  {
    header: "Band",
    cell: (row) =>
      row.off_model ? (
        <span className="muted">none permitted</span>
      ) : (
        <span className="muted">
          {row.min_pct.toFixed(0)}–{row.max_pct.toFixed(0)}%
        </span>
      ),
    align: "right",
  },
  {
    header: `Held (${currency})`,
    cell: (row) => formatMoney(row.actual_value, currency),
    align: "right",
  },
  {
    header: "To trade",
    cell: (row) =>
      row.trade_value === 0 ? (
        <span className="muted">—</span>
      ) : (
        <span>
          {row.trade_value > 0 ? "Buy " : "Sell "}
          {formatMoney(Math.abs(row.trade_value), currency)}
        </span>
      ),
    align: "right",
  },
];

function ProposalCard({ proposal }: { proposal: RebalanceProposal }) {
  // Buys and sells net to nothing when every line is included: rebalancing
  // reallocates a fixed pot rather than adding to it. Shown because a
  // proposal that does not balance has dropped a line.
  const imbalance = Math.abs(proposal.total_buy - proposal.total_sell);
  const balanced = imbalance < 1;

  return (
    <Card
      className="mt-3.5"
      title="Rebalance proposal"
      action={
        <span className="muted">
          {proposal.model_code ? `${proposal.model_code} · ` : ""}
          {formatNumber(proposal.portfolios_proposed)} of{" "}
          {formatNumber(proposal.portfolios_considered)} mandates
        </span>
      }
    >
      <p className="muted mt-0">
        What it would take to bring each mandate back to its target. This is the arithmetic, not an
        instruction — a model is stated at asset-class level, so which deposit, which sukuk and
        which counterparty is still a dealer&rsquo;s decision, taken on the orders screen under the
        usual approval. Nothing here raises an order.
      </p>

      <Grid cols={3}>
        <KpiCard label={`To buy (${proposal.currency})`} value={formatMoney(proposal.total_buy, proposal.currency)} />
        <KpiCard label={`To sell (${proposal.currency})`} value={formatMoney(proposal.total_sell, proposal.currency)} />
        <KpiCard
          label="Balances"
          value={balanced ? "Yes" : "No"}
          tone={balanced ? "positive" : "negative"}
          hint={
            balanced
              ? "Buys and sells net to nothing, as they must"
              : `Out by ${formatMoney(imbalance, proposal.currency)} — a line has been dropped`
          }
        />
      </Grid>

      <div className="mt-3">
        <DataTable
          columns={proposalColumns(proposal.currency)}
          rows={proposal.lines}
          rowKey={(row) => `${row.portfolio_id}-${row.asset_class_name}`}
          empty="Nothing is far enough off target to be worth a trade."
        />
      </div>

      {proposal.skipped && proposal.skipped.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer muted text-[11px]">
            {proposal.skipped.length} mandate(s) left out
          </summary>
          <ul className="m-0 pl-5 mt-2">
            {proposal.skipped.map((skip) => (
              <li key={skip.portfolio_id}>
                <b>{skip.portfolio_name}</b> <span className="muted">— {skip.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Card>
  );
}

const proposalColumns = (currency: string): Column<RebalanceLine>[] => [
  { header: "Portfolio", cell: (row) => row.portfolio_name },
  { header: "Client", cell: (row) => row.client_name || <span className="muted">—</span> },
  { header: "Asset class", cell: (row) => row.asset_class_name },
  {
    header: "Side",
    cell: (row) => <Pill tone={row.side === "BUY" ? "green" : "amber"}>{row.side}</Pill>,
  },
  {
    header: `Amount (${currency})`,
    cell: (row) => formatMoney(row.amount, currency),
    align: "right",
  },
  {
    header: "Moves",
    cell: (row) => (
      <span className="muted whitespace-nowrap">
        {row.actual_pct.toFixed(2)}% → {row.target_pct.toFixed(2)}%
      </span>
    ),
    align: "right",
  },
];
