export interface DemoOrder {
  id: string;
  portfolio: string;
  instrument: string;
  side: string;
  amount: string;
  priceRate: string;
  stage: string;
  status: string;
}

export const ORDERS: DemoOrder[] = [
  {
    id: "ORD-1042",
    portfolio: "ABC Pension",
    instrument: "XS3072231809",
    side: "BUY",
    amount: "USD 1M",
    priceRate: "98.42",
    stage: "Approver",
    status: "Pending",
  },
  {
    id: "ORD-1041",
    portfolio: "XYZ Corp",
    instrument: "Bank X FD",
    side: "PLACE",
    amount: "KSh 75M",
    priceRate: "10.2%",
    stage: "Settlement",
    status: "Processing",
  },
];

export interface DemoIncome {
  source: string;
  expected: string;
  accrued: string;
  received: string;
  outstanding: string;
  status: string;
}

export const INCOME: DemoIncome[] = [
  {
    source: "Sukuk Profit",
    expected: "KSh 86.2M",
    accrued: "KSh 86.2M",
    received: "KSh 81.4M",
    outstanding: "KSh 4.8M",
    status: "2 Due",
  },
  {
    source: "Fixed Deposit Profit",
    expected: "KSh 42.1M",
    accrued: "KSh 42.1M",
    received: "KSh 39.6M",
    outstanding: "KSh 2.5M",
    status: "Normal",
  },
  {
    source: "Rental Income",
    expected: "KSh 28.6M",
    accrued: "KSh 28.6M",
    received: "KSh 27.9M",
    outstanding: "KSh 0.7M",
    status: "Normal",
  },
  {
    source: "Financing Profit",
    expected: "KSh 71.3M",
    accrued: "KSh 71.3M",
    received: "KSh 67.4M",
    outstanding: "KSh 3.9M",
    status: "Monitor",
  },
];

export const VALUATION_CONTROLS = [
  { label: "Security prices loaded", ok: true },
  { label: "Accrued profit calculated", ok: true },
  { label: "Property valuation current", ok: true },
  { label: "Financing balances updated", ok: true },
  { label: "2 custodian exceptions require resolution before final NAV", ok: false },
];

export interface DemoReconciliation {
  account: string;
  internal: string;
  external: string;
  difference: string;
  reason: string;
  matched: boolean;
}

export const RECONCILIATION: DemoReconciliation[] = [
  {
    account: "Custodian 1 Cash",
    internal: "KSh 120.4M",
    external: "KSh 120.4M",
    difference: "0",
    reason: "—",
    matched: true,
  },
  {
    account: "Custodian 2 Sukuk",
    internal: "KSh 480.2M",
    external: "KSh 479.9M",
    difference: "KSh 300K",
    reason: "Pending settlement",
    matched: false,
  },
];

export interface DemoMaturity {
  investment: string;
  type: string;
  portfolio: string;
  amount: string;
  maturity: string;
  expectedProceeds: string;
}

export const MATURITIES: DemoMaturity[] = [
  {
    investment: "Bank X FD",
    type: "Fixed Deposit",
    portfolio: "XYZ Corp",
    amount: "KSh 75M",
    maturity: "12 Nov 26",
    expectedProceeds: "KSh 78.8M",
  },
  {
    investment: "Türkiye Sukuk",
    type: "Sukuk",
    portfolio: "ABC Pension",
    amount: "KSh 100M",
    maturity: "18 Dec 26",
    expectedProceeds: "KSh 112M",
  },
];
