"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCMAReport } from "@/lib/api/cma";
import { Field, FormError, FormGrid, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";

/**
 * Opens a new period's CMA draft. Share capital and the retained-earnings
 * opening balance are carried forward from the most recent earlier period on
 * file — nothing here lets the preparer invent either.
 */
export function CreateCMAReportModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.cmaReportsWrite);

  const [open, setOpen] = useState(false);
  const [periodEnd, setPeriodEnd] = useState("");
  const [preparedByTitle, setPreparedByTitle] = useState("Finance Manager");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.cmaReportsWrite} permission`}
      >
        ＋ New period
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!periodEnd) return setError("Pick the period end date");

    setPending(true);
    try {
      const report = await createCMAReport({
        period_end: periodEnd,
        prepared_by_title: preparedByTitle || undefined,
      });
      setOpen(false);
      router.push(`/reports/cma/${report.id}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not open the report");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ New period
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New CMA report"
        description="Every figure on the return is stated by the system — read from the ledger where it can be, and 0 where this system carries no account for it. Nothing on it is typed in."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Opening…" : "Open draft"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Period end">
            <Input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
          </Field>
          <Field label="Prepared by (title)">
            <Input
              value={preparedByTitle}
              onChange={(event) => setPreparedByTitle(event.target.value)}
            />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
