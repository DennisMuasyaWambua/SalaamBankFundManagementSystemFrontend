"use client";

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, ChevronDown, LayoutGrid, List as ListIcon } from "lucide-react";
import { PortfolioCard } from "./portfolio-card";
import { portfolioColumns } from "./portfolio-columns";
import { DataTable } from "@/components/ui/table";
import type { PortfolioSummary } from "@/lib/types";

type ViewMode = "list" | "card" | "rank";

const VIEWS: { id: ViewMode; label: string; icon: typeof ListIcon }[] = [
  { id: "list", label: "List View", icon: ListIcon },
  { id: "card", label: "Card View", icon: LayoutGrid },
  { id: "rank", label: "Rank View", icon: BarChart3 },
];

interface PortfolioViewSwitcherProps {
  portfolios: PortfolioSummary[];
  empty: string;
}

/**
 * Wraps the portfolio table with a List / Card / Rank switcher. Defaults to
 * List View so nothing changes for anyone who never touches the dropdown.
 * Rank View reuses the card layout, sorted by AUM, with a rank badge —
 * it's a view of the same data, not a separate dataset.
 *
 * The table columns live in ./portfolio-columns (a client module) because
 * column definitions contain functions, and functions can't be passed as
 * props from a Server Component to a Client Component.
 */
export function PortfolioViewSwitcher({ portfolios, empty }: PortfolioViewSwitcherProps) {
  const router = useRouter();
  const [view, setView] = useState<ViewMode>("list");
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const current = VIEWS.find((candidate) => candidate.id === view)!;
  const ranked = [...portfolios].sort((a, b) => b.aum - a.aum);

  /**
   * Makes each list row clickable without needing to change DataTable.
   * Finds which body row was clicked, maps it back to the portfolio at the
   * same position, and routes to that client — same destination as the cards.
   */
  function handleListClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;

    // Leave real links and buttons inside a row to do their own thing.
    if (target.closest("a, button")) return;

    const row = target.closest("tbody tr");
    if (!row || !row.parentElement) return;

    const index = Array.from(row.parentElement.children).indexOf(row);
    const portfolio = portfolios[index];
    if (!portfolio) return;

    router.push(`/clients/${portfolio.client_id}`);
  }

  return (
    <div>
      <div className="mb-3 flex justify-end" ref={menuRef}>
        <div className="relative">
          <button
            type="button"
            className="btn-secondary flex items-center gap-2"
            onClick={() => setOpen((value) => !value)}
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <current.icon size={16} />
            {current.label}
            <ChevronDown size={14} className={open ? "rotate-180 transition" : "transition"} />
          </button>

          {open ? (
            <ul
              role="listbox"
              className="absolute right-0 z-10 mt-1.5 w-44 overflow-hidden rounded-md border border-line bg-white shadow-lg"
            >
              {VIEWS.map((option) => (
                <li key={option.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={option.id === view}
                    onClick={() => {
                      setView(option.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[14px] hover:bg-bg ${
                      option.id === view ? "bg-bg font-medium" : ""
                    }`}
                  >
                    <option.icon size={15} />
                    {option.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {view === "list" ? (
        <div
          onClick={handleListClick}
          className="
            [&_tbody_tr]:cursor-pointer
            [&_tbody_tr]:transition-colors
            [&_tbody_tr:hover]:bg-bg
            [&_tbody_td]:transition
            [&_tbody_td]:duration-150
            [&_tbody_tr:hover_td]:-translate-y-0.5
            [&_tbody_tr:hover_td:first-child]:shadow-[inset_3px_0_0_#B8862F]
          "
        >
          <DataTable
            columns={portfolioColumns}
            rows={portfolios}
            rowKey={(row) => row.id}
            empty={empty}
          />
        </div>
      ) : null}

      {view === "card" ? <CardGrid portfolios={portfolios} empty={empty} /> : null}

      {view === "rank" ? <CardGrid portfolios={ranked} empty={empty} ranked /> : null}
    </div>
  );
}

function CardGrid({
  portfolios,
  empty,
  ranked = false,
}: {
  portfolios: PortfolioSummary[];
  empty: string;
  ranked?: boolean;
}) {
  if (!portfolios.length) {
    return <p className="muted">{empty}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {portfolios.map((portfolio, index) => (
        <PortfolioCard
          key={portfolio.id}
          portfolio={portfolio}
          rank={ranked ? index + 1 : undefined}
        />
      ))}
    </div>
  );
}