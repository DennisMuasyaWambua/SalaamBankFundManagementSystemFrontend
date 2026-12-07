"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  AllocationBreakdown,
  buildClassColors,
} from "@/components/portfolios/allocation-breakdown";
import { Money } from "@/components/currency/currency-switcher";
import { GatePanel } from "@/components/portfolios/gate-panel";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { Pill, StatusPill, type PillTone } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { activatePortfolio, deletePortfolio, setPortfolioAutoProfit } from "@/lib/api/funds";
import { deleteOrder, liquidateOrder } from "@/lib/api/operations";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney, formatPercent, shortId } from "@/lib/format";
import type {
  AllocationSlice,
  Eligibility,
  FixedDepositOrder,
  PortfolioAllocationBreakdowns,
  PortfolioSummary,
} from "@/lib/types";
import { EditPortfolioButton } from "./edit-portfolio-modal";
import { RolloverButton } from "./rollover-modal";

const RATING_TONES: Record<string, PillTone> = {
  UNASSESSED: "grey",
  LOW: "green",
  MEDIUM: "amber",
  HIGH: "red",
  PROHIBITED: "red",
};

/** A portfolio may be activated from any state except these. */
const NOT_ACTIVATABLE = new Set(["ACTIVE", "CLOSED"]);

const todayISO = () => new Date().toISOString().slice(0, 10);

function buildFixedDepositColumns({
  canManage,
  canDelete,
  onRollover,
  onLiquidate,
  onRequestDelete,
}: {
  canManage: boolean;
  canDelete: boolean;
  onRollover: (row: FixedDepositOrder, message: string) => void;
  onLiquidate: (row: FixedDepositOrder) => void;
  onRequestDelete: (row: FixedDepositOrder) => void;
}): Column<FixedDepositOrder>[] {
  const columns: Column<FixedDepositOrder>[] = [
    { header: "Placement", cell: (row) => row.counterparty || row.instrument_id },
    {
      header: "Principal",
      cell: (row) => formatMoney(row.amount, row.currency || "USD"),
      align: "right",
    },
    { header: "Rate", cell: (row) => formatPercent(row.price_rate, 2), align: "right" },
    { header: "Placed", cell: (row) => formatDate(row.placement_date) },
    { header: "Maturity", cell: (row) => formatDate(row.maturity_date) },
    { header: "Status", cell: (row) => <StatusPill status={row.status} /> },
  ];
  if (canManage || canDelete) {
    columns.push({
      header: "",
      align: "right",
      cell: (row) => (
        <span className="flex gap-2 justify-end">
          {canManage && (row.status === "APPROVED" || row.status === "LIQUIDATED") ? (
            <>
              {/* Open even once money has posted against the placement —
                  the form itself greys out whatever has: see OrderCaptureModal
                  and services.UpdateOrder on the Go side. The instrument
                  label, custodian, maturity date, rationale and the class's
                  own detail fields are still correctable regardless, even
                  once the placement has been liquidated. */}
              <OrderCaptureModal
                label="Edit"
                mode="edit"
                orderID={row.id}
                className="btn-secondary !py-1 !px-2"
              />
              {row.status === "APPROVED" ? (
                <>
                  <RolloverButton order={row} onDone={(message) => onRollover(row, message)} />
                  <button
                    type="button"
                    className="btn-secondary !py-1 !px-2"
                    onClick={(event) => {
                      event.stopPropagation();
                      onLiquidate(row);
                    }}
                  >
                    Liquidate
                  </button>
                </>
              ) : null}
            </>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="btn-secondary !py-1 !px-2"
              title="Only a placement with nothing posted against it in the ledger, and no successor, can be deleted"
              onClick={(event) => {
                event.stopPropagation();
                onRequestDelete(row);
              }}
            >
              Delete
            </button>
          ) : null}
        </span>
      ),
    });
  }
  return columns;
}

export function PortfolioDetail({
  portfolio,
  breakdown,
  book,
  gate,
}: {
  portfolio: PortfolioSummary;
  breakdown: AllocationSlice[];
  /** Every portfolio's mix, for the book-wide asset class colouring. */
  book: PortfolioAllocationBreakdowns;
  /** Where the owning client stands against the gate activation must clear. */
  gate: Eligibility | null;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingOrder, setDeletingOrder] = useState<FixedDepositOrder | null>(null);
  const [deletingOrderBusy, setDeletingOrderBusy] = useState(false);
  const [liquidatingOrder, setLiquidatingOrder] = useState<FixedDepositOrder | null>(null);
  const [liquidatingOrderBusy, setLiquidatingOrderBusy] = useState(false);
  const [liquidationDate, setLiquidationDate] = useState(() => todayISO());

  function openLiquidate(row: FixedDepositOrder) {
    setLiquidationDate(todayISO());
    setLiquidatingOrder(row);
  }

  const status = portfolio.status ?? "DRAFT";
  const canActivate = can(PERMISSIONS.portfoliosActivate) && !NOT_ACTIVATABLE.has(status);
  const canDelete = can(PERMISSIONS.portfoliosWrite);
  const canDeleteOrder = can(PERMISSIONS.ordersApprove);
  const canManageOrder = can(PERMISSIONS.ordersCreate);
  // Only worth showing the gate where activation is still ahead of it.
  const activatable = !NOT_ACTIVATABLE.has(status);

  async function onActivate() {
    setError(null);
    setActivating(true);
    try {
      const result = await activatePortfolio(portfolio.id);
      setMessage(`${result.name} is now active.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The portfolio could not be activated");
      setMessage(null);
    } finally {
      setActivating(false);
    }
  }

  const [autoProfitBusy, setAutoProfitBusy] = useState(false);
  const autoProfitEnabled = portfolio.auto_profit_enabled ?? true;

  async function onToggleAutoProfit() {
    setError(null);
    setAutoProfitBusy(true);
    try {
      await setPortfolioAutoProfit(portfolio.id, !autoProfitEnabled);
      setMessage(
        autoProfitEnabled
          ? "Automatic accrual and reception paused for this portfolio — step its placements through by hand with Accrue and Receive."
          : "Automatic accrual and reception resumed for this portfolio.",
      );
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The setting could not be changed");
    } finally {
      setAutoProfitBusy(false);
    }
  }

  async function onDelete() {
    setError(null);
    setDeleting(true);
    try {
      await deletePortfolio(portfolio.id);
      // The record is gone, so there is nothing left on this screen to return
      // to: the register is where the reader belongs.
      router.push("/portfolios");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The portfolio could not be deleted");
      setConfirmingDelete(false);
      setDeleting(false);
    }
  }

  async function onDeleteOrder() {
    if (!deletingOrder) return;
    setError(null);
    setDeletingOrderBusy(true);
    try {
      await deleteOrder(deletingOrder.id);
      setMessage(`${deletingOrder.counterparty || deletingOrder.instrument_id} removed.`);
      setDeletingOrder(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The placement could not be deleted");
    } finally {
      setDeletingOrderBusy(false);
    }
  }

  function onOrderRolledOver(_row: FixedDepositOrder, text: string) {
    setMessage(text);
    setError(null);
    router.refresh();
  }

  async function onLiquidateOrder() {
    if (!liquidatingOrder) return;
    setError(null);
    setLiquidatingOrderBusy(true);
    try {
      await liquidateOrder(liquidatingOrder.id, liquidationDate);
      const dated = liquidationDate && liquidationDate !== todayISO() ? `, effective ${formatDate(liquidationDate)}` : "";
      setMessage(
        `${liquidatingOrder.counterparty || liquidatingOrder.instrument_id} liquidated — ${formatMoney(liquidatingOrder.amount, liquidatingOrder.currency || "USD")} freed to cash${dated}.`,
      );
      setLiquidatingOrder(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The placement could not be liquidated");
    } finally {
      setLiquidatingOrderBusy(false);
    }
  }

  return (
    <>
      <Grid cols={6}>
        <KpiCard label="Status" value={<StatusPill status={status} />} />
        <KpiCard label="AUM" value={<Money kes={portfolio.aum} />} />
        <KpiCard label="Cash balance" value={<Money kes={portfolio.cash_balance} />} />
        <KpiCard
          label="Placed"
          value={formatMoney(portfolio.placement_amount ?? 0, portfolio.currency || "USD")}
        />
        <KpiCard
          label="Risk at opening"
          value={
            <Pill tone={RATING_TONES[portfolio.overall_risk_at_creation ?? ""] ?? "grey"}>
              {portfolio.overall_risk_at_creation || "—"}
            </Pill>
          }
        />
      </Grid>

      <FormError message={error} />
      <FormSuccess message={message} />

      <Card
        className="mt-3.5"
        title="Portfolio"
        action={
          <span className="flex gap-2 items-center">
            {canDelete ? (
              <EditPortfolioButton
                portfolio={portfolio}
                onSaved={(text) => {
                  setMessage(text);
                  setError(null);
                  router.refresh();
                }}
              />
            ) : null}
            {canDelete ? (
              <button
                type="button"
                className="btn-danger"
                onClick={() => setConfirmingDelete(true)}
                title="Only a portfolio with no orders, postings or balance can be deleted"
              >
                Delete
              </button>
            ) : null}
            {canActivate ? (
              <button type="button" className="btn-primary" onClick={onActivate} disabled={activating}>
                {activating ? "Activating…" : "Activate portfolio"}
              </button>
            ) : null}
            {canDelete ? (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void onToggleAutoProfit()}
                disabled={autoProfitBusy}
                title={
                  autoProfitEnabled
                    ? "Pause the daily monitor for this portfolio's own placements — the usual move right after a cutover, so they can be stepped through by hand"
                    : "Resume the daily monitor for this portfolio's own placements"
                }
              >
                {autoProfitBusy
                  ? "Saving…"
                  : autoProfitEnabled
                    ? "Pause auto accrual/reception"
                    : "Resume auto accrual/reception"}
              </button>
            ) : null}
          </span>
        }
      >
        <Grid cols={2}>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[12px] content-start">
            <Detail label="Client" value={portfolio.client_name || shortId(portfolio.client_id)} />
            <Detail label="Manager" value={portfolio.manager_name || "—"} />
            <Detail label="Mandate" value={portfolio.mandate_type || "—"} />
            <Detail label="Custodian" value={portfolio.custodian || "—"} />
            <Detail label="Currency" value={portfolio.currency || "USD"} />
            <Detail
              label="Auto accrual/reception"
              value={
                autoProfitEnabled ? (
                  <Pill tone="green">On</Pill>
                ) : (
                  <Pill tone="amber">Paused — step by hand</Pill>
                )
              }
            />
            <Detail
              label="Allocation"
              value={
                portfolio.current_allocation_version
                  ? `v${portfolio.current_allocation_version}`
                  : "Not set"
              }
            />
            {portfolio.is_legacy ? (
              <Detail
                label="Historical"
                value={portfolio.legacy_reference || "Captured as it stands"}
              />
            ) : null}
            <Detail
              label={portfolio.is_legacy ? "Captured on" : "Created"}
              value={formatDate(portfolio.created_at)}
            />
            {portfolio.activated_at ? (
              <Detail label="Activated" value={formatDate(portfolio.activated_at)} />
            ) : null}
          </dl>

          <div>
            <div className="label mb-2">Asset class mix</div>
            <AllocationBreakdown
              slices={breakdown}
              aum={portfolio.aum}
              colors={buildClassColors(book)}
            />
          </div>
        </Grid>
      </Card>

      {portfolio.fixed_deposit_orders?.length ? (
        <Card
          className="mt-3.5"
          title="Fixed deposit placements"
          action={<span className="muted text-[11px]">Gross profit for the current month</span>}
        >
          <DataTable
            columns={buildFixedDepositColumns({
              canManage: canManageOrder,
              canDelete: canDeleteOrder,
              onRollover: onOrderRolledOver,
              onLiquidate: openLiquidate,
              onRequestDelete: setDeletingOrder,
            })}
            rows={portfolio.fixed_deposit_orders}
            rowKey={(row) => row.id}
          />
        </Card>
      ) : null}

      {activatable ? (
        <Card className="mt-3.5" title="Client file, for reference">
          <p className="muted mt-0 mb-0">
            Shown for information only — activation no longer waits on any of these rows clearing.
          </p>
          <GatePanel eligibility={gate} />
          <Link className="btn-secondary no-underline inline-block mt-3" href={`/clients/${portfolio.client_id}`}>
            Open the client&apos;s file
          </Link>
        </Card>
      ) : null}

      {confirmingDelete ? (
        <Modal
          open
          onClose={() => setConfirmingDelete(false)}
          title={`Delete ${portfolio.name}?`}
          description="For a portfolio raised in error. One that carries an order, a posting, a place in a fund or a balance is refused — that one is closed instead, so its record survives."
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
              <button type="button" className="btn-danger" onClick={onDelete} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete this portfolio"}
              </button>
            </>
          }
        >
          <p className="m-0">
            This removes the portfolio, its mandate, the people assigned to it and any allocation
            drafted against it. It cannot be undone.
          </p>
        </Modal>
      ) : null}

      {deletingOrder ? (
        <Modal
          open
          onClose={() => setDeletingOrder(null)}
          title={`Delete ${deletingOrder.counterparty || deletingOrder.instrument_id}?`}
          description="For a placement raised in error. One with money already posted against it in the ledger is refused — that one is rejected instead, so the record survives."
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setDeletingOrder(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={onDeleteOrder}
                disabled={deletingOrderBusy}
              >
                {deletingOrderBusy ? "Deleting…" : "Delete this placement"}
              </button>
            </>
          }
        >
          <p className="m-0">This removes the placement and its paperwork. It cannot be undone.</p>
        </Modal>
      ) : null}

      {liquidatingOrder ? (
        <Modal
          open
          onClose={() => setLiquidatingOrder(null)}
          title={`Liquidate ${liquidatingOrder.counterparty || liquidatingOrder.instrument_id}?`}
          description="Cashes out this placement before or at maturity. What it held joins the portfolio's cash rather than staying invested."
          footer={
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setLiquidatingOrder(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={onLiquidateOrder}
                disabled={liquidatingOrderBusy}
              >
                {liquidatingOrderBusy ? "Liquidating…" : "Liquidate this placement"}
              </button>
            </>
          }
        >
          <p className="m-0">
            {formatMoney(liquidatingOrder.amount, liquidatingOrder.currency || "USD")} will be freed
            to cash. This cannot be undone — a liquidated placement is not reopened, only rolled over
            or raised afresh.
          </p>
          <Field
            label="Effective date"
            hint="Defaults to today — how much profit has accrued is worked out as of this date."
          >
            <Input
              type="date"
              value={liquidationDate}
              onChange={(event) => setLiquidationDate(event.target.value)}
            />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="muted">{label}</dt>
      <dd className="m-0">{value}</dd>
    </>
  );
}
