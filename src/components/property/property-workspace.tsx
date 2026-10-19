"use client";

import { Fragment, useState, type ReactNode } from "react";
import { Pill, StatusPill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { APP_ROUTES, BACKEND_ROUTES } from "@/lib/api/endpoints";
import { formatDate, formatKsh, formatPercent } from "@/lib/format";
import type {
  LeaseRow,
  PropertyDocumentRow,
  PropertyExpenseRow,
  PropertyRow,
  RentInvoiceRow,
  TenantRow,
  ValuationRow,
} from "@/lib/types";
import {
  AddDocumentAction,
  AddExpenseAction,
  AddLeaseAction,
  AddPropertyAction,
  AddTenantAction,
  AddValuationAction,
  CreateRentInvoiceAction,
  RecordRentPaymentAction,
  frequencyLabel,
} from "./property-actions";
import { RentScheduleCell } from "./rent-schedule";

/**
 * The property module's one card: the lifecycle strip, the tabs it drives,
 * the actions each stage offers, and the register for the stage. Every
 * figure comes from the server page; a saved form refreshes the page, so
 * nothing here keeps a copy of the data.
 */

export interface PropertyData {
  properties: PropertyRow[];
  tenants: TenantRow[];
  leases: LeaseRow[];
  documents: PropertyDocumentRow[];
  invoices: RentInvoiceRow[];
  expenses: PropertyExpenseRow[];
  valuations: ValuationRow[];
}

type StageKey =
  | "Properties"
  | "Tenants & Leases"
  | "Documents"
  | "Rent Collection"
  | "Expenses"
  | "Valuations";

const STAGES: Array<{ key: StageKey; blurb: string; info: string; next: string }> = [
  {
    key: "Properties",
    blurb: "Asset register & performance",
    info: "Property register, occupancy, rent performance and next valuation.",
    next: "Add Property",
  },
  {
    key: "Tenants & Leases",
    blurb: "Occupancy and contracts",
    info: "Tenants, lease dates, annual rent and the rent each bill carries.",
    next: "Add Lease",
  },
  {
    key: "Documents",
    blurb: "Property records & evidence",
    info: "Property documents, versions, expiry dates and status.",
    next: "Add Document",
  },
  {
    key: "Rent Collection",
    blurb: "Invoices, receipts & arrears",
    info: "Rent invoices, payments received and outstanding balances.",
    next: "Create Rent Invoice",
  },
  {
    key: "Expenses",
    blurb: "Operating costs",
    info: "Property operating costs entered as bills, and what remains unpaid.",
    next: "Add Expense",
  },
  {
    key: "Valuations",
    blurb: "Valuation history & NAV",
    info: "Valuation history, changes in value and next valuation date.",
    next: "Add Valuation",
  },
];

/** A row the reader has clicked, shown beneath the table as the prototype does. */
interface Selection {
  stage: StageKey;
  key: string;
  fields: Array<[string, ReactNode]>;
}

export function PropertyWorkspace({ data }: { data: PropertyData }) {
  const [stageKey, setStageKey] = useState<StageKey>("Properties");
  const [selection, setSelection] = useState<Selection | null>(null);

  const stage = STAGES.find((item) => item.key === stageKey) ?? STAGES[0];

  function choose(next: StageKey) {
    setStageKey(next);
    setSelection(null);
  }

  return (
    <>
      <div className="lifecycle-nav">
        <div className="lifecycle-title">
          <div>
            <b>Property lifecycle</b>
            <span>Select a stage below to move through the process without leaving this module.</span>
          </div>
          <div className="lifecycle-current">{stage.key}</div>
        </div>
        <div className="lifecycle-steps">
          {STAGES.map((item, index) => (
            <Fragment key={item.key}>
              {index > 0 ? <i className="lifecycle-arrow">›</i> : null}
              <button
                type="button"
                className="lifecycle-step"
                data-active={item.key === stage.key}
                onClick={() => choose(item.key)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <b>{item.key}</b>
                <small>{item.blurb}</small>
              </button>
            </Fragment>
          ))}
        </div>
      </div>

      <div className="flex gap-1 border-b border-line mb-4 overflow-x-auto" role="tablist">
        {STAGES.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === stage.key}
            className="tab-btn whitespace-nowrap"
            data-active={item.key === stage.key}
            onClick={() => choose(item.key)}
          >
            {item.key}
          </button>
        ))}
      </div>

      <div className="context-actions">
        <span className="stage-help">Next action: {stage.next}</span>
        <StageActions stage={stage.key} data={data} />
      </div>

      <div className="section-tab-info">
        <b>{stage.key}</b>
        <span>{stage.info}</span>
      </div>

      {stage.key === "Rent Collection" ? (
        <div className="workflow-banner">
          <b>Rent workflow:</b> Lease → Generate invoice → Record payment → Reconcile outstanding
          balance → Post to income/cash.
        </div>
      ) : null}

      <StageTable
        stage={stage.key}
        data={data}
        selectedKey={selection?.stage === stage.key ? selection.key : null}
        onSelect={(key, fields) => setSelection({ stage: stage.key, key, fields })}
      />

      {selection && selection.stage === stage.key ? (
        <div className="selection-detail">
          <div>
            <b>Selected record</b>
            <span>Use the lifecycle stages above to continue processing this record.</span>
          </div>
          <div className="selection-values">
            {selection.fields.slice(0, 6).map(([label, value]) => (
              <span key={label}>
                <small>{label}</small>
                <b>{value}</b>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function StageActions({ stage, data }: { stage: StageKey; data: PropertyData }) {
  switch (stage) {
    case "Properties":
      return <AddPropertyAction />;
    case "Tenants & Leases":
      return (
        <>
          <AddTenantAction />
          <AddLeaseAction properties={data.properties} tenants={data.tenants} variant="primary" />
        </>
      );
    case "Documents":
      return <AddDocumentAction properties={data.properties} />;
    case "Rent Collection":
      return (
        <>
          <CreateRentInvoiceAction leases={data.leases} />
          <RecordRentPaymentAction invoices={data.invoices} />
        </>
      );
    case "Expenses":
      return <AddExpenseAction properties={data.properties} />;
    case "Valuations":
      return <AddValuationAction properties={data.properties} />;
  }
}

/* ---- Tables ----
   Each stage's columns, laid out as the prototype names them. A click on a
   row hands its cells back so the detail panel can show them. */

function fieldsOf<T>(columns: Column<T>[], row: T): Array<[string, ReactNode]> {
  return columns.map((column) => [column.header, column.cell(row)]);
}

const propertyColumns: Column<PropertyRow>[] = [
  { header: "Property", cell: (row) => <b>{row.name}</b> },
  { header: "Location", cell: (row) => row.location || "—" },
  { header: "Acquisition", cell: (row) => formatKsh(row.acquisition_value), align: "right" },
  { header: "Current Value", cell: (row) => formatKsh(row.current_value), align: "right" },
  {
    header: "Occupancy",
    cell: (row) => (
      <span title={row.tenants.join(", ")}>
        {row.occupancy_pct === null ? (
          <span className="muted">Capture lettable area</span>
        ) : (
          <>
            <Pill tone={row.occupancy_pct >= 100 ? "green" : row.occupancy_pct > 0 ? "amber" : "grey"}>
              {formatPercent(row.occupancy_pct, 0)}
            </Pill>{" "}
            <span className="muted">{row.vacant_area_sqft.toLocaleString()} sqft vacant</span>
          </>
        )}
      </span>
    ),
  },
  { header: "Rent YTD", cell: (row) => formatKsh(row.rent_ytd), align: "right" },
  { header: "Next Valuation", cell: (row) => formatDate(row.next_valuation) },
];

const leaseColumns: Column<LeaseRow>[] = [
  { header: "Tenant", cell: (row) => <b>{row.tenant_name}</b> },
  { header: "Property", cell: (row) => row.property_name },
  { header: "Lease Start", cell: (row) => formatDate(row.start_date) },
  { header: "Lease End", cell: (row) => formatDate(row.end_date) },
  { header: "Annual Rent", cell: (row) => formatKsh(row.annual_rent), align: "right" },
  { header: "Frequency", cell: (row) => frequencyLabel(row.frequency) },
  { header: "Rent / Bill", cell: (row) => formatKsh(row.rent_per_period), align: "right" },
  {
    header: "Status",
    cell: (row) => (
      <span>
        <StatusPill status={row.status} />
        {row.warning ? (
          <span title={row.warning}>
            <Pill tone="red">Exceeds vacant area</Pill>
          </span>
        ) : null}
      </span>
    ),
  },
  // A lease captured with its area and rate opens the schedule it bills on:
  // the quarterly invoices it escalates through over its whole term, and
  // how the rent in each divides. One captured on a flat annual rent has no
  // schedule to run, and says so rather than opening an empty table.
  {
    header: "",
    align: "right",
    cell: (row) => <RentScheduleCell lease={row} />,
  },
];

const tenantColumns: Column<TenantRow>[] = [
  { header: "Tenant", cell: (row) => <b>{row.name}</b> },
  { header: "Contact", cell: (row) => row.contact_name || "—" },
  { header: "Email", cell: (row) => row.contact_email || "—" },
  { header: "Phone", cell: (row) => row.contact_phone || "—" },
  { header: "Leases", cell: (row) => row.leases, align: "right" },
  {
    header: "Status",
    cell: (row) =>
      row.active_leases > 0 ? <Pill tone="green">Under lease</Pill> : <Pill tone="grey">On file</Pill>,
  },
];

const documentColumns: Column<PropertyDocumentRow>[] = [
  { header: "Property", cell: (row) => row.property_name || "—" },
  { header: "Document Type", cell: (row) => <Pill tone="blue">{row.category}</Pill> },
  {
    header: "Document",
    cell: (row) => (
      <a
        className="font-semibold no-underline hover:underline"
        href={APP_ROUTES.proxy(BACKEND_ROUTES.property.propertyDocumentDownload(row.owner_id, row.id))}
        title={row.description ? `${row.description} · SHA-256 ${row.sha256}` : `SHA-256 ${row.sha256}`}
      >
        {row.file_name}
      </a>
    ),
  },
  { header: "Version", cell: (row) => row.version || "—" },
  { header: "Uploaded", cell: (row) => `${formatDate(row.created_at)} · ${row.uploaded_by_name}` },
  { header: "Expiry", cell: (row) => formatDate(row.expires_at) },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

const invoiceColumns: Column<RentInvoiceRow>[] = [
  { header: "Invoice", cell: (row) => <b>{row.number}</b> },
  { header: "Period", cell: (row) => row.period || "—" },
  { header: "Tenant", cell: (row) => row.tenant_name },
  { header: "Property", cell: (row) => row.property_name || "—" },
  { header: "Rent Billed", cell: (row) => formatKsh(row.amount), align: "right" },
  { header: "Collected", cell: (row) => formatKsh(row.paid), align: "right" },
  { header: "Outstanding", cell: (row) => formatKsh(row.outstanding), align: "right" },
  {
    header: "Status",
    cell: (row) => (row.overdue ? <Pill tone="red">Overdue</Pill> : <StatusPill status={row.status} />),
  },
];

const expenseColumns: Column<PropertyExpenseRow>[] = [
  { header: "Date", cell: (row) => formatDate(row.issue_date) },
  { header: "Property", cell: (row) => row.property_name || "—" },
  { header: "Category", cell: (row) => row.category || "—" },
  {
    header: "Description",
    cell: (row) => (
      <span>
        <span className="block">{row.description || row.number}</span>
        <span className="muted block">{row.supplier}</span>
      </span>
    ),
  },
  { header: "Amount", cell: (row) => formatKsh(row.amount), align: "right" },
  { header: "Outstanding", cell: (row) => formatKsh(row.outstanding), align: "right" },
  { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
];

const valuationColumns: Column<ValuationRow>[] = [
  { header: "Property", cell: (row) => <b>{row.property_name}</b> },
  { header: "Valuation Date", cell: (row) => formatDate(row.valuation_date) },
  { header: "Valuer", cell: (row) => row.valuer || "—" },
  { header: "Previous Value", cell: (row) => formatKsh(row.previous_value), align: "right" },
  { header: "Current Value", cell: (row) => formatKsh(row.current_value), align: "right" },
  {
    header: "Variance",
    cell: (row) =>
      row.variance_percent === null ? (
        <span className="muted">First valuation</span>
      ) : (
        <span className={row.variance_percent >= 0 ? "text-positive" : "text-negative"}>
          {row.variance_percent >= 0 ? "+" : ""}
          {formatPercent(row.variance_percent)}
        </span>
      ),
    align: "right",
  },
  { header: "Next Valuation", cell: (row) => formatDate(row.next_valuation) },
];

function StageTable({
  stage,
  data,
  selectedKey,
  onSelect,
}: {
  stage: StageKey;
  data: PropertyData;
  selectedKey: string | null;
  onSelect: (key: string, fields: Array<[string, ReactNode]>) => void;
}) {
  switch (stage) {
    case "Properties":
      return (
        <DataTable
          columns={propertyColumns}
          rows={data.properties}
          rowKey={(row) => row.id}
          selectedKey={selectedKey}
          onRowClick={(row) => onSelect(row.id, fieldsOf(propertyColumns, row))}
          empty="No properties on the register yet. Use Add Property to enter the first."
        />
      );
    case "Tenants & Leases":
      return (
        <>
          <DataTable
            columns={leaseColumns}
            rows={data.leases}
            rowKey={(row) => row.id}
            selectedKey={selectedKey}
            onRowClick={(row) => onSelect(row.id, fieldsOf(leaseColumns, row))}
            empty="No leases yet. Add a tenant, then link it to a property with Add Lease."
          />
          <h4 className="mt-5 mb-2 text-[12px] font-semibold text-muted uppercase tracking-wide">
            Tenant register
          </h4>
          <DataTable
            columns={tenantColumns}
            rows={data.tenants}
            rowKey={(row) => `tenant-${row.id}`}
            selectedKey={selectedKey}
            onRowClick={(row) => onSelect(`tenant-${row.id}`, fieldsOf(tenantColumns, row))}
            empty="No tenants on file yet."
          />
        </>
      );
    case "Documents":
      return (
        <DataTable
          columns={documentColumns}
          rows={data.documents}
          rowKey={(row) => row.id}
          selectedKey={selectedKey}
          onRowClick={(row) => onSelect(row.id, fieldsOf(documentColumns, row))}
          empty="Nothing filed yet. Use Add Document to upload a title deed, lease or valuation report."
        />
      );
    case "Rent Collection":
      return (
        <DataTable
          columns={invoiceColumns}
          rows={data.invoices}
          rowKey={(row) => row.id}
          selectedKey={selectedKey}
          onRowClick={(row) => onSelect(row.id, fieldsOf(invoiceColumns, row))}
          empty="No rent invoices yet. Create one from a lease; payments are then recorded against it."
        />
      );
    case "Expenses":
      return (
        <DataTable
          columns={expenseColumns}
          rows={data.expenses}
          rowKey={(row) => row.id}
          selectedKey={selectedKey}
          onRowClick={(row) => onSelect(row.id, fieldsOf(expenseColumns, row))}
          empty="No property costs entered yet."
        />
      );
    case "Valuations":
      return (
        <DataTable
          columns={valuationColumns}
          rows={data.valuations}
          rowKey={(row) => row.id}
          selectedKey={selectedKey}
          onRowClick={(row) => onSelect(row.id, fieldsOf(valuationColumns, row))}
          empty="No valuations recorded yet. Each one moves the property's current value."
        />
      );
  }
}
