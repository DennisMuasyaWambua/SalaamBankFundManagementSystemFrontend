import type { Metadata } from "next";
import { ReconciliationPanel } from "./reconciliation-panel";

export const metadata: Metadata = { title: "Custody & Reconciliation | Salaam Fund Management" };

export default function CustodyPage() {
  return <ReconciliationPanel />;
}
