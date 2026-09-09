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
