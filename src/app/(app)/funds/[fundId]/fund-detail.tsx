"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import {
  admitClientToFund,
  deleteHolding,
  exitFundParticipation,
  finaliseValuation,
  fundHoldingsCSVURL,
  fundHoldingsExcelURL,
  importHoldings,
} from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { AddHoldingsButton } from "./add-holdings";
import { OpenValuationButton } from "./open-valuation";
import { HoldingDialog } from "./holding-dialog";
import type {
  AssetClass,
  ClientSummary,
  FundClassMixRow,
  FundClient,
  FundHoldingsReport,
  FundValuation,
  FundView,
} from "@/lib/types";

/**
 * One fund: its participants, the classes it may hold against what it holds,
 * its valuations, and the holdings report.
 *
 * A valuation is a draft until it is finalised, and a finalised one is never
 * edited — so the report for a past date always reads the same as it did on
 * the day it was signed off.
 */

export function FundDetail({
  fund,
  valuations,
  report,
  classes,
  clients,
}: {
  fund: FundView;
  valuations: FundValuation[];
  report: FundHoldingsReport | null;
  classes: AssetClass[];
  clients: ClientSummary[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [admitting, setAdmitting] = useState(false);
  const [adding, setAdding] = useState<FundValuation | null>(null);

  const canAssign = can(PERMISSIONS.fundsAssignClients);
  const canHoldings = can(PERMISSIONS.fundsHoldingsWrite);
  const draft = valuations.find((valuation) => valuation.status === "DRAFT") ?? null;
  const currency = fund.base_currency;
  // What a new draft would carry forward: the lines of the last finalised
  // valuation. Only read when no draft is open, which is the only time the
  // report on screen is the finalised one.
  const heldNow =
    report && report.status === "FINAL"
      ? report.regions.reduce(
          (total, region) =>
            total + region.classes.reduce((sum, block) => sum + block.holdings.length, 0),
          0,
        )
      : 0;

  function report_(text: string) {
    setMessage(text);
    setError(null);
    router.refresh();
  }

  function fail(cause: unknown, fallback: string) {
    setError(cause instanceof ApiError ? cause.message : fallback);
    setMessage(null);
  }

  const participantColumns: Column<FundClient>[] = [
    { header: "Client", cell: (row) => row.client_name || row.client_id },
    { header: "Units", align: "right", cell: (row) => formatNumber(row.units) },
    {
      header: "Share",
      align: "right",
      cell: (row) => `${row.participation_pct.toFixed(2)}%`,
    },
    { header: "Joined", cell: (row) => formatDate(row.joined_on) },
    {
      header: "Status",
      cell: (row) =>
        row.exited_on ? (
          <Pill tone="grey">{`Exited ${formatDate(row.exited_on)}`}</Pill>
        ) : (
          <Pill tone="green">Active</Pill>
        ),
    },
    {
      header: "",
      align: "right",
      cell: (row) =>
        canAssign && !row.exited_on ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              try {
                await exitFundParticipation(fund.id, row.id);
                report_(`${row.client_name || "The participant"} has exited the fund.`);
              } catch (cause) {
                fail(cause, "The participation could not be closed");
              }
            }}
          >
            Exit
          </button>
        ) : null,
    },
  ];

  const mixColumns: Column<FundClassMixRow>[] = [
    {
      header: "Asset class",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.asset_class_name}</span>
          <div className="muted">{row.asset_class_code}</div>
        </>
      ),
    },
    {
      header: "Held",
      align: "right",
      cell: (row) => formatMoney(row.market_value, currency),
    },
    { header: "Share", align: "right", cell: (row) => `${row.pct.toFixed(2)}%` },
    {
      header: "Band",
      cell: (row) =>
        `${row.min_allocation_pct}% – ${row.max_allocation_pct}% (target ${row.strategic_target_pct}%)`,
    },
    {
      header: "",
      cell: (row) => (
        <Pill tone={row.within_band ? "green" : "amber"}>
          {row.within_band ? "Within" : "Outside"}
        </Pill>
      ),
    },
  ];

  const valuationColumns: Column<FundValuation>[] = [
    { header: "As at", cell: (row) => formatDate(row.valuation_date) },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    {
      header: "Market value",
      align: "right",
      cell: (row) => formatMoney(row.total_market_value, currency),
    },
    {
      header: "Accrued profit",
      align: "right",
      cell: (row) => formatMoney(row.total_accrued_profit, currency),
    },
    {
      header: "Total assets",
      align: "right",
      cell: (row) => formatMoney(row.total_assets, currency),
    },
    {
      header: "Warnings",
      cell: (row) =>
        row.warnings ? (
          <span title={row.warnings}>
            <Pill tone="amber">{row.warnings.split("\n").length}</Pill>
          </span>
        ) : (
          <span className="muted">None</span>
        ),
    },
    {
      header: "",
      align: "right",
      cell: (row) =>
        canHoldings && row.status === "DRAFT" ? (
          <span className="flex gap-2 justify-end">
            <button type="button" className="btn-secondary" onClick={() => setAdding(row)}>
              Add a holding
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={async () => {
                try {
                  const finalised = await finaliseValuation(fund.id, row.id);
                  report_(
                    `Valuation as at ${formatDate(finalised.valuation_date)} finalised: total assets ${formatMoney(finalised.total_assets, currency)}.`,
                  );
                } catch (cause) {
                  fail(cause, "The valuation could not be finalised");
                }
              }}
            >
              Finalise
            </button>
          </span>
        ) : null,
    },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard
          label="AUM"
          value={formatMoney(fund.aum, currency)}
          hint={fund.last_valuation_on ? `As at ${formatDate(fund.last_valuation_on)}` : "Never valued"}
        />
        <KpiCard label="Participants" value={fund.participant_count} hint={fund.fund_type.toLowerCase()} />
        <KpiCard
          label="Status"
          value={<StatusPill status={fund.status} />}
          hint={fund.shariah_compliant ? "Shariah compliant" : "Not marked Shariah compliant"}
        />
        <KpiCard
          label="Classes outside their band"
          value={fund.class_mix.filter((row) => !row.within_band).length}
          tone={fund.class_mix.some((row) => !row.within_band) ? "negative" : "neutral"}
          hint={fund.benchmark ? `Benchmark: ${fund.benchmark}` : undefined}
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        title="Participating clients"
        action={
          canAssign ? (
            <button type="button" className="btn-secondary" onClick={() => setAdmitting(true)}>
              ＋ Admit a client
            </button>
          ) : null
        }
      >
        <DataTable
          columns={participantColumns}
          rows={fund.participants}
          rowKey={(row) => row.id}
          empty="No clients admitted yet."
        />
      </Card>

      <Card
        title="What the fund holds, against what it may hold"
        action={
          canHoldings ? (
            <AddHoldingsButton
              fund={fund}
              draft={draft}
              classes={classes}
              heldNow={heldNow}
              onDone={report_}
              onFailed={(cause) => fail(cause, "The holdings could not be recorded")}
            />
          ) : null
        }
      >
        <DataTable
          columns={mixColumns}
          rows={fund.class_mix}
          rowKey={(row) => row.asset_class_id}
          empty="Nothing held yet — add the statement’s holdings to record what the fund holds."
        />
      </Card>

      <Card
        title="Valuations"
        action={
          canHoldings && !draft ? (
            <OpenValuationButton
              fund={fund}
              heldNow={heldNow}
              onDone={report_}
              onFailed={(cause) => fail(cause, "The valuation could not be opened")}
            />
          ) : null
        }
      >
        <p className="muted mt-0 mb-3">
          A draft takes holdings; finalising fixes the figures, writes the AUM back onto the fund
          and feeds the concentration and liquidity limits in the risk appetite register.
        </p>
        <DataTable
          columns={valuationColumns}
          rows={valuations}
          rowKey={(row) => row.id}
          empty="No valuation recorded."
        />
        {draft && canHoldings ? (
          <ImportHoldings
            fundID={fund.id}
            valuationID={draft.id}
            onDone={report_}
            onFailed={(cause) => fail(cause, "The import failed")}
          />
        ) : null}
      </Card>

      {report ? (
        <HoldingsReport
          report={report}
          editable={canHoldings && report.status === "DRAFT"}
          onRemoved={report_}
          onFailed={(cause) => fail(cause, "The holding could not be removed")}
        />
      ) : null}

      {admitting ? (
        <AdmitDialog
          fundID={fund.id}
          clients={clients}
          onClose={() => setAdmitting(false)}
          onDone={(text) => {
            setAdmitting(false);
            report_(text);
          }}
          onFailed={(cause) => fail(cause, "The client could not be admitted")}
        />
      ) : null}

      {adding ? (
        <HoldingDialog
          fundID={fund.id}
          fundName={`${fund.code} — ${fund.name}`}
          valuation={adding}
          classes={classes}
          participants={fund.participants}
          currency={currency}
          onClose={() => setAdding(null)}
          onDone={(text) => {
            setAdding(null);
            report_(text);
          }}
        />
      ) : null}
    </>
  );
}

function ImportHoldings({
  fundID,
  valuationID,
  onDone,
  onFailed,
}: {
  fundID: string;
  valuationID: string;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [dryRun, setDryRun] = useState(true);
  const [busy, setBusy] = useState(false);

  return (
    <div className="mt-4">
      <h4 className="font-semibold mb-1">Import a custodian extract</h4>
      <p className="muted mt-0 mb-2">
        The report&apos;s own column headings are accepted as they are. A dry run validates every
        row and writes nothing.
      </p>
      <FormGrid>
        <Field label="Mode">
          <Select
            value={dryRun ? "dry" : "write"}
            onChange={(event) => setDryRun(event.target.value === "dry")}
          >
            <option value="dry">Dry run — validate only</option>
            <option value="write">Import the rows</option>
          </Select>
        </Field>
        <Field label="CSV file">
          <input
            type="file"
            accept=".csv"
            className="input"
            disabled={busy}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setBusy(true);
              try {
                const summary = await importHoldings(fundID, valuationID, file, dryRun);
                onDone(
                  summary.dry_run
                    ? `Dry run: ${summary.created} row${summary.created === 1 ? "" : "s"} would be created, ${summary.errors} rejected.`
                    : `Imported ${summary.created} holding${summary.created === 1 ? "" : "s"}, ${summary.errors} rejected.`,
                );
              } catch (cause) {
                onFailed(cause);
              } finally {
                setBusy(false);
              }
            }}
          />
        </Field>
      </FormGrid>
    </div>
  );
}

function AdmitDialog({
  fundID,
  clients,
  onClose,
  onDone,
  onFailed,
}: {
  fundID: string;
  clients: ClientSummary[];
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [clientID, setClientID] = useState(clients[0]?.client_id ?? "");
  const [units, setUnits] = useState("");
  const [joinedOn, setJoinedOn] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const participation = await admitClientToFund(fundID, {
        client_id: clientID,
        units: Number(units) || undefined,
        joined_on: joinedOn || undefined,
      });
      onDone(
        `Admitted with ${participation.participation_pct.toFixed(2)}% of the fund.`,
      );
    } catch (cause) {
      onFailed(cause);
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Admit a client"
      description="Joining a fund is placing money, so the eligibility gate applies exactly as it does to a portfolio. A historical client is outside the gate and is admitted with the shortfalls noted."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Admitting…" : "Admit"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Client" full>
          <Select value={clientID} onChange={(event) => setClientID(event.target.value)}>
            {clients.map((client) => (
              <option key={client.client_id} value={client.client_id}>
                {client.client_name} ({client.client_type})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Units" hint="Shares of the fund; participation is worked out from the total.">
          <Input inputMode="decimal" value={units} onChange={(event) => setUnits(event.target.value)} />
        </Field>
        <Field label="Joined on">
          <Input type="date" value={joinedOn} onChange={(event) => setJoinedOn(event.target.value)} />
        </Field>
      </FormGrid>
    </Modal>
  );
}

/**
 * The holdings report, laid out the way the custodian extract prints it.
 *
 * A draft is shown here as it is built, so the securities being added can be
 * seen and a line put in by mistake taken out again before it is finalised.
 */
function HoldingsReport({
  report,
  editable,
  onRemoved,
  onFailed,
}: {
  report: FundHoldingsReport;
  editable: boolean;
  onRemoved: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const money = (value: number) => formatMoney(value, report.currency);
  const columns = editable ? 11 : 10;

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {`Holdings as at ${formatDate(report.valuation_date)}`}
          {report.status === "DRAFT" ? (
            <Pill tone="blue">Draft — not yet in the fund&apos;s AUM</Pill>
          ) : null}
        </span>
      }
      action={
        <span className="flex gap-2">
          <Link
            href={fundHoldingsExcelURL(report.fund_id, report.valuation_date)}
            className="btn-primary no-underline"
          >
            Export to Excel
          </Link>
          <Link
            href={fundHoldingsCSVURL(report.fund_id, report.valuation_date)}
            className="btn-secondary no-underline"
          >
            Download CSV
          </Link>
        </span>
      }
    >
      {report.warnings.length ? (
        <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
          {report.warnings.join(" · ")}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Security</th>
              <th>Type</th>
              <th>Maturity</th>
              <th className="text-right">Profit rate</th>
              <th className="text-right">Holding</th>
              <th className="text-right">Market value</th>
              <th className="text-right">Book value</th>
              <th className="text-right">Accrued profit</th>
              <th className="text-right">% by class</th>
              <th className="text-right">% mkt val</th>
              {editable ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {report.regions.map((region) => (
              <Fragment key={region.region}>
                {region.classes.map((assetClass) => (
                  <Fragment key={assetClass.asset_class_code}>
                    <tr>
                      <td colSpan={columns} className="font-semibold">
                        {region.region === "DOMESTIC" ? "Domestic" : "Global"} ·{" "}
                        {assetClass.asset_class_name}
                      </td>
                    </tr>
                    {assetClass.holdings.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <span className="font-semibold">{row.security_code}</span>
                          <div className="muted">{row.security_name}</div>
                        </td>
                        <td>{row.instrument_type}</td>
                        <td>{row.maturity_date ? formatDate(row.maturity_date) : "—"}</td>
                        <td className="text-right">
                          {row.profit_rate_pct ? `${row.profit_rate_pct.toFixed(2)}%` : "—"}
                        </td>
                        <td className="text-right">{formatNumber(row.holding)}</td>
                        <td className="text-right">{money(row.market_value_base)}</td>
                        <td className="text-right">{money(row.book_value * row.exchange_rate)}</td>
                        <td className="text-right">
                          {row.accrued_profit ? money(row.accrued_profit * row.exchange_rate) : "—"}
                        </td>
                        <td className="text-right">{row.pct_by_class.toFixed(2)}%</td>
                        <td className="text-right">{row.pct_of_market_value.toFixed(2)}%</td>
                        {editable ? (
                          <td className="text-right">
                            <RemoveHolding
                              fundID={report.fund_id}
                              valuationID={report.valuation_id}
                              holdingID={row.id}
                              security={row.security_code}
                              onRemoved={onRemoved}
                              onFailed={onFailed}
                            />
                          </td>
                        ) : null}
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={5} className="font-semibold">
                        Total for {assetClass.asset_class_name}
                      </td>
                      <td className="text-right font-semibold">{money(assetClass.market_value)}</td>
                      <td className="text-right">{money(assetClass.book_value)}</td>
                      <td className="text-right">{money(assetClass.accrued_profit)}</td>
                      <td />
                      <td className="text-right">{assetClass.pct_of_total.toFixed(2)}%</td>
                      {editable ? <td /> : null}
                    </tr>
                  </Fragment>
                ))}
                <tr>
                  <td colSpan={5} className="font-semibold">
                    Total for {region.region === "DOMESTIC" ? "Domestic" : "Global"}
                  </td>
                  <td className="text-right font-semibold">{money(region.market_value)}</td>
                  <td className="text-right">{money(region.book_value)}</td>
                  <td className="text-right">{money(region.accrued_profit)}</td>
                  <td />
                  <td className="text-right">{region.pct_of_total.toFixed(2)}%</td>
                  {editable ? <td /> : null}
                </tr>
              </Fragment>
            ))}
            <tr>
              <td colSpan={5} className="font-semibold">
                Total market value
              </td>
              <td className="text-right font-semibold">{money(report.total_market_value)}</td>
              <td className="text-right">{money(report.total_book_value)}</td>
              <td className="text-right">{money(report.total_accrued_profit)}</td>
              <td colSpan={columns - 8} />
            </tr>
            <tr>
              <td colSpan={5} className="font-semibold">
                Unsettled creations and liquidations
              </td>
              <td className="text-right">{money(report.unsettled_creations_liquidations)}</td>
              <td colSpan={columns - 6} />
            </tr>
            <tr>
              <td colSpan={5} className="font-semibold">
                Total assets
              </td>
              <td className="text-right font-semibold">{money(report.total_assets)}</td>
              <td colSpan={columns - 6} />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted mt-3 mb-0">Generated {report.generated_at}.</p>
    </Card>
  );
}

/** Takes one line back out of a draft, for a security added in error. */
function RemoveHolding({
  fundID,
  valuationID,
  holdingID,
  security,
  onRemoved,
  onFailed,
}: {
  fundID: string;
  valuationID: string;
  holdingID: string;
  security: string;
  onRemoved: (message: string) => void;
  onFailed: (cause: unknown) => void;
}) {
  const [removing, setRemoving] = useState(false);

  return (
    <button
      type="button"
      className="btn-secondary !py-1 !px-2"
      disabled={removing}
      title={`Take ${security} back out of this draft`}
      onClick={async () => {
        setRemoving(true);
        try {
          await deleteHolding(fundID, valuationID, holdingID);
          onRemoved(`${security} removed from the draft.`);
        } catch (cause) {
          onFailed(cause);
          setRemoving(false);
        }
      }}
    >
      {removing ? "Removing…" : "Remove"}
    </button>
  );
}
