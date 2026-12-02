"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { rowAnchor } from "@/components/ui/table";
import { NAVIGATION, type NavItem } from "@/config/navigation";
import { ApiError } from "@/lib/api/http";
import { search } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { SearchHit } from "@/lib/types";

/** Two characters before the service will look anything up. */
const MIN_LENGTH = 2;
const DEBOUNCE_MS = 220;

/**
 * One row in the dropdown: either a record from the service or a screen from
 * the sidebar, matched here so "custody" opens Custody & Reconciliation
 * without a round trip.
 */
interface Entry {
  key: string;
  group: string;
  title: string;
  subtitle: string;
  href: string;
}

const GROUP_ORDER = ["Clients", "Portfolios", "Custodians", "Orders", "Financing", "Transactions", "Users", "Screens"];

/** Where each kind of hit lives, down to the row. */
function hrefFor(hit: SearchHit): { group: string; href: string } {
  const anchor = "#" + rowAnchor(hit.id);
  switch (hit.type) {
    case "client":
      return { group: "Clients", href: "/clients" + anchor };
    case "portfolio":
      return { group: "Portfolios", href: "/portfolios" + anchor };
    case "custodian":
      return { group: "Custodians", href: "/portfolios" + anchor };
    case "order":
      // "Private Financing" is the name the class went by before it was
      // renamed; orders raised under it are still on the book and still
      // belong on the facilities page.
      return hit.asset_class === "Private Credit" || hit.asset_class === "Private Financing"
        ? { group: "Financing", href: "/financing" + anchor }
        : { group: "Orders", href: "/orders" + anchor };
    case "transaction":
      // The ledger loads inside a tab, so the link opens that tab; the row
      // anchor is kept for when the panel renders it.
      return { group: "Transactions", href: "/accounting?tab=transactions" + anchor };
    case "user":
      return { group: "Users", href: "/admin" + anchor };
    default:
      return { group: "Other", href: "/dashboard" };
  }
}

export function GlobalSearch() {
  const router = useRouter();
  const { can } = useAuth();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  // The last reply, tagged with the query it answered. Rendering only uses it
  // when that query is still the current one, so a slow reply to an earlier
  // term can never show up under a later one.
  const [reply, setReply] = useState<{ query: string; hits: SearchHit[]; error: string | null } | null>(null);
  const [active, setActive] = useState(0);

  // Screens the signed-in role can reach, matched on the label.
  const screens = useMemo<NavItem[]>(
    () =>
      NAVIGATION.flatMap((section) => section.items).filter(
        // A planned screen has nowhere to go, so it is not offered here.
        (item) => !item.planned && can(item.permission),
      ),
    [can],
  );

  const query = term.trim();
  const current = reply && reply.query === query ? reply : null;
  const error = current?.error ?? null;
  const loading = query.length >= MIN_LENGTH && current === null;

  // Debounced lookup; the cleanup cancels a pending timer or ignores a reply
  // when the term has already moved on.
  useEffect(() => {
    if (query.length < MIN_LENGTH) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      search(query)
        .then((response) => {
          if (!cancelled) setReply({ query, hits: response?.results ?? [], error: null });
        })
        .catch((cause) => {
          if (!cancelled) {
            setReply({
              query,
              hits: [],
              error: cause instanceof ApiError ? cause.message : "Search is unavailable",
            });
          }
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const entries = useMemo<Entry[]>(() => {
    const needle = query.toLowerCase();
    if (needle.length < MIN_LENGTH) return [];
    const hits = current?.hits ?? [];
    const fromService: Entry[] = hits.map((hit) => {
      const { group, href } = hrefFor(hit);
      return { key: `${hit.type}:${hit.id}`, group, title: hit.title, subtitle: hit.subtitle, href };
    });
    const fromScreens: Entry[] = screens
      .filter((item) => item.label.toLowerCase().includes(needle))
      .slice(0, 5)
      .map((item) => ({
        key: `screen:${item.href}`,
        group: "Screens",
        title: item.label,
        subtitle: "Open screen",
        href: item.href,
      }));
    return [...fromService, ...fromScreens].sort(
      (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group),
    );
  }, [current, screens, query]);

  // Clamp rather than reset, so the highlight survives a result list that
  // changes shape under it.
  const activeIndex = Math.min(active, Math.max(entries.length - 1, 0));

  // Ctrl+K / Cmd+K, or "/" outside a field, focuses the box.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if ((event.key === "k" && (event.ctrlKey || event.metaKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Click anywhere else closes the dropdown.
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  function go(entry: Entry) {
    setOpen(false);
    setTerm("");
    inputRef.current?.blur();
    router.push(entry.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!entries.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((activeIndex + 1) % entries.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((activeIndex - 1 + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(entries[activeIndex]);
    }
  }

  const showList = open && query.length >= MIN_LENGTH;

  return (
    <div ref={rootRef} className="relative w-full max-w-[280px] sm:max-w-[430px]">
      <div className="flex items-center gap-2 bg-[#f6f8fa] border border-line rounded-lg px-3 py-2 focus-within:border-gold">
        <span aria-hidden className="text-[#7b8794]">
          ⌕
        </span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && entries[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          className="flex-1 bg-transparent border-0 outline-none text-[13px] placeholder:text-[#7b8794]"
          placeholder="Search client, fund, ISIN, investment, transaction…"
          value={term}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        <kbd className="hidden lg:inline text-[10px] text-[#7b8794] border border-line rounded px-1.5 py-0.5 bg-white">
          Ctrl K
        </kbd>
      </div>

      {showList ? (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white border border-line rounded-lg shadow-lg max-h-[70vh] overflow-auto z-20 py-1"
        >
          {error ? (
            <p className="muted m-0 px-3 py-2">{error}</p>
          ) : entries.length === 0 ? (
            <p className="muted m-0 px-3 py-2">
              {loading ? "Searching…" : `Nothing matches “${query}”.`}
            </p>
          ) : (
            GROUP_ORDER.filter((group) => entries.some((entry) => entry.group === group)).map((group) => (
              <div key={group}>
                <div className="label px-3 pt-2 pb-1">{group}</div>
                {entries.map((entry, index) =>
                  entry.group === group ? (
                    <button
                      key={entry.key}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={index === activeIndex}
                      type="button"
                      className={`w-full text-left border-0 cursor-pointer px-3 py-1.5 block ${
                        index === activeIndex ? "bg-[#f1f5f4]" : "bg-transparent hover:bg-[#f6f8fa]"
                      }`}
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => go(entry)}
                    >
                      <span className="block font-semibold text-[12px] truncate">{entry.title}</span>
                      {entry.subtitle ? (
                        <span className="block muted text-[11px] truncate">{entry.subtitle}</span>
                      ) : null}
                    </button>
                  ) : null,
                )}
              </div>
            ))
          )}
          {loading && entries.length > 0 ? <p className="muted m-0 px-3 py-1 text-[10px]">Updating…</p> : null}
        </div>
      ) : null}
    </div>
  );
}
