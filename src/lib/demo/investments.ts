export const PIPELINE = {
  new: [
    { label: "Kenya Infrastructure Sukuk", value: "KSh 100M" },
    { label: "Westlands Property", value: "KSh 180M" },
  ],
  underReview: [
    { label: "Bank X Placement", value: "KSh 75M" },
    { label: "Murabaha Facility", value: "KSh 50M" },
  ],
  awaitingApproval: [{ label: "Türkiye Sukuk Top-up", value: "USD 1M" }],
};

export interface DemoSukuk {
  isin: string;
  issuer: string;
  currency: string;
  face: string;
  cleanPrice: string;
  accrued: string;
  dirtyValue: string;
  yield: string;
  maturity: string;
  shariah: string;
}

export const SUKUK: DemoSukuk[] = [
  {
    isin: "XS3072231809",
    issuer: "Türkiye",
    currency: "USD",
    face: "5M",
    cleanPrice: "98.42",
    accrued: "31,420",
    dirtyValue: "4.95M",
    yield: "11.8%",
    maturity: "2029",
    shariah: "Pass",
  },
  {
    isin: "XS0000000001",
    issuer: "Issuer B",
    currency: "USD",
    face: "3M",
    cleanPrice: "101.15",
    accrued: "18,210",
    dirtyValue: "3.05M",
    yield: "9.7%",
    maturity: "2030",
    shariah: "Pass",
  },
];

export interface DemoSpecialFund {
  id: string;
  portfolio: string;
  underlying: string;
  cost: string;
  currentValue: string;
  profit: string;
  exit: string;
  shariahReview: string;
}

export const SPECIAL_FUND: DemoSpecialFund[] = [
  {
    id: "SF-0041",
    portfolio: "Private Wealth",
    underlying: "Trade & Asset Financing",
    cost: "KSh 256.8M",
    currentValue: "KSh 281.3M",
    profit: "KSh 24.5M",
    exit: "2027",
    shariahReview: "Approved",
  },
];

export interface DemoFacility {
  facility: string;
  client: string;
  structure: string;
  original: string;
  outstanding: string;
  profit: string;
  nextDue: string;
  status: string;
}

export const FINANCING: DemoFacility[] = [
  {
    facility: "PF-0108",
    client: "ABC Trading Ltd",
    structure: "Murabaha",
    original: "KSh 120M",
    outstanding: "KSh 120M",
    profit: "15.2%",
    nextDue: "30 Sep 26",
    status: "Current",
  },
  {
    facility: "PF-0112",
    client: "XYZ Enterprises",
    structure: "Ijara",
    original: "KSh 118.1M",
    outstanding: "KSh 93.9M",
    profit: "14.1%",
    nextDue: "15 Sep 26",
    status: "Overdue",
  },
];
