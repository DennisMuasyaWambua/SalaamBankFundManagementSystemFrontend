"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { FormError, FormSuccess } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { ProfitReceivedHistory } from "@/components/investments/profit-received-history";
import { ProfitScheduleTable } from "@/components/investments/profit-schedule";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { accrueProfit, collectSukukCoupon, fetchSukukCouponSchedule } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { SukukCouponSchedule } from "@/lib/types";

/**
 * A sukuk's coupon calendar, with the same two steps every scheduled asset
 * class runs on: Accrue raises a coupon's income and the fee and tax payables
 * carved off it (no cash moves), Receive moves the coupon into custody cash
 * once the money has landed. A coupon cannot be received before it has been
 * accrued.
 */
export function SukukCouponScheduleButton({
  orderID,
  name,
  className = "btn-secondary !py-1 !px-2",
}: {
  orderID: string;
  name: string;
  className?: string;
}) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState<SukukCouponSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [accruing, setAccruing] = useState<string | null>(null);
  const [receiving, setReceiving] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchSukukCouponSchedule(orderID)
      .then((schedule) => {
        if (cancelled) return;
        setData(schedule);
        setError(null);
      })
      .catch((cause) => {
        if (cancelled) return;
        setError(cause instanceof ApiError ? cause.message : "The coupon schedule could not be read");
      });
    return () => {
      cancelled = true;
    };
    // orderID never changes under one button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reloadKey]);

  const currency = data?.currency || "USD";
  const canAct = can(PERMISSIONS.ordersCreate) && data?.status === "APPROVED";

  async function onAccrue(period: string) {
    setAccruing(period);
    setError(null);
    try {
      const result = await accrueProfit(orderID, period);
      setMessage(
        result.accrued > 0
          ? `${formatMoney(result.accrued, currency)} accrued for ${result.periods.join(", ")} — income raised, no cash moved.`
          : "Nothing new to accrue.",
      );
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The coupon could not be accrued");
      setMessage(null);
    } finally {
      setAccruing(null);
    }
  }

  async function onReceive(period: string, collectedOn: string) {
    setReceiving(period);
    setError(null);
    try {
      const result = await collectSukukCoupon(orderID, collectedOn);
      setMessage(`${formatMoney(result.collected, currency)} received for ${period} into custody cash.`);
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The coupon could not be received");
      setMessage(null);
    } finally {
      setReceiving(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setMessage(null);
          setError(null);
          setOpen(true);
        }}
      >
        Coupons
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="full"
        title={`Coupon schedule — ${name}`}
        description={
          data
            ? `${data.client_name || "Unassigned client"} · ${data.portfolio_name} · ${formatDate(
                data.placement_date,
              )} → ${formatDate(data.maturity_date)}`
            : "Coupon by coupon over the holding's own term."
        }
      >
        <FormError message={error} />
        <FormSuccess message={message} />
        {data ? (
          <Card title="Coupons">
            {data.profit_accrued_to_date !== undefined &&
            data.profit_accrued_to_date > data.profit_received_to_date ? (
              <p className="muted mt-0">
                Accrued {formatMoney(data.profit_accrued_to_date, currency)} · received{" "}
                {formatMoney(data.profit_received_to_date, currency)} — the difference is accrued
                income awaiting the custodian&apos;s payment.
              </p>
            ) : null}
            {data.profit_received_to_date > 0 ? <ProfitReceivedHistory orderID={orderID} /> : null}
            <ProfitScheduleTable
              months={data.coupons}
              total={data.total}
              money={(value) => formatMoney(value, currency)}
              terms={data.terms}
              clientLabel={data.client_name || "Client"}
              onAccrue={canAct ? onAccrue : undefined}
              accruingPeriod={accruing}
              onPush={canAct ? onReceive : undefined}
              pushingPeriod={receiving}
            />
          </Card>
        ) : error ? null : (
          <p className="muted">Working out the schedule…</p>
        )}
      </Modal>
    </>
  );
}
