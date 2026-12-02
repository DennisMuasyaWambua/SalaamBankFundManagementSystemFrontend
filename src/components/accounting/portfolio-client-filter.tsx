"use client";

import { useEffect, useState } from "react";
import { Field, Select } from "@/components/ui/form";
import { APP_ROUTES, BACKEND_ROUTES } from "@/lib/api/endpoints";
import { api } from "@/lib/api/http";
import type { ClientSummary, PortfolioSummary } from "@/lib/types";

/**
 * The "narrow to one client or one portfolio" pair every cash screen in
 * this segment offers, alongside its own date range — a transaction has
 * neither on a custody cash account's own leg, so the narrowing happens on
 * the Go side, which joins back to the transaction each leg belongs to. See
 * BuildCashAccountStatement / BuildCashControlAccount's own portfolio_id /
 * client_id parameters.
 *
 * Portfolio is only ever offered once a client is, since a lone portfolio
 * ID means nothing to a reader choosing from a dropdown the way the
 * client's own name does.
 */
export function PortfolioClientFilter({
  portfolioId,
  clientId,
  onChange,
}: {
  portfolioId: string;
  clientId: string;
  onChange: (next: { portfolioId: string; clientId: string }) => void;
}) {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[]>([]);

  useEffect(() => {
    api
      .get<ClientSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.clients.list))
      .then((rows) => setClients(rows ?? []))
      .catch(() => undefined);
    api
      .get<PortfolioSummary[]>(APP_ROUTES.proxy(BACKEND_ROUTES.portfolios.list))
      .then((rows) => setPortfolios(rows ?? []))
      .catch(() => undefined);
  }, []);

  const scopedPortfolios = clientId
    ? portfolios.filter((portfolio) => portfolio.client_id === clientId)
    : portfolios;

  return (
    <>
      <Field label="Client">
        <Select
          value={clientId}
          onChange={(event) => {
            const nextClientId = event.target.value;
            // A portfolio that belonged to the client just left behind
            // means nothing once they have, so it is cleared with them.
            const stillScoped =
              !nextClientId || portfolios.find((p) => p.id === portfolioId)?.client_id === nextClientId;
            onChange({ clientId: nextClientId, portfolioId: stillScoped ? portfolioId : "" });
          }}
        >
          <option value="">All clients</option>
          {clients.map((client) => (
            <option key={client.client_id} value={client.client_id}>
              {client.client_name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Portfolio">
        <Select
          value={portfolioId}
          onChange={(event) => onChange({ clientId, portfolioId: event.target.value })}
        >
          <option value="">All portfolios</option>
          {scopedPortfolios.map((portfolio) => (
            <option key={portfolio.id} value={portfolio.id}>
              {portfolio.name}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}
