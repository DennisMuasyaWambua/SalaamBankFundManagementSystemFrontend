export interface DemoPortfolio {
  name: string;
  client: string;
  mandate: string;
  aum: string;
  custodian: string;
  valuation: string;
  status: string;
}

export const PORTFOLIOS: DemoPortfolio[] = [
  {
    name: "ABC Shariah Pension",
    client: "ABC Pension",
    mandate: "Balanced Shariah",
    aum: "KSh 620M",
    custodian: "Custodian 1",
    valuation: "Daily",
    status: "Active",
  },
  {
    name: "XYZ Investment Portfolio",
    client: "XYZ Corp",
    mandate: "Income",
    aum: "KSh 410M",
    custodian: "Custodian 2",
    valuation: "Daily",
    status: "Active",
  },
  {
    name: "Property Fund",
    client: "Salaam Fund",
    mandate: "Real Estate",
    aum: "KSh 398M",
    custodian: "Custodian 1",
    valuation: "Monthly",
    status: "Active",
  },
];

export interface DemoIps {
  ips: string;
  portfolio: string;
  minCash: string;
  sukukMax: string;
  propertyMax: string;
  financingMax: string;
  review: string;
  status: string;
}

export const IPS_MANDATES: DemoIps[] = [
  {
    ips: "IPS-ABC-2026",
    portfolio: "ABC Shariah Pension",
    minCash: "10%",
    sukukMax: "50%",
    propertyMax: "25%",
    financingMax: "20%",
    review: "Jan 2027",
    status: "Active",
  },
  {
    ips: "IPS-XYZ-2026",
    portfolio: "XYZ Investment",
    minCash: "15%",
    sukukMax: "60%",
    propertyMax: "15%",
    financingMax: "15%",
    review: "Mar 2027",
    status: "Active",
  },
];
