"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Money } from "@/components/currency/currency-switcher";
import { useCurrency } from "@/components/currency/currency-context";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { Field, FormError, FormGrid, FormSuccess, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { slugForAssetClassCode } from "@/config/asset-classes";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { createAssetClass, updateAssetClass } from "@/lib/api/funds";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { AssetClass, AssetClassFeasibility, AssetClassPayload } from "@/lib/types";

/**
 * The universe, with its feasibility shown at the foot: the minima must be
 * reachable and the maxima must leave room for 100%, or no allocation can
 * ever be valid.
 */
export function AssetClassRegister({
  classes,
  feasibility,
}: {
  classes: AssetClass[];
  feasibility: AssetClassFeasibility | null;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const { currency } = useCurrency();
  const [editing, setEditing] = useState<AssetClass | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canWrite = can(PERMISSIONS.assetClassesWrite);
  const active = useMemo(() => classes.filter((row) => row.active), [classes]);

  // The feasibility figures come from the service, which is the same check it
  // applies when refusing a change, so the footer cannot disagree with it.
  const totals = feasibility ?? { sum_min: 0, sum_target: 0, sum_max: 0, feasible: true };

  const columns: Column<AssetClass>[] = [
    {
      header: "Asset class",
      cell: (row) => (
        <>
          <span className="font-semibold">{row.name}</span>
          <div className="muted">
            {row.code}
            {row.is_cash_like ? " · holds the remainder of a partial allocation" : ""}
          </div>
          {row.shariah_note ? <div className="muted">{row.shariah_note}</div> : null}
        </>
      ),
    },
    { header: "Minimum", align: "right", cell: (row) => `${row.min_allocation_pct}%` },
    { header: "Target", align: "right", cell: (row) => `${row.strategic_target_pct}%` },
    { header: "Maximum", align: "right", cell: (row) => `${row.max_allocation_pct}%` },
    {
      header: `Amount placed (${currency})`,
      align: "right",
      cell: (row) => <Money kes={row.amount_kes} />,
    },
    {
      header: "Status",
      cell: (row) => <Pill tone={row.active ? "green" : "grey"}>{row.active ? "Active" : "Retired"}</Pill>,
    },
    {
      header: "",
      align: "right",
      cell: (row) =>
        canWrite ? (
          <button type="button" className="btn-secondary" onClick={() => setEditing(row)}>
            Edit
          </button>
        ) : null,
    },
  ];

  return (
    <>
      <Grid cols={4}>
        <KpiCard label="Classes in use" value={active.length} hint={`${classes.length} in total`} />
        <KpiCard
          label="Minima total"
          value={`${totals.sum_min}%`}
          tone={totals.sum_min > 100 ? "negative" : "neutral"}
          hint="Must be at most 100%"
        />
        <KpiCard
          label="Maxima total"
          value={`${totals.sum_max}%`}
          tone={totals.sum_max < 100 ? "negative" : "neutral"}
          hint="Must be at least 100%"
        />
        <KpiCard
          label="Targets total"
          value={`${totals.sum_target}%`}
          tone={Math.abs(totals.sum_target - 100) > 0.01 ? "neutral" : "positive"}
          hint="A suggestion balances these to exactly 100%"
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        title="Asset classes"
        action={
          canWrite ? (
            <button type="button" className="btn-primary" onClick={() => setEditing("new")}>
              ＋ Add a class
            </button>
          ) : null
        }
      >
        {!totals.feasible ? (
          <p className="text-[11px] text-negative bg-[#fde7e7] border border-[#f3cccc] rounded-md px-3 py-2 mb-3">
            {feasibility?.error ??
              "These bands cannot be balanced to 100%. Widen a maximum or lower a minimum, or no allocation will ever validate."}
          </p>
        ) : null}
        <p className="muted mt-0 mb-3">
          Amount placed is every approved order tagged with that class, book-wide, converted from
          whatever currency it was placed in to {currency} at today&apos;s published rate — switch
          currency at the top of the page to see it in another. Click a class to see the individual
          placements behind the total.
        </p>
        <DataTable
          columns={columns}
          rows={classes}
          rowKey={(row) => row.id}
          empty="No asset classes yet."
          onRowClick={(row) => router.push(`/asset-classes/${slugForAssetClassCode(row.code)}`)}
        />
      </Card>

      {editing ? (
        <ClassDialog
          assetClass={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setMessage(text);
            setError(null);
            router.refresh();
          }}
          onFailed={(text) => {
            setError(text);
            setMessage(null);
          }}
        />
      ) : null}
    </>
  );
}

function ClassDialog({
  assetClass,
  onClose,
  onDone,
  onFailed,
}: {
  assetClass: AssetClass | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onFailed: (message: string) => void;
}) {
  const [code, setCode] = useState(assetClass?.code ?? "");
  const [name, setName] = useState(assetClass?.name ?? "");
  const [description, setDescription] = useState(assetClass?.description ?? "");
  const [shariahNote, setShariahNote] = useState(assetClass?.shariah_note ?? "");
  const [min, setMin] = useState(String(assetClass?.min_allocation_pct ?? 0));
  const [target, setTarget] = useState(String(assetClass?.strategic_target_pct ?? 0));
  const [max, setMax] = useState(String(assetClass?.max_allocation_pct ?? 100));
  const [cashLike, setCashLike] = useState(assetClass?.is_cash_like ?? false);
  const [active, setActive] = useState(assetClass?.active ?? true);
  const [sortOrder, setSortOrder] = useState(String(assetClass?.sort_order ?? 0));
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    const payload: AssetClassPayload = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim(),
      shariah_note: shariahNote.trim(),
      min_allocation_pct: Number(min) || 0,
      strategic_target_pct: Number(target) || 0,
      max_allocation_pct: Number(max) || 0,
      is_cash_like: cashLike,
      active,
      sort_order: Number(sortOrder) || 0,
    };
    try {
      if (assetClass) {
        await updateAssetClass(assetClass.id, payload);
        onDone(`${payload.name} saved.`);
      } else {
        await createAssetClass(payload);
        onDone(`${payload.name} added to the universe.`);
      }
    } catch (cause) {
      onFailed(cause instanceof ApiError ? cause.message : "The asset class could not be saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={assetClass ? `Edit ${assetClass.name}` : "Add an asset class"}
      description="The band is what an allocation is validated against. A class already used by a portfolio or a fund cannot be removed — retire it instead, which hides it from new allocations and leaves existing ones alone."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={submit} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <FormGrid>
        <Field label="Code" hint="Short and stable — holdings and allocations reference it.">
          <Input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            disabled={Boolean(assetClass)}
            placeholder="SUKUK"
          />
        </Field>
        <Field label="Name">
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Minimum %">
          <Input inputMode="decimal" value={min} onChange={(event) => setMin(event.target.value)} />
        </Field>
        <Field label="Strategic target %">
          <Input
            inputMode="decimal"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </Field>
        <Field label="Maximum %">
          <Input inputMode="decimal" value={max} onChange={(event) => setMax(event.target.value)} />
        </Field>
        <Field label="Sort order">
          <Input
            inputMode="numeric"
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <Field label="Cash-like" hint="Only one class takes the remainder of a partial allocation.">
          <Select
            value={cashLike ? "yes" : "no"}
            onChange={(event) => setCashLike(event.target.value === "yes")}
          >
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </Select>
        </Field>
        <Field label="In use">
          <Select
            value={active ? "yes" : "no"}
            onChange={(event) => setActive(event.target.value === "yes")}
          >
            <option value="yes">Active</option>
            <option value="no">Retired</option>
          </Select>
        </Field>
        <Field label="Description" full>
          <Textarea
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field label="Shariah note" full hint="Why the class is permissible, and on what basis.">
          <Textarea
            rows={2}
            value={shariahNote}
            onChange={(event) => setShariahNote(event.target.value)}
          />
        </Field>
      </FormGrid>
    </Modal>
  );
}
