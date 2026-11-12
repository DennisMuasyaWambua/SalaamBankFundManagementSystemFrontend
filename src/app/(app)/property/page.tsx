import type { Metadata } from "next";
import { PropertyModule } from "@/components/property/property-module";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Investment Property | Salaam Fund Management" };

/**
 * The property module on its own page. The investment universe's Property
 * class opens into the very same module — see PropertyModule, which both
 * screens render, so the two cannot drift apart.
 */
export default function PropertyPage() {
  return (
    <>
      <PageHeader
        title="Investment Property"
        description="Manage acquisition, tenants, leases, rent, expenses, valuation and property returns. Every lease is linked to its property and tenant; rent is billed through receivables and costs through payables."
      />
      <PropertyModule />
    </>
  );
}
