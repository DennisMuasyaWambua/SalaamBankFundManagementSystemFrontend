"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Grid, KpiCard, SplitGrid } from "@/components/ui/card";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { addHoliday, removeHoliday, setSettlementRule } from "@/lib/api/market-data";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate } from "@/lib/format";
import { DataTable, type Column } from "@/components/ui/table";
import type { AssetClass, BusinessCalendar, HolidayDate, SettlementRule } from "@/lib/types";

/**
 * Holidays and settlement cycles: the two pieces of reference data the
 * guide names here that had no screen of their own — both already fully
 * built on the backend (services/business_calendar.go) and already read,
 * but never written, from Securities & Issuers' own calendar summary.
 *
 * Custodians live on Portfolios already and are not repeated here, to avoid
 * the exact duplication this system was just cleaned up for — see the
 * MIDDLE OFFICE / BACK OFFICE notes in config/navigation.ts. Counterparties,
 * banks and brokers are not a register anywhere in this system yet
 * (docs/GAP_ANALYSIS.md §3.15) — `Order.Counterparty` is still free text —
 * so there is nothing here to show for them.
 */
export function ReferenceDataWorkspace({
  calendar,
  assetClasses,
}: {
  calendar: BusinessCalendar;
  assetClasses: AssetClass[];
}) {
  const { can } = useAuth();
  const router = useRouter();
  const canWrite = can(PERMISSIONS.calendarWrite);

  // Defensive against a Go nil slice, which marshals to JSON `null` rather
  // than `[]` wherever the field has no `omitempty` tag — `settlement_rules`
  // is declared non-optional, but an empty calendar this screen is the
  // first thing to open against should degrade to an empty list, not crash
  // the page.
  const holidays = [...(calendar.holidays ?? [])].sort((a, b) =>
    a.holiday_date.localeCompare(b.holiday_date),
  );
  const settlementRules = calendar.settlement_rules ?? [];
  const current = settlementRules.filter((rule) => !rule.effective_to);
  const superseded = settlementRules.filter((rule) => rule.effective_to);

  const upcoming = holidays.filter(
    (holiday) => holiday.holiday_date >= new Date().toISOString().slice(0, 10),
  ).length;

  return (
    <>
      <Grid cols={3}>
        <KpiCard
          label="Holidays on file"
          value={holidays.length}
          hint={`${upcoming} upcoming on the ${calendar.name} calendar`}
        />
        <KpiCard label="Settlement cycles" value={current.length} hint="Currently in force" />
        <KpiCard
          label="Working week"
          value={weekendLabel(calendar.weekend_mask)}
          hint={calendar.timezone}
        />
      </Grid>

      <SplitGrid className="mt-3.5">
        <Card title="Holidays" action={canWrite ? <AddHolidayForm code={calendar.code} /> : null}>
          <p className="muted mt-0">
            Non-working days on the {calendar.name} calendar — what &ldquo;next trading day&rdquo;
            and a settlement date are worked out over. A date entered after the gazette that
            declares it is still accepted; settlement dates already computed over it move, and the
            change is audited.
          </p>
          <HolidaysTable
            holidays={holidays}
            calendarCode={calendar.code}
            canWrite={canWrite}
            onChanged={() => router.refresh()}
          />
        </Card>

        <Card
          title="Settlement cycles"
          action={canWrite ? <AddSettlementRuleForm assetClasses={assetClasses} calendarCode={calendar.code} /> : null}
        >
          <p className="muted mt-0">
            How many business days after a trade the cash and the security actually change hands, by
            asset class and market. A new cycle supersedes rather than edits, the same as a posted
            entry is reversed rather than rewritten — a trade dated before the change still produces
            the date it actually settled on.
          </p>
          <DataTable
            columns={ruleColumns}
            rows={current}
            rowKey={(row) => row.id}
            empty="No settlement cycle is on file yet."
          />
          {superseded.length > 0 ? (
            <details className="mt-3">
              <summary className="cursor-pointer muted text-[11px]">
                {superseded.length} superseded cycle{superseded.length === 1 ? "" : "s"}
              </summary>
              <DataTable
                columns={ruleColumns}
                rows={superseded}
                rowKey={(row) => row.id}
                empty=""
              />
            </details>
          ) : null}
        </Card>
      </SplitGrid>
    </>
  );
}

function weekendLabel(mask: number): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const off = days.filter((_, index) => (mask & (1 << index)) !== 0);
  return off.length > 0 ? `${off.join("/")} off` : "No weekly rest day set";
}

const ruleColumns: Column<SettlementRule>[] = [
  { header: "Asset class", cell: (row) => row.asset_class_code },
  { header: "Market", cell: (row) => row.market_code },
  { header: "Cycle", cell: (row) => `T+${row.settlement_days}`, align: "right" },
  { header: "From", cell: (row) => formatDate(row.effective_from) },
  {
    header: "To",
    cell: (row) => (row.effective_to ? formatDate(row.effective_to) : <span className="muted">—</span>),
  },
  { header: "Notes", cell: (row) => row.notes || <span className="muted">—</span> },
];

function HolidaysTable({
  holidays,
  calendarCode,
  canWrite,
  onChanged,
}: {
  holidays: HolidayDate[];
  calendarCode: string;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(date: string) {
    setRemoving(date);
    setError(null);
    try {
      await removeHoliday(calendarCode, date);
      onChanged();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The holiday could not be removed");
    } finally {
      setRemoving(null);
    }
  }

  const columns: Column<HolidayDate>[] = [
    { header: "Date", cell: (row) => formatDate(row.holiday_date) },
    { header: "Description", cell: (row) => row.description },
    {
      header: "Gazetted",
      cell: (row) => (row.gazetted ? "By notice" : "Fixed annual"),
    },
    ...(canWrite
      ? [
          {
            header: "",
            align: "right" as const,
            cell: (row: HolidayDate) => (
              <button
                type="button"
                className="text-negative border-0 bg-transparent cursor-pointer text-[11px]"
                disabled={removing === row.holiday_date}
                onClick={() => remove(row.holiday_date)}
              >
                {removing === row.holiday_date ? "Removing…" : "Remove"}
              </button>
            ),
          } satisfies Column<HolidayDate>,
        ]
      : []),
  ];

  return (
    <>
      <FormError message={error} />
      <DataTable columns={columns} rows={holidays} rowKey={(row) => row.holiday_date} empty="No holiday is on file." />
    </>
  );
}

function AddHolidayForm({ code }: { code: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [gazetted, setGazetted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => setOpen(true)}>
        ＋ Add holiday
      </button>
    );
  }

  async function submit() {
    if (!date || !description.trim()) {
      setError("A date and a description are both required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addHoliday(code, { holiday_date: date, description: description.trim(), gazetted });
      setOpen(false);
      setDate("");
      setDescription("");
      setGazetted(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The holiday could not be added");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2 text-[11px]">
      <FormError message={error} />
      <Field label="Date">
        <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </Field>
      <Field label="Description">
        <Input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Eid al-Fitr"
        />
      </Field>
      <label className="flex items-center gap-1 pb-2">
        <input type="checkbox" checked={gazetted} onChange={(event) => setGazetted(event.target.checked)} />
        By notice
      </label>
      <button type="button" className="btn-primary !py-1 !px-2" disabled={saving} onClick={submit}>
        {saving ? "Adding…" : "Add"}
      </button>
      <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

function AddSettlementRuleForm({
  assetClasses,
  calendarCode,
}: {
  assetClasses: AssetClass[];
  calendarCode: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [assetClassCode, setAssetClassCode] = useState(assetClasses[0]?.code ?? "");
  const [marketCode, setMarketCode] = useState("OTC");
  const [days, setDays] = useState("0");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => setOpen(true)}>
        ＋ Set cycle
      </button>
    );
  }

  async function submit() {
    const value = Number(days);
    if (!assetClassCode) return setError("Choose an asset class.");
    if (!Number.isFinite(value) || value < 0) return setError("Settlement days must be zero or more.");
    setSaving(true);
    setError(null);
    try {
      await setSettlementRule({
        asset_class_code: assetClassCode,
        market_code: marketCode.trim() || "OTC",
        settlement_days: value,
        calendar_code: calendarCode,
        effective_from: effectiveFrom || undefined,
        notes: notes.trim() || undefined,
      });
      setOpen(false);
      setNotes("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The cycle could not be set");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="text-[11px]">
      <FormError message={error} />
      <FormGrid>
        <Field label="Asset class">
          <Select value={assetClassCode} onChange={(event) => setAssetClassCode(event.target.value)}>
            {assetClasses.map((assetClass) => (
              <option key={assetClass.code} value={assetClass.code}>
                {assetClass.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Market">
          <Input value={marketCode} onChange={(event) => setMarketCode(event.target.value)} />
        </Field>
        <Field label="Settlement days (T+)">
          <Input type="number" min={0} value={days} onChange={(event) => setDays(event.target.value)} />
        </Field>
        <Field label="Effective from">
          <Input
            type="date"
            value={effectiveFrom}
            onChange={(event) => setEffectiveFrom(event.target.value)}
          />
        </Field>
      </FormGrid>
      <Field label="Notes" full hint="Optional.">
        <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      <div className="flex gap-2 mt-2">
        <button type="button" className="btn-primary !py-1 !px-2" disabled={saving} onClick={submit}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-secondary !py-1 !px-2" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
