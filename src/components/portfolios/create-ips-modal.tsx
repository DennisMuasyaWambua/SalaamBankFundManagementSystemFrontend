"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { upsertIPS } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { PortfolioSummary } from "@/lib/types";

/**
 * An IPS belongs to exactly one portfolio, so this writes limits onto the
 * chosen portfolio rather than creating a free-standing record.
 */
export function CreateIPSModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosWrite);

  const [open, setOpen] = useState(false);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[]>([]);
  const [portfolioID, setPortfolioID] = useState("");
  const [minCash, setMinCash] = useState("10");
  const [sukukMax, setSukukMax] = useState("50");
  const [propertyMax, setPropertyMax] = useState("25");
  const [reviewDate, setReviewDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .get<PortfolioSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.list))
      .then((rows) => {
        const list = rows ?? [];
        setPortfolios(list);
        if (list.length) setPortfolioID((current) => current || list[0].id);
      })
      .catch(() => setError("Could not load portfolios"));
  }, [open]);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.portfoliosWrite} permission`}
      >
        ＋ New IPS
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!portfolioID) return setError("Select the portfolio this mandate governs");

    setPending(true);
    try {
      await upsertIPS(portfolioID, {
        min_cash_pct: Number(minCash) || 0,
        sukuk_max_pct: Number(sukukMax) || 0,
        property_max_pct: Number(propertyMax) || 0,
        review_date: reviewDate || undefined,
      });
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save the mandate");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ New IPS
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Investment Policy Statement"
        description="Limits are stored against the portfolio and are what pre-trade checks measure orders against."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Saving…" : "Save mandate"}
            </button>
          </>
        }
      >
        {portfolios.length === 0 ? (
          <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
            No portfolios exist yet. A mandate always governs one portfolio.
          </p>
        ) : null}

        <FormGrid>
          <Field label="Portfolio" full>
            <Select value={portfolioID} onChange={(event) => setPortfolioID(event.target.value)}>
              {portfolios.length === 0 ? <option value="">No portfolios available</option> : null}
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name} — {portfolio.client_name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Minimum cash %">
            <Input
              inputMode="decimal"
              value={minCash}
              onChange={(event) => setMinCash(event.target.value)}
            />
          </Field>

          <Field label="Sukuk maximum %">
            <Input
              inputMode="decimal"
              value={sukukMax}
              onChange={(event) => setSukukMax(event.target.value)}
            />
          </Field>

          <Field label="Property maximum %">
            <Input
              inputMode="decimal"
              value={propertyMax}
              onChange={(event) => setPropertyMax(event.target.value)}
            />
          </Field>

          <Field label="Next review date">
            <Input
              type="date"
              value={reviewDate}
              onChange={(event) => setReviewDate(event.target.value)}
            />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
