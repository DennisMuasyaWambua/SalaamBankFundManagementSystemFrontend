"use client";

import { APP_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";

/**
 * Downloads a CSV export. A plain link works because the proxy attaches the
 * bearer token server-side and passes the filename header through.
 *
 * When the role cannot generate reports the control stays visible but disabled,
 * naming the permission it needs — a vanished button reads as a broken screen.
 */
export function ReportLink({
  kind,
  label,
  variant = "secondary",
}: {
  kind: string;
  label: string;
  variant?: "primary" | "secondary";
}) {
  const { can } = useAuth();

  if (!can(PERMISSIONS.reportsGenerate)) {
    return (
      <button
        type="button"
        className={`btn-${variant}`}
        disabled
        title={`Requires the ${PERMISSIONS.reportsGenerate} permission`}
      >
        {label}
      </button>
    );
  }

  return (
    <a
      className={`btn-${variant} no-underline inline-block`}
      href={APP_ROUTES.proxy(`/api/reports/${kind}`)}
    >
      {label}
    </a>
  );
}
