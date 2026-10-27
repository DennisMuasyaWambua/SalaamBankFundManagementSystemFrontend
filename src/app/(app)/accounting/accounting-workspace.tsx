"use client";

import { useCallback, useState } from "react";
import { DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { ReportLetterhead } from "@/components/reports/report-letterhead";
import { getAccountingSummary } from "@/lib/api/accounting";
import { formatKsh } from "@/lib/format";
import type { AccountingSummary, LedgerAccount, TransactionType } from "@/lib/types";
import {
  AccountingOverviewPanel,
  BankingPanel,
  JournalEntriesPanel,
  PayablesPanel,
  ReceivablesPanel,
} from "./billing-panels";
import { FundsLedgerPanel, TransactionLedgerPanel, type PortfolioOption } from "./funds-panels";
import {
  ClientStatementsPanel,
  ComparisonPanel,
  FirmStatementPanel,
} from "./period-panels";
import { AccountingReconciliationPanel, InvestmentAccountingPanel } from "./investment-panels";
import {
  BalanceSheetPanel,
  ChartOfAccountsPanel,
  GeneralLedgerPanel,
  ProfitAndLossPanel,
  TrialBalancePanel,
} from "./ledger-panels";
import { NewTransactionButton, TransactionModal } from "./transaction-modal";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "funds", label: "Client Funds Ledger" },
  { key: "transactions", label: "Transaction Ledger" },
  { key: "banking", label: "Banking" },
  { key: "receivables", label: "Receivables" },
  { key: "payables", label: "Payables" },
  { key: "journals", label: "Journal Entries" },
  { key: "statements", label: "Client Statements" },
  { key: "sibk", label: "SIBK Statement" },
  { key: "investments", label: "Investment Accounting" },
  { key: "recon", label: "Reconciliation" },
  { key: "gl", label: "General Ledger" },
  { key: "pl", label: "P&L" },
  { key: "comparison", label: "Comparison" },
  { key: "tb", label: "Trial Balance" },
  { key: "bs", label: "Balance Sheet" },
  { key: "coa", label: "Chart of Accounts" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function isTabKey(value: string | undefined): value is TabKey {
  return TABS.some((item) => item.key === value);
}

export function AccountingWorkspace({
  initialSummary,
  portfolios,
  accounts,
  initialTab,
}: {
  initialSummary: AccountingSummary | null;
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
  /** From ?tab=, so a link — the global search, say — can open one panel. */
  initialTab?: string;
}) {
  const [tab, setTab] = useState<TabKey>(isTabKey(initialTab) ? initialTab : "overview");
  const [summary, setSummary] = useState(initialSummary);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<TransactionType | undefined>();
  // Bumped whenever a capture or posting lands, so the visible panel reloads.
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => {
    setRevision((value) => value + 1);
    getAccountingSummary()
      .then(setSummary)
      // The KPI strip is a convenience; a failure to refresh it must not
      // replace a panel that loaded correctly with an error.
      .catch(() => undefined);
  }, []);

  function openCapture(type?: TransactionType) {
    setModalType(type);
    setModalOpen(true);
  }

  const activeLabel = TABS.find((item) => item.key === tab)?.label ?? "Accounting";

  return (
    <>
      <PageHeader
        title="Accounting"
        description="Client money, investments, income, fees and the general ledger, from one capture point."
        actions={
          <>
            <DataSourceNote live endpoint="GET /api/accounting/*" />
            <NewTransactionButton onOpen={() => openCapture()} />
          </>
        }
      />

      <div className="flex gap-1 border-b border-line mb-4 overflow-x-auto no-print">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className="tab-btn whitespace-nowrap"
            data-active={tab === item.key}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/*
        Every panel's own "PDF / Print" button is a plain window.print() —
        the print stylesheet (globals.css) hides everything on the page
        except #print-area, so without this wrapper a printed accounting
        panel came out entirely blank. The letterhead is screen-hidden and
        print-only, the same way every other report in the app carries the
        firm's mark into its PDF; see ReportLetterhead.
      */}
      <div id="print-area">
        <div className="hidden print:block">
          <ReportLetterhead reportTitle={`Accounting — ${activeLabel}`} />
        </div>

        {summary ? <KpiStrip summary={summary} /> : null}

        <PanelForTab
          key={`${tab}-${revision}`}
          tab={tab}
          portfolios={portfolios}
          accounts={accounts}
          onChanged={refresh}
          onCapture={openCapture}
          onOpenTab={setTab}
        />
      </div>

      <TransactionModal
        key={modalType ?? "capture"}
        open={modalOpen}
        initialType={modalType}
        portfolios={portfolios}
        accounts={accounts}
        onClose={() => setModalOpen(false)}
        onSaved={refresh}
      />
    </>
  );
}

function PanelForTab({
  tab,
  portfolios,
  accounts,
  onChanged,
  onCapture,
  onOpenTab,
}: {
  tab: TabKey;
  portfolios: PortfolioOption[];
  accounts: LedgerAccount[];
  onChanged: () => void;
  onCapture: (type?: TransactionType) => void;
  onOpenTab: (tab: TabKey) => void;
}) {
  switch (tab) {
    case "overview":
      return (
        <AccountingOverviewPanel
          accounts={accounts}
          onOpenTab={onOpenTab}
          onCreate={(kind) => {
            if (kind === "journal") onCapture("JOURNAL");
            else if (kind === "bill" || kind === "billpayment") onOpenTab("payables");
            else onOpenTab("receivables");
          }}
        />
      );
    case "funds":
      return <FundsLedgerPanel portfolios={portfolios} />;
    case "transactions":
      return <TransactionLedgerPanel portfolios={portfolios} onChanged={onChanged} />;
    case "banking":
      return <BankingPanel onDeposit={() => onCapture("JOURNAL")} />;
    case "receivables":
      return <ReceivablesPanel accounts={accounts} />;
    case "payables":
      return <PayablesPanel accounts={accounts} />;
    case "journals":
      return <JournalEntriesPanel accounts={accounts} onAddJournal={() => onCapture("JOURNAL")} />;
    case "statements":
      return <ClientStatementsPanel portfolios={portfolios} />;
    case "sibk":
      return <FirmStatementPanel />;
    case "comparison":
      return <ComparisonPanel />;
    case "investments":
      return <InvestmentAccountingPanel />;
    case "recon":
      return <AccountingReconciliationPanel />;
    case "gl":
      return (
        <GeneralLedgerPanel accounts={accounts} onAddJournal={() => onCapture("JOURNAL")} />
      );
    case "pl":
      return <ProfitAndLossPanel />;
    case "tb":
      return <TrialBalancePanel />;
    case "bs":
      return <BalanceSheetPanel />;
    case "coa":
      return <ChartOfAccountsPanel onChanged={onChanged} />;
  }
}

function KpiStrip({ summary }: { summary: AccountingSummary }) {
  const chips: Array<[string, string]> = [
    ["Client funds", formatKsh(summary.client_funds)],
    ["Receipts", formatKsh(summary.receipts)],
    ["Investments", formatKsh(summary.investments)],
    ["Profit allocated", formatKsh(summary.profit_allocated)],
    ["Fees", formatKsh(summary.fees)],
    ["Withdrawals", formatKsh(summary.withdrawals)],
  ];

  return (
    <div className="flex gap-2 flex-wrap mb-3.5">
      {chips.map(([label, value]) => (
        <div key={label} className="border border-line bg-[#fafcfc] rounded-lg px-3 py-2">
          <span className="muted">{label}</span>
          <b className="block text-[15px]">{value}</b>
        </div>
      ))}
      <div className="border border-line bg-[#fafcfc] rounded-lg px-3 py-2">
        <span className="muted">Awaiting posting</span>
        <b className={`block text-[15px] ${summary.pending_transactions > 0 ? "text-warn" : ""}`}>
          {summary.pending_transactions}
        </b>
      </div>
    </div>
  );
}
