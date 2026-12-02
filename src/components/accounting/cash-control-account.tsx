"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DrilldownModal, Figure, useDrilldown } from "@/app/(app)/accounting/drilldown";
import { usePanelData } from "@/app/(app)/accounting/use-panel-data";
import { EditOpeningBalanceButton, type AccountOption } from "@/components/accounting/cash-statement";
import { PortfolioClientFilter } from "@/components/accounting/portfolio-client-filter";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { getCashControlAccount, listLedgerAccounts } from "@/lib/api/accounting";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatMoney } from "@/lib/format";
import type { CashControlAccount, CashControlLine } from "@/lib/types";

/**
 * The cash control account.
 *
 * Every custody cash account consolidated into one statement: the position
 * as at a stated date, then each movement since, labelled with the asset
 * class that caused it and running to a closing balance. A control account
 * earns its name by tying — opening plus what came in less what went out is
 * exactly where it closes — so that sum is stated outright at the foot
 * rather than left for a reader to do.
 *
 * It reads in the book's base currency, unlike the per-account statements
 * beside it, which read in whatever each account itself holds. A running
 * balance spanning a KES account and a USD one cannot be read in either,
 * and each line is taken at the rate it was actually posted at rather than
 * revalued at today's — which would restate every historical line each
 * morning and leave the balance meaning nothing in particular.
 */

/** The year-end the control account opens on unless another is chosen. */
const DEFAULT_AS_AT = "2025-12-31";

/**
 * The account on the other side of a movement, written out.
 *
 * Cash is only ever one half of an entry, so this is the half that says what
 * the movement was: the same credit of custody cash against Wakala Fixed
 * Deposits is a placement and against Client Trust Funds a client taking
 * their money back. A posting whose transaction has since been removed has
 * no other half left to name, and reads as such rather than as a blank cell.
 */
function contraLabel(line: CashControlLine) {
  if (!line.contra_account_code) return "—";
  return line.contra_account_name
    ? `${line.contra_account_code} ${line.contra_account_name}`
    : line.contra_account_code;
}

export function CashControlAccountCard() {
  // What the date fields currently read, and what was last actually asked
  // for — separated so typing a date does not refetch on every keystroke.
  const [asAt, setAsAt] = useState(DEFAULT_AS_AT);
  const [to, setTo] = useState("");
  const [portfolioId, setPortfolioId] = useState("");
  const [clientId, setClientId] = useState("");
  const [applied, setApplied] = useState({ asAt: DEFAULT_AS_AT, to: "", portfolioId: "", clientId: "" });
  const [assetClass, setAssetClass] = useState<string | null>(null);
  // The opening balance opens into the postings it is made of. Collapsed by
  // default: it is the period's starting point, not part of its movements,
  // and expanding it by default would bury the movements a reader came for.
  const [openingOpen, setOpeningOpen] = useState(false);
  const drilldown = useDrilldown();

  const load = useCallback(
    () =>
      getCashControlAccount({
        as_at: applied.asAt,
        to: applied.to,
        portfolio_id: applied.portfolioId,
        client_id: applied.clientId,
      }),
    [applied],
  );
  const state = usePanelData<CashControlAccount>(load);
  const data = state.data;
  const loading = state.pending;

  // The whole chart, for the opening-balance editor's own account choice —
  // not just the accounts this control already consolidates.
  const [chartAccounts, setChartAccounts] = useState<AccountOption[]>([]);
  useEffect(() => {
    listLedgerAccounts()
      .then((rows) =>
        setChartAccounts(
          (rows ?? []).filter((row) => row.level === "ACCOUNT").map((row) => ({ code: row.code, name: row.name })),
        ),
      )
      .catch(() => undefined);
  }, []);

  const apply = () => setApplied({ asAt, to, portfolioId, clientId });

  const currency = data?.currency ?? "USD";
  const money = useCallback((value: number) => formatMoney(value, currency), [currency]);

  // A custodian's own cash movement statement brackets what leaves rather
  // than signing it, and prints both columns on every row — a bare dash
  // where a figure belongs reads as missing rather than as nil. Matching
  // that is what lets the two be held side by side.
  const bracketed = useCallback(
    (value: number) => (value < 0 ? `(${money(Math.abs(value))})` : money(value)),
    [money],
  );
  const outgoing = useCallback((value: number) => `(${money(value)})`, [money]);

  // Clicking a class filters the movements to it rather than opening a
  // modal: the lines it is made of are already on the page, so narrowing to
  // them answers "what did this class do to cash" more directly than a
  // second list of the same postings would.
  const lines = useMemo(() => {
    if (!data) return [];
    if (!assetClass) return data.lines;
    return data.lines.filter((line) => (line.asset_class || "Unclassified") === assetClass);
  }, [data, assetClass]);

  const openLine = (line: CashControlLine) =>
    drilldown.open({
      title: `${line.asset_class || line.category} · ${formatDate(line.date)}`,
      caption: line.details || undefined,
      params: { transaction_id: line.transaction_id },
    });

  function exportCsv() {
    if (!data) return;
    downloadCsv(
      `cash-control-account-${data.as_at || "inception"}.csv`,
      [
        "Date",
        "Movement",
        "Order",
        "Cash account",
        "Contra account",
        "Asset class",
        "Category",
        "Details",
        "In",
        "Out",
        "Balance",
      ],
      [
        ["", "", "", "", "", "", "", `Opening balance as at ${data.as_at}`, "", "", data.opening_balance],
        ...data.lines.map((line) => [
          line.date,
          line.movement || line.category,
          line.order_number ?? "",
          `${line.account_code} ${line.account_name}`,
          contraLabel(line),
          line.asset_class,
          line.category,
          line.details,
          line.debit,
          line.credit,
          line.balance,
        ]),
        ["", "", "", "", "", "", "", "Closing balance", data.total_debit, data.total_credit, data.closing_balance],
      ],
    );
  }

  // A control account that does not tie controls nothing, so whether it does
  // is shown rather than assumed.
  const ties =
    data !== null &&
    Math.abs(data.opening_balance + data.total_debit - data.total_credit - data.closing_balance) < 0.01;

  return (
    <Card
      className="mt-3.5"
      title="Cash control account"
      action={
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Opening balance as at">
            <Input
              type="date"
              value={asAt}
              onChange={(event) => setAsAt(event.target.value)}
              onBlur={apply}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              onBlur={apply}
            />
          </Field>
          <PortfolioClientFilter
            portfolioId={portfolioId}
            clientId={clientId}
            onChange={(next) => {
              setPortfolioId(next.portfolioId);
              setClientId(next.clientId);
              setApplied({ asAt, to, portfolioId: next.portfolioId, clientId: next.clientId });
            }}
          />
          <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!data}>
            Excel
          </button>
        </div>
      }
    >
      <p className="muted mt-0">
        Every custody cash account consolidated into one running balance: what the accounts held at
        the close of the date above, then each movement since, named by the asset class that caused
        it. In {currency} — the book&rsquo;s own currency — since one running balance cannot span a
        shilling account and a dollar one, and each line is taken at the rate it was actually posted
        at rather than revalued at today&rsquo;s. The per-account statements under{" "}
        <Link className="underline" href="/asset-classes/cash">
          Cash
        </Link>{" "}
        read in each account&rsquo;s own currency instead, so their figures are the same money told
        differently.
      </p>

      <ApiErrorPanel error={state.error} forbidden={state.forbidden} />

      {loading && !data ? <p className="muted text-center py-10 m-0">Loading…</p> : null}

      {data ? (
        <>
          <div className="flex flex-wrap gap-4 mb-3.5 muted">
            <span>
              Opening balance as at {formatDate(data.as_at)} <b>{money(data.opening_balance)}</b>{" "}
              <EditOpeningBalanceButton
                accounts={chartAccounts}
                defaultAccountCode={data.account_codes[0] ?? ""}
                defaultDate={data.as_at}
                onAdjusted={state.reload}
              />
            </span>
            <span>
              Closing balance <b>{money(data.closing_balance)}</b>
            </span>
            <span>
              Controls{" "}
              <b>
                {data.account_codes.length} account
                {data.account_codes.length === 1 ? "" : "s"}
              </b>{" "}
              ({data.account_codes.join(", ")})
            </span>
            {ties ? (
              <Pill tone="green">Ties</Pill>
            ) : (
              <Pill tone="red">Does not tie — opening plus movements is not the closing balance</Pill>
            )}
            {loading ? <span>Loading…</span> : null}
          </div>

          <p className="label mt-0 mb-2">What each asset class did to cash</p>
          <div className="overflow-x-auto">
            <table className="table table-dense">
              <thead>
                <tr>
                  <th>Asset class</th>
                  <th className="text-right">In</th>
                  <th className="text-right">Out</th>
                  <th className="text-right">Net</th>
                  {/* What the class's credits actually bought. Click the row
                      to see the orders themselves on the movements below. */}
                  <th className="text-right">Orders placed</th>
                  <th className="text-right">Postings</th>
                </tr>
              </thead>
              <tbody>
                {data.by_asset_class.map((row) => (
                  <tr
                    key={row.asset_class}
                    data-active={assetClass === row.asset_class}
                    className="cursor-pointer"
                    onClick={() =>
                      setAssetClass(assetClass === row.asset_class ? null : row.asset_class)
                    }
                  >
                    <td>
                      <Pill tone={assetClass === row.asset_class ? "blue" : "grey"}>
                        {row.asset_class}
                      </Pill>
                    </td>
                    <td className="text-right whitespace-nowrap">{row.in ? money(row.in) : "—"}</td>
                    <td className="text-right whitespace-nowrap">{row.out ? money(row.out) : "—"}</td>
                    <td className="text-right whitespace-nowrap">{money(row.net)}</td>
                    <td className="text-right whitespace-nowrap">
                      {row.orders_placed ? row.orders_placed : "—"}
                    </td>
                    <td className="text-right whitespace-nowrap">{row.postings}</td>
                  </tr>
                ))}
                {data.by_asset_class.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="muted text-center">
                      Nothing has moved on these accounts since {formatDate(data.as_at)}.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-3.5 mb-2">
            <span className="label m-0">
              Movements{assetClass ? ` — ${assetClass} only` : ""}
            </span>
            {assetClass ? (
              <button type="button" className="btn-secondary" onClick={() => setAssetClass(null)}>
                Show every class
              </button>
            ) : (
              <span className="muted">Click a class above to narrow to it.</span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="table table-dense">
              <thead>
                <tr>
                  <th>Transaction date</th>
                  <th>Transaction</th>
                  {/* Which order the money bought. A credit with an order
                      against it is a placement into the class beside it; a
                      credit with none bought nothing — a fee, a transfer, a
                      client taking their money back. */}
                  <th>Order</th>
                  <th>Description</th>
                  <th>Cash account</th>
                  {/* The other half of the entry — see contraLabel. Without
                      it a column of debits and credits says how much moved
                      but never what the movement was. */}
                  <th>Contra account</th>
                  <th className="text-right">Debit (Dr)</th>
                  <th className="text-right">Credit (Cr)</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="whitespace-nowrap font-semibold">{formatDate(data.as_at)}</td>
                  <td className="whitespace-nowrap font-semibold">
                    {/* The opening balance is the one figure here a reader
                        would otherwise have to take on trust — every other
                        row already follows through to its own posting. */}
                    {data.opening_lines?.length ? (
                      <button
                        type="button"
                        className="btn-secondary !py-1 !px-2"
                        onClick={() => setOpeningOpen((open) => !open)}
                        aria-expanded={openingOpen}
                      >
                        {openingOpen ? "▾" : "▸"} Opening Balance
                      </button>
                    ) : (
                      "Opening Balance"
                    )}
                  </td>
                  <td />
                  <td className="font-semibold">
                    Opening Balance
                    {data.opening_lines?.length ? (
                      <span className="muted">
                        {" "}
                        · {data.opening_lines.length} posting
                        {data.opening_lines.length === 1 ? "" : "s"} before {formatDate(data.as_at)}
                      </span>
                    ) : null}
                  </td>
                  <td />
                  <td />
                  <td className="text-right whitespace-nowrap">{outgoing(0)}</td>
                  <td className="text-right whitespace-nowrap">{money(0)}</td>
                  <td className="text-right font-semibold whitespace-nowrap">
                    {bracketed(data.opening_balance)}
                  </td>
                </tr>
                {/* What the opening balance is made of, each line following
                    through to its own transaction exactly as a movement
                    does. Indented and quieter, so the period's own
                    movements still read as the body of the statement. */}
                {openingOpen
                  ? (data.opening_lines ?? []).map((line, index) => (
                      <tr
                        key={`opening-${line.entry_no}-${line.account_code}-${index}`}
                        className="bg-[#fbfcfc]"
                      >
                        <td className="whitespace-nowrap pl-6 muted">{formatDate(line.date)}</td>
                        <td className="whitespace-nowrap">
                          <Pill tone="grey">{line.movement || line.category}</Pill>
                        </td>
                        <td className="whitespace-nowrap muted">
                          {line.order_number ? line.order_number : "—"}
                        </td>
                        <td className="muted">{line.details}</td>
                        <td className="whitespace-nowrap muted" title={line.account_name}>
                          {line.account_code}
                        </td>
                        <td className="whitespace-nowrap muted" title={line.contra_account_name}>
                          {contraLabel(line)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {line.debit ? (
                            <Figure value={line.debit} format={money} onOpen={() => openLine(line)} />
                          ) : (
                            money(0)
                          )}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {line.credit ? (
                            <Figure
                              value={line.credit}
                              format={outgoing}
                              onOpen={() => openLine(line)}
                            />
                          ) : (
                            outgoing(0)
                          )}
                        </td>
                        <td className="text-right whitespace-nowrap muted">
                          {bracketed(line.balance)}
                        </td>
                      </tr>
                    ))
                  : null}
                {lines.map((line, index) => (
                  <tr key={`${line.entry_no}-${line.account_code}-${index}`}>
                    <td className="whitespace-nowrap">{formatDate(line.date)}</td>
                    <td className="whitespace-nowrap">
                      <Pill tone="grey">{line.movement || line.category}</Pill>
                    </td>
                    <td className="whitespace-nowrap">
                      {line.order_number ? line.order_number : <span className="muted">—</span>}
                    </td>
                    <td>{line.details}</td>
                    <td className="whitespace-nowrap" title={line.account_name}>
                      {line.account_code}
                    </td>
                    <td className="whitespace-nowrap" title={line.contra_account_name}>
                      {contraLabel(line)}
                    </td>
                    {/* Debit is money in on our own books, which is the
                        convention the Cash segment reads on throughout — a
                        custodian's own statement mirrors it, since its
                        books face ours. */}
                    <td className="text-right whitespace-nowrap">
                      {line.debit ? (
                        <Figure value={line.debit} format={money} onOpen={() => openLine(line)} />
                      ) : (
                        money(0)
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {line.credit ? (
                        <Figure value={line.credit} format={outgoing} onOpen={() => openLine(line)} />
                      ) : (
                        outgoing(0)
                      )}
                    </td>
                    {/* The running balance is the whole account's, so it only
                        reads continuously while every class is shown. */}
                    <td className="text-right whitespace-nowrap">
                      {assetClass ? (
                        <span className="muted">{bracketed(line.balance)}</span>
                      ) : (
                        bracketed(line.balance)
                      )}
                    </td>
                  </tr>
                ))}
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="muted text-center">
                      {assetClass
                        ? `No ${assetClass} movement in this period.`
                        : `Nothing has moved on these accounts since ${formatDate(data.as_at)}.`}
                    </td>
                  </tr>
                ) : null}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={6}>
                    Closing balance — opening {bracketed(data.opening_balance)} plus what came in,
                    less what went out
                    {assetClass ? " (every class, not just the one shown)" : ""}
                  </td>
                  <td className="text-right whitespace-nowrap">{money(data.total_debit)}</td>
                  <td className="text-right whitespace-nowrap">{outgoing(data.total_credit)}</td>
                  <td className="text-right whitespace-nowrap">{bracketed(data.closing_balance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="muted mt-3 mb-0 no-print">
            Click any figure in or out to follow it through to the order, portfolio and client it
            came from.
          </p>

          <DrilldownModal request={drilldown.request} onClose={drilldown.close} />
        </>
      ) : null}
    </Card>
  );
}
