export interface DemoShariahReview {
  investment: string;
  structure: string;
  screening: string;
  certificate: string;
  purification: string;
  reviewDate: string;
  status: string;
}

export const SHARIAH_REGISTER: DemoShariahReview[] = [
  {
    investment: "Türkiye Sukuk",
    structure: "Sukuk / Ijarah",
    screening: "Passed",
    certificate: "SH-2026-018",
    purification: "0",
    reviewDate: "Jun 2027",
    status: "Approved",
  },
  {
    investment: "Private Financing",
    structure: "Murabaha",
    screening: "Passed",
    certificate: "SH-2026-023",
    purification: "0",
    reviewDate: "Sep 2027",
    status: "Approved",
  },
];

export interface DemoRiskLimit {
  limitName: string;
  limit: string;
  current: string;
  utilisation: number;
  status: string;
}

export const RISK_LIMITS: DemoRiskLimit[] = [
  { limitName: "Single Counterparty", limit: "20%", current: "16.2%", utilisation: 81, status: "Within" },
  { limitName: "Property Allocation", limit: "25%", current: "18.7%", utilisation: 75, status: "Within" },
  { limitName: "Private Financing", limit: "20%", current: "19.6%", utilisation: 98, status: "Near Limit" },
  { limitName: "Minimum Cash", limit: "10%", current: "13.1%", utilisation: 131, status: "Within" },
];

export interface DemoControl {
  control: string;
  regulator: string;
  frequency: string;
  lastRun: string;
  result: string;
  action: string;
}

export const COMPLIANCE_CONTROLS: DemoControl[] = [
  {
    control: "Client asset segregation",
    regulator: "CMA",
    frequency: "Daily",
    lastRun: "Today",
    result: "Passed",
    action: "—",
  },
  {
    control: "Scheme investment limits",
    regulator: "RBA",
    frequency: "Daily",
    lastRun: "Today",
    result: "Passed",
    action: "—",
  },
  {
    control: "KYC / AML completeness",
    regulator: "CMA",
    frequency: "Monthly",
    lastRun: "Today",
    result: "3 Exceptions",
    action: "Remediate",
  },
];

export interface DemoApproval {
  request: string;
  amount: string;
  maker: string;
  checker: string;
  approver: string;
  stage: string;
  sla: string;
  urgent: boolean;
}

export const APPROVALS: DemoApproval[] = [
  {
    request: "Türkiye Sukuk Top-up",
    amount: "USD 1M",
    maker: "Investment",
    checker: "✓",
    approver: "Pending",
    stage: "Investment Committee",
    sla: "2 hrs",
    urgent: true,
  },
  {
    request: "Bank X FD",
    amount: "KSh 75M",
    maker: "Treasury",
    checker: "Pending",
    approver: "—",
    stage: "Checker",
    sla: "4 hrs",
    urgent: false,
  },
];

export interface DemoAuditEntry {
  time: string;
  user: string;
  module: string;
  action: string;
  reference: string;
  session: string;
}

export const AUDIT_TRAIL: DemoAuditEntry[] = [
  {
    time: "09:42",
    user: "Moses",
    module: "Sukuk",
    action: "Created order",
    reference: "ORD-1042",
    session: "Session-8A2",
  },
  {
    time: "09:48",
    user: "Checker",
    module: "Order",
    action: "Reviewed",
    reference: "ORD-1042",
    session: "Session-9B1",
  },
  {
    time: "10:02",
    user: "Shariah",
    module: "Shariah",
    action: "Approved screening",
    reference: "SH-2026-018",
    session: "Session-3C4",
  },
];
