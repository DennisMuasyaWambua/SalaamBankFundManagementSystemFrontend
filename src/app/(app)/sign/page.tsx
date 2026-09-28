import type { Metadata } from "next";
import { ESignPanel } from "@/components/sign/esign-panel";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Sign-Off | Salaam Fund Management" };

const DOCUMENT_LABELS: Record<string, string> = {
  "management-pack": "Management Pack",
  "approval-register": "Approval Register",
};

export default async function SignPage({
  searchParams,
}: {
  searchParams: Promise<{ document?: string }>;
}) {
  const { document } = await searchParams;
  const key = document ?? "report";
  const label = DOCUMENT_LABELS[key] ?? key;

  return (
    <>
      <PageHeader
        title="Document Authorization & Sign-Off"
        description={`Secure signing session for: ${label}`}
      />
      <Card>
        <ESignPanel documentKey={key} documentLabel={label} />
      </Card>
    </>
  );
}