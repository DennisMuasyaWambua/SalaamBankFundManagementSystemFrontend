import type { ReactNode } from "react";

/** Row used in the prototype's control-centre and pipeline cards. */
export function AlertLine({ label, value }: { label: ReactNode; value?: ReactNode }) {
  return (
    <div className="alert-line">
      <span>{label}</span>
      {value ? <b>{value}</b> : null}
    </div>
  );
}

export function CheckLine({
  children,
  tone = "ok",
  trailing,
}: {
  children: ReactNode;
  tone?: "ok" | "warn";
  trailing?: ReactNode;
}) {
  return (
    <div className="check-line">
      <span aria-hidden>{tone === "ok" ? "✓" : "⚠"}</span>
      <span>{children}</span>
      {trailing ? <span className="ml-auto">{trailing}</span> : null}
    </div>
  );
}

export function MenuCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <div className="card">
      <h4 className="m-0 mb-1.5 text-[13px] font-semibold">{title}</h4>
      <p className="muted min-h-[30px] mt-0 mb-3">{description}</p>
      {action}
    </div>
  );
}

/**
 * Renders a failed server read. A 403 is a normal outcome under role-based
 * access, so it reads as a permissions message rather than a fault.
 */
export function ApiErrorPanel({
  error,
  forbidden,
}: {
  error: string | null;
  forbidden?: boolean;
}) {
  if (!error) return null;

  if (forbidden) {
    return (
      <div className="card text-center py-8">
        <p className="font-semibold m-0">Not available for your role</p>
        <p className="muted mt-1.5 mb-0">{error}</p>
      </div>
    );
  }

  return (
    <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
      {error}
    </p>
  );
}

/**
 * States plainly whether a screen is showing live API data or prototype
 * figures, so nothing on a demo gets mistaken for a real position.
 */
export function DataSourceNote({ endpoint, live }: { endpoint?: string; live?: boolean }) {
  if (live) {
    return (
      <span className="pill pill-green" title={endpoint}>
        Live data
      </span>
    );
  }
  return (
    <span
      className="pill pill-grey"
      title={endpoint ? `Awaiting ${endpoint}` : "Awaiting backend endpoint"}
    >
      Prototype data
    </span>
  );
}
