import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { isRec, num, pct, pretty, str, toList, type Rec } from "@/components/reports/statement-parts";

export interface KycStatementData {
  scope: {
    clientId: string;
    clientName: string;
    details: Array<{ label: string; value: string }>;
  } | null;
  /** Monitor rows: every client, or just the one in scope. */
  rows: Rec[];
  alerts: Rec[];
  documents: Rec[];
  file: Rec | null;
  summary: Array<{ label: string; value: string }>;
}

const COMPLETE_KEYS = [
  "completeness",
  "completeness_pct",
  "completion",
  "completion_pct",
  "percent_complete",
  "score",
  "progress",
  "kyc_progress",
];

async function fetchJson(path: string): Promise<unknown> {
  try {
    const { data } = await getFromBackend<unknown>(path);
    return data ?? null;
  } catch {
    return null;
  }
}

const monitorClientId = (r: Rec) =>
  str(r, ["client_id", "clientId"]) || (isRec(r.client) ? str(r.client, ["id", "client_id"]) : "") || str(r, ["id"]);
const alertClientId = (a: Rec) =>
  str(a, ["client_id", "clientId"]) || (isRec(a.client) ? str(a.client, ["id", "client_id"]) : "");
const isOpen = (a: Rec) => !/resolved|closed|dismissed/i.test(str(a, ["status", "state"]));

function summarise(rows: Rec[], alerts: Rec[]) {
  const summary: Array<{ label: string; value: string }> = [
    { label: "Clients on register", value: String(rows.length) },
    { label: "Open KYC alerts", value: String(alerts.length) },
  ];
  const values = rows.map((r) => num(r, COMPLETE_KEYS)).filter((v): v is number => v !== null);
  if (values.length) {
    const scale = Math.max(...values) <= 1 ? 100 : 1;
    const avg = (values.reduce((s, v) => s + v, 0) / values.length) * scale;
    const full = values.filter((v) => v * scale >= 99.999).length;
    summary.splice(
      1,
      0,
      { label: "Fully complete", value: `${full} of ${values.length}` },
      { label: "Average completeness", value: pct(avg) },
    );
  }
  return summary;
}

/**
 * Everything the KYC Statement prints. General = every client on the KYC
 * monitor plus open alerts. With a clientId = that client's own file:
 * profile, KYC standing, document checklist and open alerts.
 */
export async function getKycStatementData(clientId?: string): Promise<KycStatementData> {
  const [monitorJson, alertsJson] = await Promise.all([
    fetchJson(BACKEND_ROUTES.kyc.monitor),
    fetchJson(BACKEND_ROUTES.kyc.alerts),
  ]);
  let rows = toList(monitorJson);
  let alerts = toList(alertsJson).filter(isOpen);

  if (!clientId) {
    console.info("[kyc-statement] general", {
      monitorRows: rows.length,
      monitorKeys: rows[0] ? Object.keys(rows[0]) : [],
      alertKeys: alerts[0] ? Object.keys(alerts[0]) : [],
    });
    return { scope: null, rows, alerts, documents: [], file: null, summary: summarise(rows, alerts) };
  }

  rows = rows.filter((r) => monitorClientId(r) === clientId);
  alerts = alerts.filter((a) => alertClientId(a) === clientId);

  const [documentsJson, fileJson, clientJson] = await Promise.all([
    fetchJson(`/api/clients/${clientId}/documents`),
    fetchJson(`/api/clients/${clientId}/kyc`),
    fetchJson(`/api/clients/${clientId}`),
  ]);
  const documents = toList(documentsJson);
  const file = isRec(fileJson) ? fileJson : null;
  const record = isRec(clientJson) ? (isRec(clientJson.client) ? clientJson.client : clientJson) : null;

  console.info("[kyc-statement] client", clientId, {
    monitorKeys: rows[0] ? Object.keys(rows[0]) : [],
    fileKeys: file ? Object.keys(file) : [],
    documentKeys: documents[0] ? Object.keys(documents[0]) : [],
    alertKeys: alerts[0] ? Object.keys(alerts[0]) : [],
  });

  const clientName =
    str(rows[0] ?? null, ["client_name", "name", "full_name", "legal_name"]) ||
    str(record, ["name", "full_name", "legal_name", "company_name", "client_name"]) ||
    "Client";

  const tidy = (s: string) => (s ? pretty(s) : "");
  const candidates: Array<[string, string]> = [
    ["Client type", tidy(str(record, ["client_type", "type"]))],
    ["Onboarding status", tidy(str(record, ["onboarding_status", "status"]))],
    ["Risk tolerance", tidy(str(record, ["risk_tolerance"]))],
    ["KYC status", tidy(str(record, ["kyc_status"]))],
    ["Email", str(record, ["email"])],
    ["Phone", str(record, ["phone", "phone_number"])],
    ["Country", str(record, ["country"])],
  ];

  return {
    scope: {
      clientId,
      clientName,
      details: [
        { label: "Client ID", value: clientId },
        ...candidates.filter(([, v]) => v).map(([label, value]) => ({ label, value })),
      ],
    },
    rows,
    alerts,
    documents,
    file,
    summary: [],
  };
}