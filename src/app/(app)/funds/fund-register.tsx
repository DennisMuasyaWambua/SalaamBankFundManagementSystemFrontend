"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { createFund } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatKsh, formatMoney } from "@/lib/format";
import type { Custodian, FundView, IPSDocument } from "@/lib/types";

const FUND_TYPES = ["UMBRELLA", "SEGREGATED", "POOLED"];

export function FundRegister({
  funds,
  custodians,
  policies,
}: {
  funds: FundView[];
  custodians: Custodian[];
  policies: IPSDocument[];
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.fundsWrite);

  const totals = useMemo(
    () => ({
      aum: funds.reduce((sum, fund) => sum + fund.aum, 0),
      active: funds.filter((fund) => fund.status === "ACTIVE").length,
      participants: funds.reduce((sum, fund) => sum + fund.participant_count, 0),
      breaches: funds.reduce(
        (sum, fund) => sum + fund.class_mix.filter((row) => !row.within_band).length,
        0,
      ),
    }),
    [funds],
  );

  const columns: Column<FundView>[] = [
    {
      header: "Fund",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.code}</span>
          <div className="muted">{row.name}</div>
        </>
      ),
    },
    { header: "Type", cell: (row) => row.fund_type.toLowerCase() },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
    { header: "Participants", align: "right", cell: (row) => row.participant_count },
    { header: "AUM", align: "right", cell: (row) => formatMoney(row.aum, row.base_currency) },
    {
      header: "Last valued",
      cell: (row) => (row.last_valuation_on ? formatDate(row.last_valuation_on) : "Never"),
    },
    {
      header: "Within bands",
      cell: (row) => {
        const outside = row.class_mix.filter((mix) => !mix.within_band).length;
        if (!row.class_mix.length) return <span className="muted">Nothing held</span>;
        return outside ? (
          <Pill tone="amber">{`${outside} class${outside === 1 ? "" : "es"} outside`}</Pill>
        ) : (
          <Pill tone="green">All</Pill>
        );
      },
    },
    { header: "Custodian", cell: (row) => row.custodian || "—" },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Funds" value={funds.length} hint={`${totals.active} active`} />
        <KpiCard label="Total AUM" value={formatKsh(totals.aum)} hint="From the last final valuation of each" />
        <KpiCard label="Participating clients" value={totals.participants} />
        <KpiCard
          label="Classes outside their band"
          value={totals.breaches}
          tone={totals.breaches ? "negative" : "neutral"}
          hint="Flagged at valuation, never blocked"
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        title="Funds"
        action={
          canWrite ? (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              ＋ New fund
            </button>
          ) : null
        }
      >
        <DataTable
          columns={columns}
          rows={funds}
          rowKey={(row) => row.id}
          empty="No funds yet. Create one to start admitting clients and recording holdings."
          onRowClick={(row) => router.push(`/funds/${row.id}`)}
        />
      </Card>

      {creating ? (
        <CreateFundDialog
          custodians={custodians}
          policies={policies}
          onClose={() => setCreating(false)}
          onDone={(text, id) => {
            setCreating(false);
            setMessage(text);
            setError(null);
            router.push(`/funds/${id}`);
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}
    </>
  );
}

function CreateFundDialog({
  custodians,
  policies,
  onClose,
  onDone,
  onFailed,
}: {
  custodians: Custodian[];
  policies: IPSDocument[];
  onClose: () => void;
  onDone: (message: string, fundID: string) => void;
  onFailed: (message: string) => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [fundType, setFundType] = useState(FUND_TYPES[0]);
  const [currency, setCurrency] = useState("KES");
  const [inception, setInception] = useState("");
  const [custodianID, setCustodianID] = useState("");
  const [ipsID, setIpsID] = useState("");
  const [benchmark, setBenchmark] = useState("");
  const [saving, setSaving] = useState(false);
  // const [assetClass, setAssetClass] = useState("");
  // const[custodianBank, setCustodianBank] = useState("")
  // const[maturityDate, setMaturityDate] = useState("")
  // const[profitPercentage, setProfitPercentage] = useState("")
  // const[holding, setHolding] = useState("")
  // const[marketPrice, setMarketPrice] = useState()

  async function submit() {
    setSaving(true);
    try {
      const fund = await createFund({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        fund_type: fundType,
        base_currency: currency,
        inception_date: inception || undefined,
        custodian_id: custodianID || undefined,
        ips_document_id: ipsID || undefined,
        benchmark: benchmark.trim() || undefined,
      });
      onDone(`${fund.code} created.`, fund.id);
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The fund could not be created");
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New fund"
      description="The fund starts with the firm investment universe as its permitted classes — or with the bands of the policy chosen here — so it can take holdings straight away."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Creating…" : "Create fund"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Fund Name">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Taifa Umbrella Fund"
          />
        </Field>

        <Field label="Code" hint="Short, e.g. TAUF.">
          <Input value={code} onChange={(event) => setCode(event.target.value)} />
        </Field>
        
        <Field label="Type">
          <Select value={fundType} onChange={(event) => setFundType(event.target.value)}>
            {FUND_TYPES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </Select>
        </Field>
        <Field label="Base currency">
          <Select value={currency} onChange={(event) => setCurrency(event.target.value)}>
            <option>KES</option>
            <option>USD</option>
            <option>GBP</option>
            <option>EUR</option>
          </Select>
        </Field>
        <Field label="Inception date">
          <Input
            type="date"
            value={inception}
            onChange={(event) => setInception(event.target.value)}
          />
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
        <Field label="Policy">
          <Select value={ipsID} onChange={(event) => setIpsID(event.target.value)}>
            <option value="">Firm investment universe</option>
            {policies.map((policy) => (
              <option key={policy.id} value={policy.id}>
                {policy.title} (v{policy.version})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Benchmark">
          <Input
            value={benchmark}
            onChange={(event) => setBenchmark(event.target.value)}
            placeholder="91-day T-bill equivalent profit rate"
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
