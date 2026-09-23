"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, type PillTone } from "@/components/ui/pill";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { createPortfolio, listAssetClasses, listFunds, listIPS } from "@/lib/api/funds";
import { listCustodians } from "@/lib/api/operations";
import { getEligibility } from "@/lib/api/risk";
import { useAuth } from "@/lib/auth/auth-context";
import { formatKsh } from "@/lib/format";
import type {
  AllocationLineInput,
  AssetClass,
  ClientSummary,
  Custodian,
  Eligibility,
  FundView,
  IPSDocument,
} from "@/lib/types";

/**
 * Opening a portfolio: the client, what is being placed, and how it is to be
 * spread.
 *
 * The eligibility gate is shown live as the client and the amount are chosen,
 * so whoever is opening the portfolio sees what is outstanding before they
 * commit rather than after a refusal. A historical client is outside the gate
 * — KYC was never a requirement for them — and the same rows are shown for
 * information with nothing enforced.
 */

const MANDATES = ["Balanced Shariah", "Income", "Real Estate", "Growth", "Capital Preservation"];

export function NewPortfolioWizard() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosWrite);
  const canActivate = can(PERMISSIONS.portfoliosActivate);

  const [open, setOpen] = useState(false);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [classes, setClasses] = useState<AssetClass[]>([]);
  const [policies, setPolicies] = useState<IPSDocument[]>([]);
  const [funds, setFunds] = useState<FundView[]>([]);

  const [clientID, setClientID] = useState("");
  const [name, setName] = useState("");
  const [mandate, setMandate] = useState(MANDATES[0]);
  const [placement, setPlacement] = useState("");
  const [currency, setCurrency] = useState("KES");
  const [custodianID, setCustodianID] = useState("");
  const [ipsID, setIpsID] = useState("");
  const [fundID, setFundID] = useState("");
  const [inceptionDate, setInceptionDate] = useState("");
  const [legacyReference, setLegacyReference] = useState("");
  const [lines, setLines] = useState<AllocationLineInput[]>([]);
  const [isPartial, setIsPartial] = useState(false);
  const [justification, setJustification] = useState("");
  const [activate, setActivate] = useState(true);

  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function refreshGate(client: string, amount: string) {
    if (!client) return;
    try {
      setEligibility(await getEligibility(client, Number(amount) || undefined));
    } catch {
      setEligibility(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => {
        const list = rows ?? [];
        setClients(list);
        if (!list.length) return;
        setClientID((current) => current || list[0].client_id);
        void refreshGate(clientID || list[0].client_id, placement);
      })
      .catch(() => setError("Could not load clients"));
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((custodian) => custodian.active)))
      .catch(() => setError("Could not load the custodian register"));
    listAssetClasses()
      .then((register) => {
        const rows = register?.asset_classes ?? [];
        setClasses(rows);
        setLines(
          rows.map((row) => ({
            asset_class_code: row.code,
            pct: row.strategic_target_pct,
          })),
        );
      })
      .catch(() => setError("Could not load the investment universe"));
    listIPS({ scope: "FIRM" })
      .then((rows) => setPolicies((rows ?? []).filter((row) => row.status === "PUBLISHED")))
      .catch(() => undefined);
    listFunds({ status: "ACTIVE" })
      .then((rows) => setFunds(rows ?? []))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const total =
    Math.round(lines.reduce((sum, line) => sum + (Number(line.pct) || 0), 0) * 100) / 100;

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.portfoliosWrite} permission`}
      >
        ＋ New portfolio
      </button>
    );
  }

  function setLine(code: string, pct: string) {
    setLines((rows) =>
      rows.map((row) => (row.asset_class_code === code ? { ...row, pct: Number(pct) || 0 } : row)),
    );
  }

  async function submit() {
    setError(null);
    setOutcome(null);
    if (!clientID) return setError("Select the owning client");
    if (!name.trim()) return setError("Enter a portfolio name");
    if (!placement || Number(placement) <= 0) return setError("Enter what is being placed");

    setPending(true);
    try {
      const result = await createPortfolio({
        client_id: clientID,
        name: name.trim(),
        mandate_type: mandate,
        placement_amount: Number(placement),
        currency,
        custodian_id: custodianID || undefined,
        ips_document_id: ipsID || undefined,
        fund_id: fundID || undefined,
        inception_date: inceptionDate || undefined,
        legacy_reference: legacyReference.trim() || undefined,
        allocation: lines.some((line) => line.pct > 0)
          ? {
              lines: lines.filter((line) => line.pct > 0),
              is_partial: isPartial,
              justification: justification.trim() || undefined,
            }
          : undefined,
        activate,
      });
      const warnings = result.warnings?.length ? ` ${result.warnings.join(" ")}` : "";
      setOutcome(
        result.status === "ACTIVE"
          ? `${result.name} is active.${warnings}`
          : `${result.name} was created as ${result.status?.replace(/_/g, " ").toLowerCase()}. ${
              result.eligibility?.reason ?? ""
            }${warnings}`,
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The portfolio could not be created");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ New portfolio
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New portfolio"
        description="A portfolio records what a client has placed and how it is spread. The eligibility gate is re-checked when it is saved, so what is shown here is what will be applied."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Close
            </button>
            <button type="button" className="btn-primary" onClick={submit} disabled={pending}>
              {pending ? "Saving…" : activate ? "Create and activate" : "Create"}
            </button>
          </>
        }
      >
        <FormError message={error} />
        <FormSuccess message={outcome} />

        <FormGrid>
          <Field label="Client" full>
            <Select
              value={clientID}
              onChange={(event) => {
                setClientID(event.target.value);
                setEligibility(null);
                void refreshGate(event.target.value, placement);
              }}
            >
              {clients.length === 0 ? <option value="">No clients available</option> : null}
              {clients.map((client) => (
                <option key={client.client_id} value={client.client_id}>
                  {client.client_name} ({client.client_type})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Portfolio name" full>
            <Input
              placeholder="e.g. ABC Shariah Pension"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <Field label="Mandate type">
            <Select value={mandate} onChange={(event) => setMandate(event.target.value)}>
              {MANDATES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field
            label="Placement amount"
            hint="The gate is re-checked against this amount when you leave the field."
          >
            <Input
              inputMode="decimal"
              placeholder="20000000"
              value={placement}
              onChange={(event) => setPlacement(event.target.value)}
              onBlur={(event) => void refreshGate(clientID, event.target.value)}
            />
          </Field>

          <Field label="Currency">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
              <option>KES</option>
              <option>USD</option>
              <option>GBP</option>
              <option>EUR</option>
            </Select>
          </Field>

          <Field label="Custodian">
            <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
              <option value="">No custodian</option>
              {custodians.map((custodian) => (
                <option key={custodian.id} value={custodian.id}>
                  {custodian.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Policy in force" hint="Its bands replace the firm universe for this portfolio.">
            <Select value={ipsID} onChange={(event) => setIpsID(event.target.value)}>
              <option value="">Firm investment universe</option>
              {policies.map((policy) => (
                <option key={policy.id} value={policy.id}>
                  {policy.title} (v{policy.version})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Fund" hint="Where the portfolio participates in a pooled fund.">
            <Select value={fundID} onChange={(event) => setFundID(event.target.value)}>
              <option value="">Not in a fund</option>
              {funds.map((fund) => (
                <option key={fund.id} value={fund.id}>
                  {fund.code} — {fund.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Inception date"
            hint="For a historical portfolio, when it actually started."
          >
            <Input
              type="date"
              value={inceptionDate}
              onChange={(event) => setInceptionDate(event.target.value)}
            />
          </Field>

          <Field label="Legacy reference" hint="The hard-copy file this was captured from.">
            <Input
              value={legacyReference}
              onChange={(event) => setLegacyReference(event.target.value)}
              placeholder="e.g. FILE/2019/034"
            />
          </Field>
        </FormGrid>

        <GatePanel eligibility={eligibility} />

        <h4 className="font-semibold mt-4 mb-2">Allocation</h4>
        <p className="muted mt-0 mb-2">
          Starts from each class&apos;s strategic target. The lines must add up to 100% unless this
          is a partial allocation, which leaves the remainder in cash and needs a second person to
          sign it off.
        </p>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Asset class</th>
                <th>Band</th>
                <th className="text-right">Share</th>
                <th className="text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {classes.map((assetClass) => {
                const line = lines.find((row) => row.asset_class_code === assetClass.code);
                const pct = line?.pct ?? 0;
                return (
                  <tr key={assetClass.id}>
                    <td>
                      <span className="font-semibold">{assetClass.name}</span>
                      <div className="muted">{assetClass.code}</div>
                    </td>
                    <td className="muted">
                      {assetClass.min_allocation_pct}% – {assetClass.max_allocation_pct}% (target{" "}
                      {assetClass.strategic_target_pct}%)
                    </td>
                    <td className="text-right">
                      <Input
                        inputMode="decimal"
                        aria-label={`${assetClass.name} share`}
                        value={String(pct)}
                        onChange={(event) => setLine(assetClass.code, event.target.value)}
                      />
                    </td>
                    <td className="text-right">
                      {formatKsh(((Number(placement) || 0) * pct) / 100)}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td colSpan={2} className="font-semibold">
                  Total
                </td>
                <td className="text-right">
                  <Pill tone={Math.abs(total - 100) < 0.01 ? "green" : "amber"}>{total}%</Pill>
                </td>
                <td className="text-right">{formatKsh((Number(placement) || 0) * (total / 100))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <FormGrid>
          <Field label="Partial allocation">
            <Select
              value={isPartial ? "yes" : "no"}
              onChange={(event) => setIsPartial(event.target.value === "yes")}
            >
              <option value="no">No — allocate the whole placement</option>
              <option value="yes">Yes — leave the remainder in cash</option>
            </Select>
          </Field>
          <Field label="Activate now">
            <Select
              value={activate ? "yes" : "no"}
              onChange={(event) => setActivate(event.target.value === "yes")}
              disabled={!canActivate}
            >
              <option value="yes">Yes, if the gate allows</option>
              <option value="no">No, leave it pending</option>
            </Select>
          </Field>
          {isPartial ? (
            <Field label="Why only part is being allocated" full>
              <Textarea
                rows={2}
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
                placeholder="Awaiting the sukuk auction on 30 September before the balance is placed."
              />
            </Field>
          ) : null}
        </FormGrid>
      </Modal>
    </>
  );
}

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

function GatePanel({ eligibility }: { eligibility: Eligibility | null }) {
  if (!eligibility) return null;

  const rows: Array<{ label: string; met: boolean; detail: string }> = [
    {
      label: `KYC ${eligibility.kyc.score.toFixed(1)}% of ${eligibility.kyc.threshold}%`,
      met: eligibility.kyc.met,
      detail: eligibility.kyc.outstanding.length
        ? eligibility.kyc.outstanding.slice(0, 4).join(", ")
        : "Nothing outstanding",
    },
    {
      label: `Compliance screening — ${eligibility.compliance.state.replace(/_/g, " ").toLowerCase()}`,
      met: eligibility.compliance.met,
      detail: `Rating ${eligibility.compliance.rating}${
        eligibility.compliance.valid_until ? `, valid to ${eligibility.compliance.valid_until}` : ""
      }`,
    },
    {
      label: `Financial assessment — ${eligibility.financial.state.replace(/_/g, " ").toLowerCase()}`,
      met: eligibility.financial.met,
      detail: eligibility.financial.required
        ? `Capacity ${formatKsh(eligibility.financial.assessed_capacity)}`
        : "Not required at this placement",
    },
  ];

  return (
    <div className="mt-4">
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <h4 className="font-semibold m-0">Eligibility</h4>
        <Pill tone={eligibility.eligible ? "green" : eligibility.advisory ? "blue" : "red"}>
          {eligibility.state.replace(/_/g, " ")}
        </Pill>
        <Pill tone={RATING_TONES[eligibility.overall_risk_rating] ?? "grey"}>
          Overall {eligibility.overall_risk_rating}
        </Pill>
      </div>
      {eligibility.advisory ? (
        <p className="muted mt-0 mb-2">
          A historical client: KYC was never a requirement for them, so these rows are shown for
          information and nothing here is enforced.
        </p>
      ) : null}
      {eligibility.reason ? <p className="muted mt-0 mb-2">{eligibility.reason}</p> : null}
      <ul className="list-none p-0 m-0">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2 py-1">
            <Pill tone={row.met ? "green" : eligibility.advisory ? "grey" : "red"}>
              {row.met ? "Met" : "Outstanding"}
            </Pill>
            <span>{row.label}</span>
            <span className="muted">{row.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
