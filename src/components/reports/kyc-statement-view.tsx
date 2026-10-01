import { Card } from "@/components/ui/card";
import type { KycStatementData } from "@/lib/reports/kyc-statement";
import {
  Band,
  DynamicTable,
  KeyValues,
  Section,
  Stat,
  isRec,
  labelOf,
  type Rec,
} from "@/components/reports/statement-parts";

function GeneralView({ data }: { data: KycStatementData }) {
  return (
    <>
      <div className="mt-3.5 grid grid-cols-2 gap-2 md:grid-cols-4">
        {data.summary.map((s) => (
          <Stat key={s.label} label={s.label} value={s.value} />
        ))}
      </div>

      <Section title="Client KYC completeness — all clients" sub="Document completeness and verification outcome per client">
        <DynamicTable rows={data.rows} empty="No clients on the register." />
      </Section>

      <Section title="Open KYC alerts">
        <DynamicTable rows={data.alerts} empty="No open alerts." />
      </Section>
    </>
  );
}

function ClientView({ data }: { data: KycStatementData }) {
  const scope = data.scope!;
  const standing: Rec | null = data.rows[0] ?? null;
  const file = data.file;

  // Arrays inside the client's KYC file (checklist items and so on), used
  // only when the dedicated documents list came back empty.
  const nested: Array<[string, Rec[]]> = [];
  if (file && !data.documents.length) {
    for (const [key, value] of Object.entries(file)) {
      if (Array.isArray(value) && value.length && value.every(isRec)) nested.push([key, value as Rec[]]);
    }
  }

  return (
    <>
      <Band className="mt-3.5">Client Name: {scope.clientName}</Band>

      <Section title="Client details" avoidBreak>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-4">
          {scope.details.map((d) => (
            <div key={d.label}>
              <div className="label">{d.label}</div>
              <div className="font-medium break-words">{d.value}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="KYC standing" sub="Verification outcome for this client" avoidBreak>
        {standing || file ? (
          <div className="space-y-4">
            {standing ? <KeyValues rec={standing} /> : null}
            {file ? <KeyValues rec={file} /> : null}
          </div>
        ) : (
          <p className="muted">No KYC record found for this client.</p>
        )}
      </Section>

      <Section title="Document checklist">
        <DynamicTable rows={data.documents} empty="No documents recorded for this client." />
      </Section>

      {nested.map(([key, rows]) => (
        <Section key={key} title={labelOf(key)}>
          <DynamicTable rows={rows} />
        </Section>
      ))}

      <Section title="Open KYC alerts" avoidBreak>
        <DynamicTable rows={data.alerts} empty="No open alerts for this client." />
      </Section>
    </>
  );
}

export function KycStatementView({ data }: { data: KycStatementData }) {
  if (!data.scope && !data.rows.length) {
    return (
      <Card title="KYC" className="mt-3.5">
        <p className="muted">No KYC records yet.</p>
      </Card>
    );
  }
  return data.scope ? <ClientView data={data} /> : <GeneralView data={data} />;
}