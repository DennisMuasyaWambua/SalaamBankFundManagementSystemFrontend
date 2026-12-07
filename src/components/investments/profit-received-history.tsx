"use client";

import { useEffect, useState } from "react";
import { FormError, FormSuccess, Input } from "@/components/ui/form";
import { correctProfitReceivedDate } from "@/lib/api/accounting";
import { ApiError } from "@/lib/api/http";
import { fetchProfitReceivedTransactions } from "@/lib/api/operations";
import { dateOnly, formatDate, formatMoney } from "@/lib/format";
import type { ProfitReceivedTransaction } from "@/lib/types";

/** Today as YYYY-MM-DD — the cap on a redated receipt, same as everywhere
 *  else a receipt date is picked. */
function today(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/**
 * Every profit receipt already posted against one order, each with its own
 * date editable in place.
 *
 * Deliberately open to anyone who can see this schedule at all — not gated
 * by Finance's own posting permission the way the accounting module's
 * general transaction-correction screen is. Only the date ever moves here;
 * the amount and accounts behind a receipt still only change through that
 * Finance-gated screen. See CorrectProfitReceivedDate on the Go side for
 * why this one narrow action carries no RBAC check at all.
 */
export function ProfitReceivedHistory({ orderID }: { orderID: string }) {
  const [rows, setRows] = useState<ProfitReceivedTransaction[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editingID, setEditingID] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchProfitReceivedTransactions(orderID)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof ApiError ? cause.message : "The receipts could not be read");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orderID, open, reloadKey]);

  async function save(transactionID: string) {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await correctProfitReceivedDate(transactionID, draftDate);
      setMessage(`Dated ${formatDate(draftDate)}.`);
      setEditingID(null);
      setReloadKey((key) => key + 1);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The date could not be changed");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <p className="muted">
        <button
          type="button"
          className="underline decoration-dotted underline-offset-4"
          onClick={() => setOpen(true)}
        >
          Review or correct a receipt&rsquo;s own date
        </button>
      </p>
    );
  }

  return (
    <div className="mt-2 mb-3">
      <p className="muted mt-0">
        Every receipt posted against this placement. Only the date moves here — the amount and
        accounts behind a receipt still need Finance&rsquo;s own correction screen.{" "}
        <button
          type="button"
          className="underline decoration-dotted underline-offset-4"
          onClick={() => setOpen(false)}
        >
          Hide
        </button>
      </p>
      <FormError message={error} />
      <FormSuccess message={message} />
      {rows === null ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">Nothing received yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Date received</th>
                <th className="text-right">Amount</th>
                <th>Narration</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const editing = editingID === row.id;
                return (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap">
                      {editing ? (
                        <Input
                          type="date"
                          aria-label="Date received"
                          className="!py-1 !px-1.5 !w-[8.5rem]"
                          value={draftDate}
                          max={today()}
                          onChange={(event) => setDraftDate(event.target.value)}
                        />
                      ) : (
                        formatDate(row.txn_date)
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                    <td className="muted text-sm">{row.narration}</td>
                    <td className="whitespace-nowrap">
                      {editing ? (
                        <span className="inline-flex gap-1.5">
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2"
                            disabled={saving || !draftDate}
                            onClick={() => void save(row.id)}
                          >
                            {saving ? "Saving…" : "Save"}
                          </button>
                          <button
                            type="button"
                            className="btn-secondary !py-1 !px-2"
                            disabled={saving}
                            onClick={() => setEditingID(null)}
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn-secondary !py-1 !px-2"
                          onClick={() => {
                            setEditingID(row.id);
                            setDraftDate(dateOnly(row.txn_date));
                          }}
                        >
                          Edit date
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
