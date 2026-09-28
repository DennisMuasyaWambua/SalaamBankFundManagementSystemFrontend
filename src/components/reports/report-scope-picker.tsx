"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface ClientOption {
  client_id: string;
  name: string;
}

interface ReportScopePickerProps {
  /** e.g. "/reports/portfolios" — the picker appends ?client=<id> when scoped. */
  basePath: string;
  label: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Best-effort display name from whatever shape the clients endpoint returns. */
function displayName(c: Record<string, unknown>): string {
  const direct =
    text(c.name) ||
    text(c.full_name) ||
    text(c.display_name) ||
    text(c.legal_name) ||
    text(c.company_name) ||
    text(c.client_name) ||
    text(c.organization_name) ||
    text(c.entity_name);
  if (direct) return direct;
  return [text(c.first_name), text(c.middle_name), text(c.last_name)].filter(Boolean).join(" ");
}

/** Accepts a bare array or a common wrapper such as { data: [...] }. */
function extractList(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data;
  const wrapper = data as Record<string, unknown> | null;
  for (const key of ["data", "clients", "items", "results"]) {
    if (wrapper && Array.isArray(wrapper[key])) return wrapper[key] as Record<string, unknown>[];
  }
  throw new Error("Unexpected /api/proxy/clients response shape");
}

export function ReportScopePicker({ basePath, label }: ReportScopePickerProps) {
  const [scope, setScope] = useState<"general" | "client">("general");
  const [clients, setClients] = useState<ClientOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ClientOption | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  function loadClients() {
    setLoading(true);
    setError(null);
    fetch("/api/proxy/clients")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: unknown) => {
        const list = extractList(data);

        // Diagnostic: shows the real field names so the mapping can be fixed exactly.
        if (list.length > 0) {
          console.info("ReportScopePicker: first client record keys →", Object.keys(list[0]));
        } else {
          console.info("ReportScopePicker: clients endpoint returned an empty list");
        }

        const options: ClientOption[] = list
          .map((c) => {
            const id = text(c.client_id) || text(c.id);
            return { client_id: id, name: displayName(c) || id };
          })
          .filter((c) => c.client_id);

        setClients(options);
      })
      .catch((err) => {
        console.error("ReportScopePicker: failed to load clients", err);
        setClients(null);
        setError("Couldn't load clients.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (scope !== "client" || clients !== null || error) return;
    loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, clients, error]);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const needle = query.trim().toLowerCase();
  const filtered =
    clients?.filter((c) => !needle || c.name.toLowerCase().includes(needle)).slice(0, 8) ?? [];

  const href =
    scope === "client" && selected
      ? `${basePath}?client=${encodeURIComponent(selected.client_id)}`
      : basePath;
  const disabled = scope === "client" && !selected;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1 rounded-md border border-line bg-bg p-0.5 text-[11px]">
        <button
          type="button"
          onClick={() => {
            setScope("general");
            setSelected(null);
            setQuery("");
            setOpen(false);
          }}
          className={`flex-1 rounded px-2 py-1 ${scope === "general" ? "bg-white font-medium shadow-sm" : "text-gray-500"}`}
        >
          General
        </button>
        <button
          type="button"
          onClick={() => setScope("client")}
          className={`flex-1 rounded px-2 py-1 ${scope === "client" ? "bg-white font-medium shadow-sm" : "text-gray-500"}`}
        >
          By client
        </button>
      </div>

      {scope === "client" ? (
        <div className="relative" ref={boxRef}>
          <input
            value={selected ? selected.name : query}
            onChange={(event) => {
              setSelected(null);
              setQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search client…"
            className="w-full rounded-md border border-line bg-white px-2 py-1.5 text-[12px]"
          />
          {open && !selected ? (
            <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-40 overflow-auto rounded-md border border-line bg-white shadow-lg">
              {loading ? (
                <li className="px-2 py-1.5 text-[12px] text-gray-400">Loading…</li>
              ) : error ? (
                <li className="flex items-center justify-between gap-2 px-2 py-1.5 text-[12px] text-red-500">
                  {error}
                  <button
                    type="button"
                    onClick={loadClients}
                    className="shrink-0 text-[11px] font-medium text-gray-500 underline"
                  >
                    Retry
                  </button>
                </li>
              ) : filtered.length ? (
                filtered.map((client) => (
                  <li key={client.client_id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(client);
                        setQuery("");
                        setOpen(false);
                      }}
                      className="block w-full px-2 py-1.5 text-left text-[12px] hover:bg-bg"
                    >
                      {client.name}
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-2 py-1.5 text-[12px] text-gray-400">
                  {clients && clients.length === 0 ? "No clients found" : "No matches"}
                </li>
              )}
            </ul>
          ) : null}
        </div>
      ) : null}

      {disabled ? (
        <span className="btn-secondary pointer-events-none inline-block text-center text-xs opacity-50">
          {label}
        </span>
      ) : (
        <Link href={href} className="btn-secondary inline-block text-center text-xs no-underline">
          {label}
        </Link>
      )}
    </div>
  );
}