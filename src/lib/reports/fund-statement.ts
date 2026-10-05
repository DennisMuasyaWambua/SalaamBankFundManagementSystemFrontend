import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { isRec, num, pretty, str, toList, type Rec } from "@/components/reports/statement-parts";
import type { FundUnitHolderStatement } from "@/lib/types";

export interface HoldingRow {
  code: string;
  name: string;
  assetClass: string;
  maturity: string;
  rate: number | null;
  holding: number | null;
  price: number | null;
  marketValue: number;
  bookValue: number | null;
  accrued: number | null;
}

export interface FundBlock {
  id: string;
  name: string;
  details: Array<{ label: string; value: string }>;
  participants: Rec[];
  /**
   * The fund divided among its unit holders. Null where the endpoint could
   * not be read, in which case the statement falls back to the untyped
   * participants list.
   */
  unitHolders: FundUnitHolderStatement | null;
  holdings: HoldingRow[];
  mix: Array<{ label: string; value: number }>;
  total: number;
  valuationDate: string;
}

export interface FundStatementData {
  scope: { clientId: string; clientName: string } | null;
  funds: FundBlock[];
}

const VALUE_KEYS = ["market_value", "marketValue", "market_val", "value", "amount", "total_value"];
const NAME_KEYS = ["security_name", "instrument_name", "instrument", "name", "description", "security"];
const CODE_KEYS = ["security_code", "instrument_code", "code", "isin", "symbol", "ticker"];
const CHILD_KEYS = ["holdings", "lines", "items", "rows", "positions", "securities"];
const GROUP_KEYS = ["asset_class", "asset_class_name", "class", "name", "label", "category"];
const PART_KEYS = ["clients", "participations", "participants", "members"];

async function fetchJson(path: string): Promise<unknown> {
  try {
    const { data } = await getFromBackend<unknown>(path);
    return data ?? null;
  } catch {
    return null;
  }
}

/** Walks the holdings response and pulls out every security line, however it is nested. */
function collectHoldings(node: unknown, inherit = "", out: Rec[] = [], depth = 0): Rec[] {
  if (depth > 6) return out;
  if (Array.isArray(node)) {
    for (const n of node) collectHoldings(n, inherit, out, depth + 1);
    return out;
  }
  if (!isRec(node)) return out;

  const hasChildren = CHILD_KEYS.some((k) => Array.isArray(node[k]) && (node[k] as unknown[]).length > 0);
  const name = str(node, NAME_KEYS) || str(node, CODE_KEYS);
  if (!hasChildren && num(node, VALUE_KEYS) !== null && name) {
    if (!/^total/i.test(name)) out.push({ ...node, __class: inherit });
    return out;
  }
  const own = hasChildren ? str(node, GROUP_KEYS) : "";
  for (const v of Object.values(node)) collectHoldings(v, own || inherit, out, depth + 1);
  return out;
}

function assetClassOf(r: Rec): string {
  if (isRec(r.asset_class)) {
    const n = str(r.asset_class, ["name", "label"]);
    if (n) return n;
  }
  return (
    str(r, ["asset_class", "asset_class_name", "class", "instrument_type", "category"]) ||
    str(r, ["__class"]) ||
    "Other"
  );
}

function toHolding(r: Rec): HoldingRow {
  return {
    code: str(r, CODE_KEYS),
    name: str(r, NAME_KEYS) || str(r, CODE_KEYS),
    assetClass: assetClassOf(r),
    maturity: str(r, ["maturity_date", "maturity"]).slice(0, 10),
    rate: num(r, ["interest_rate", "rate", "coupon", "coupon_rate", "profit_rate"]),
    holding: num(r, ["holding", "quantity", "units", "nominal", "face_value"]),
    price: num(r, ["market_price", "price", "unit_price"]),
    marketValue: num(r, VALUE_KEYS) ?? 0,
    bookValue: num(r, ["book_value", "cost", "book_cost", "cost_value"]),
    accrued: num(r, ["accrued_interest", "accrued"]),
  };
}

function findArray(rec: Rec, keys: string[]): Rec[] {
  const holders: Array<Rec | null> = [rec, isRec(rec.fund) ? rec.fund : null];
  for (const holder of holders) {
    if (!holder) continue;
    for (const k of keys) {
      const v = holder[k];
      if (Array.isArray(v)) return v.filter(isRec);
    }
  }
  return [];
}

function participantClientId(p: Rec): string {
  return str(p, ["client_id", "clientId"]) || (isRec(p.client) ? str(p.client, ["id", "client_id"]) : "");
}
function participantName(p: Rec): string {
  return (
    str(p, ["client_name", "name", "full_name"]) ||
    (isRec(p.client) ? str(p.client, ["name", "full_name", "legal_name", "company_name"]) : "")
  );
}

const tidy = (s: string) => (s ? pretty(s) : "");

/**
 * Everything the Fund Statement prints. General = every fund; with a
 * clientId, only the funds that client participates in, showing only that
 * client's participation.
 */
export async function getFundStatementData(clientId?: string): Promise<FundStatementData> {
  const listJson = await fetchJson(BACKEND_ROUTES.funds.list);
  const funds = toList(listJson);

  let clientName = "";

  const blocks = await Promise.all(
    funds.map(async (f): Promise<FundBlock | null> => {
      const id = str(f, ["id", "fund_id"]);
      if (!id) return null;

      const [detailJson, holdingsJson, unitHoldersJson] = await Promise.all([
        fetchJson(`/api/funds/${id}`),
        fetchJson(`/api/funds/${id}/holdings`),
        fetchJson(BACKEND_ROUTES.funds.unitHolders(id)),
      ]);
      const detail: Rec = isRec(detailJson) ? detailJson : {};
      const fund: Rec = { ...f, ...(isRec(detail.fund) ? detail.fund : detail) };
      const name = str(fund, ["name", "fund_name"]) || "Fund";

      let participants = findArray(detail, PART_KEYS);
      if (!participants.length) participants = findArray(f, PART_KEYS);

      if (clientId) {
        participants = participants.filter((p) => participantClientId(p) === clientId);
        if (!participants.length) return null;
        clientName = clientName || participantName(participants[0]);
      }

      const holdings = collectHoldings(holdingsJson).map(toHolding);

      // Diagnostic: shows the real field names in the `npm run dev` terminal.
      console.info("[fund-statement]", name, {
        fundKeys: Object.keys(fund),
        participantKeys: participants[0] ? Object.keys(participants[0]) : [],
        holdingsFound: holdings.length,
        holdingsShape: holdingsJson === null ? "none" : Array.isArray(holdingsJson) ? "array" : "object",
      });

      const byClass = new Map<string, number>();
      for (const h of holdings) byClass.set(h.assetClass, (byClass.get(h.assetClass) ?? 0) + h.marketValue);
      const mix = Array.from(byClass, ([label, value]) => ({ label, value }));

      const permitted = Array.isArray(fund.asset_classes)
        ? (fund.asset_classes as unknown[])
            .map((a) => (isRec(a) ? str(a, ["name", "label"]) : typeof a === "string" ? a : ""))
            .filter(Boolean)
            .join(", ")
        : "";

      const candidates: Array<[string, string]> = [
        ["Fund type", tidy(str(fund, ["fund_type", "type", "category"]))],
        ["Status", tidy(str(fund, ["status"]))],
        ["Currency", str(fund, ["currency"])],
        ["Inception", str(fund, ["inception_date", "launch_date", "start_date"]).slice(0, 10)],
        ["Manager", str(fund, ["manager", "fund_manager", "manager_name"])],
        ["Custodian", str(fund, ["custodian", "custodian_name"])],
        ["Permitted asset classes", permitted],
      ];

      // Scoped to one client, the statement shows only their own holding of
      // the fund — the other owners are none of their business — but the
      // fund-level figures above it stay whole.
      let unitHolders = (isRec(unitHoldersJson)
        ? (unitHoldersJson as unknown as FundUnitHolderStatement)
        : null);
      if (unitHolders && clientId) {
        unitHolders = {
          ...unitHolders,
          holders: unitHolders.holders.filter((holder) => holder.client_id === clientId),
        };
      }

      return {
        id,
        name,
        details: candidates.filter(([, v]) => v).map(([label, value]) => ({ label, value })),
        participants: participants.map((p) => ({ client_name: participantName(p), ...p })),
        unitHolders,
        holdings,
        mix,
        total: holdings.reduce((sum, h) => sum + h.marketValue, 0),
        valuationDate: isRec(holdingsJson)
          ? str(holdingsJson, ["valuation_date", "as_at", "as_of", "date"]).slice(0, 10)
          : "",
      };
    }),
  );

  if (clientId && !clientName) {
    const clientJson = await fetchJson(`/api/clients/${clientId}`);
    const rec = isRec(clientJson) ? (isRec(clientJson.client) ? clientJson.client : clientJson) : null;
    clientName = str(rec, ["name", "full_name", "legal_name", "company_name", "client_name"]);
  }

  return {
    scope: clientId ? { clientId, clientName: clientName || "Client" } : null,
    funds: blocks.filter((b): b is FundBlock => b !== null),
  };
}