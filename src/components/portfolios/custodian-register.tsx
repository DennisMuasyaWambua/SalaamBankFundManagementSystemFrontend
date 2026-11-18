"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { createCustodian, updateCustodian } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { Custodian } from "@/lib/types";

/**
 * The custodian register: the only list a portfolio's custodian is chosen
 * from. Adding needs portfolios:write, the same permission that creates a
 * portfolio. A custodian is deactivated rather than deleted — portfolios and
 * past reconciliations still name it — so the table shows how many portfolios
 * each one holds before anyone switches it off.
 */
export function CustodianRegister({ custodians }: { custodians: Custodian[] }) {
  const { can } = useAuth();
  const editable = can(PERMISSIONS.portfoliosWrite);

  const columns: Column<Custodian>[] = [
    { header: "Custodian", cell: (row) => <b>{row.name}</b> },
    { header: "Contact", cell: (row) => row.contact_name || "—" },
    { header: "Email", cell: (row) => row.contact_email || "—" },
    { header: "Phone", cell: (row) => row.contact_phone || "—" },
    { header: "Portfolios", cell: (row) => row.portfolios ?? 0, align: "right" },
    {
      header: "Status",
      cell: (row) =>
        row.active ? <Pill tone="green">Active</Pill> : <Pill tone="grey">Inactive</Pill>,
    },
    ...(editable
      ? [
          {
            header: "",
            cell: (row: Custodian) => (
              <span className="flex gap-2 justify-end">
                <RenameButton custodian={row} />
                <ActiveToggle custodian={row} />
              </span>
            ),
          } as Column<Custodian>,
        ]
      : []),
  ];

  return (
    <DataTable
      columns={columns}
      rows={custodians}
      rowKey={(row) => row.id}
      empty="No custodians in the register yet. Add the institutions that hold client assets so portfolios can name them."
    />
  );
}

function RenameButton({ custodian }: { custodian: Custodian }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(custodian.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSave() {
    setError(null);
    if (!name.trim()) return setError("Enter the custodian's name");
    setPending(true);
    try {
      await updateCustodian(custodian.id, { name: name.trim() });
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not rename the custodian");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => {
          setName(custodian.name);
          setError(null);
          setOpen(true);
        }}
      >
        Rename
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Rename ${custodian.name}`}
        description="Renamed here, renamed everywhere: every portfolio carrying this custodian, and every placement whose counterparty names it, is updated to match, so the name stays one and the same in the reports."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSave} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Institution name" full>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
        </FormGrid>
        <FormError message={error} />
      </Modal>
    </>
  );
}

function ActiveToggle({ custodian }: { custodian: Custodian }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function toggle() {
    setError(null);
    setPending(true);
    try {
      await updateCustodian(custodian.id, { active: !custodian.active });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update the custodian");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        className="btn-secondary"
        disabled={pending}
        onClick={toggle}
        title={
          custodian.active
            ? "Hide from new portfolios; existing portfolios keep it"
            : "Make available to new portfolios again"
        }
      >
        {custodian.active ? "Deactivate" : "Reactivate"}
      </button>
      {error ? <span className="text-[10px] text-negative">{error}</span> : null}
    </div>
  );
}

export function AddCustodianModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosWrite);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-secondary"
        disabled
        title={`Requires the ${PERMISSIONS.portfoliosWrite} permission`}
      >
        ＋ Add Custodian
      </button>
    );
  }

  function reset() {
    setName("");
    setContactName("");
    setContactEmail("");
    setContactPhone("");
    setNotes("");
    setError(null);
  }

  async function onSubmit() {
    setError(null);
    if (!name.trim()) return setError("Enter the custodian's name");

    setPending(true);
    try {
      await createCustodian({
        name: name.trim(),
        contact_name: contactName.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setOpen(false);
      reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not add the custodian");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        ＋ Add Custodian
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add Custodian"
        description="An institution that holds client assets in safekeeping. Portfolios choose their custodian from this register, and reconciliation matches statements on the name."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Adding…" : "Add custodian"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Institution name" full>
            <Input
              placeholder="e.g. Stanbic Bank Kenya — Custody Services"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Contact person">
            <Input value={contactName} onChange={(event) => setContactName(event.target.value)} />
          </Field>
          <Field label="Contact phone">
            <Input
              inputMode="tel"
              value={contactPhone}
              onChange={(event) => setContactPhone(event.target.value)}
            />
          </Field>
          <Field label="Contact email" full>
            <Input
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
            />
          </Field>
          <Field label="Notes" full hint="Account numbers, statement cadence, anything reconciliation needs.">
            <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
