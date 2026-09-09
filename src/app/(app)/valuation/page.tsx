import type { Metadata } from "next";
import { ValuationPanel } from "./valuation-panel";

export const metadata: Metadata = { title: "Valuation & NAV | Salaam Fund Management" };

export default function ValuationPage() {
  return <ValuationPanel />;
}
