import type { AllocationSegment, Bar } from "@/components/ui/charts";

export const DASHBOARD_KPIS = [
  { label: "Total AUM", value: "KSh 2.14B", hint: "▲ 14.8% YoY", tone: "positive" as const },
  { label: "Invested", value: "KSh 1.86B", hint: "86.9% of AUM" },
  { label: "Cash", value: "KSh 278.2M", hint: "2 custodians" },
  { label: "Profit YTD", value: "KSh 276.4M", hint: "▲ 12.6%", tone: "positive" as const },
  { label: "Portfolio Yield", value: "12.9%", hint: "Target 12.0%" },
  { label: "Control Score", value: "99.2%", hint: "Within limits", tone: "positive" as const },
];

export const ASSET_ALLOCATION: AllocationSegment[] = [
  { label: "Sukuk", percent: 30.0, color: "#0d625a" },
  { label: "Property", percent: 18.7, color: "#3d79c5" },
  { label: "Fixed Deposits", percent: 16.2, color: "#c48a32" },
  { label: "Mansa X", percent: 12.8, color: "#765cae" },
  { label: "Private Financing", percent: 12.4, color: "#58a47d" },
  { label: "Cash & Other", percent: 9.9, color: "#a9b4bd" },
];

export const CONTROL_CENTRE = [
  { label: "Fixed deposit maturity review", value: "2" },
  { label: "Investment approvals", value: "2" },
  { label: "Custodian exceptions", value: "1" },
  { label: "Shariah reviews due", value: "1" },
  { label: "Financing repayment overdue", value: "1" },
];

export const PROFIT_TREND: Bar[] = [
  { label: "Oct", value: 55 },
  { label: "Nov", value: 67 },
  { label: "Dec", value: 73 },
  { label: "Jan", value: 81 },
  { label: "Feb", value: 95 },
  { label: "Mar", value: 105 },
  { label: "Apr", value: 114 },
  { label: "May", value: 126 },
  { label: "Jun", value: 138 },
];

export const INVESTMENT_WORKFLOW = [
  "Opportunity",
  "Analysis",
  "Shariah",
  "Risk",
  "Approval",
  "Execution",
  "Settlement",
  "Reporting",
];

export const DEAL_WORKFLOW = [
  "Capture",
  "Due Diligence",
  "Shariah",
  "Risk",
  "Compliance",
  "Approval",
  "Execute",
  "Monitor",
];
