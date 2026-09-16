"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { APP_ROUTES, BACKEND_ROUTES, PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError, api } from "@/lib/api/http";
import { createPortfolio, listCustodians } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { ClientSummary, Custodian } from "@/lib/types";

const MANDATES = ["Balanced Shariah", "Income", "Real Estate", "Growth", "Capital Preservation"];

export function CreatePortfolioModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.portfoliosWrite);

  const [open, setOpen] = useState(false);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [custodians, setCustodians] = useState<Custodian[]>([]);
  const [clientID, setClientID] = useState("");
  const [name, setName] = useState("");
  const [mandate, setMandate] = useState(MANDATES[0]);
  const [custodianID, setCustodianID] = useState("");
  const [aum, setAum] = useState("");
  const [cash, setCash] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => {
        const list = rows ?? [];
        setClients(list);
        if (list.length) setClientID((current) => current || list[0].client_id);
      })
      .catch(() => setError("Could not load clients"));
    // Only active custodians can take a new portfolio; the register decides.
    listCustodians()
      .then((rows) => setCustodians((rows ?? []).filter((custodian) => custodian.active)))
      .catch(() => setError("Could not load the custodian register"));
  }, [open]);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.portfoliosWrite} permission`}
      >
        ＋ Create Portfolio
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!clientID) return setError("Select the owning client");
    if (!name.trim()) return setError("Enter a portfolio name");

    setPending(true);
    try {
      await createPortfolio({
        client_id: clientID,
        name: name.trim(),
        mandate_type: mandate,
        custodian_id: custodianID || undefined,
        aum: Number(aum.replace(/,/g, "")) || 0,
        cash_balance: Number(cash.replace(/,/g, "")) || 0,
      });
      setOpen(false);
      setName("");
      setAum("");
      setCash("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create the portfolio");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Create Portfolio
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create Portfolio"
        description="A portfolio links a client mandate to a custodian and its investment limits."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Creating…" : "Create portfolio"}
            </button>
          </>
        }
      >
        {clients.length === 0 ? (
          <p className="text-[11px] text-warn bg-[#fff1d8] border border-[#f0dcb4] rounded-md px-3 py-2 mb-3">
            No clients exist yet. Onboard a client first — a portfolio always belongs to one.
          </p>
        ) : null}

        <FormGrid>
          <Field label="Client" full>
            <Select value={clientID} onChange={(event) => setClientID(event.target.value)}>
              {clients.length === 0 ? <option value="">No clients available</option> : null}
              {clients.map((client) => (
                <option key={client.client_id} value={client.client_id}>
                  {client.client_name} ({client.client_type})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Portfolio name" full>
            <Input
              placeholder="e.g. ABC Shariah Pension"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <Field label="Mandate type">
            <Select value={mandate} onChange={(event) => setMandate(event.target.value)}>
              {MANDATES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </Select>
          </Field>

          <Field
            label="Custodian"
            hint={
              custodians.length === 0
                ? "No custodians in the register yet — add one under Custodians on this page."
                : undefined
            }
          >
            <Select value={custodianID} onChange={(event) => setCustodianID(event.target.value)}>
              <option value="">No custodian</option>
              {custodians.map((custodian) => (
                <option key={custodian.id} value={custodian.id}>
                  {custodian.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Opening AUM (KSh)">
            <Input
              inputMode="numeric"
              placeholder="620000000"
              value={aum}
              onChange={(event) => setAum(event.target.value)}
            />
          </Field>

          <Field label="Cash balance (KSh)">
            <Input
              inputMode="numeric"
              placeholder="62000000"
              value={cash}
              onChange={(event) => setCash(event.target.value)}
            />
          </Field>
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
