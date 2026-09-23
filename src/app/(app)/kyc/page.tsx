import type { Metadata } from "next";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import type { KycAlert, KycMonitorRow } from "@/lib/types";
import { KycMonitor } from "./kyc-monitor";

export const metadata: Metadata = { title: "KYC Monitoring | Salaam Fund Management" };

export default async function KycPage() {
  const [monitor, alerts] = await Promise.all([
    getFromBackend<KycMonitorRow[]>(BACKEND_ROUTES.kyc.monitor),
    getFromBackend<KycAlert[]>(BACKEND_ROUTES.kyc.alerts),
  ]);

  if (monitor.forbidden) {
    return (
      <>
        <PageHeader
          title="KYC Monitoring"
          description="Completeness and currency of every client file."
        />
        <ApiErrorPanel error={monitor.error} forbidden />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="KYC Monitoring"
        description="Every client file scored against the KYC checklist — what is missing, what is expiring, what has expired — and the alerts sent to account officers."
        actions={<DataSourceNote live endpoint="GET /api/kyc/monitor" />}
      />
      <ApiErrorPanel error={monitor.error ?? alerts.error} />
      <KycMonitor rows={monitor.data ?? []} alerts={alerts.data ?? []} />
    </>
  );
}
