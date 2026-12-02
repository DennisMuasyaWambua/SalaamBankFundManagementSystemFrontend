"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { buildNavigation, type NavItem } from "@/config/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useSidebar } from "./sidebar-context";

export function Sidebar({
  assetClasses,
  segments = [],
}: {
  /** The live investment universe, for the Investment Universe dropdown. */
  assetClasses: { code: string; name: string }[];
  /** The universe's segments that are not classes on the register — Cash
   *  Control today. Listed in the same dropdown, after the classes. */
  segments?: { key: string; name: string }[];
}) {
  const pathname = usePathname();
  const { can } = useAuth();
  const { open, close } = useSidebar();

  // A drawer left open across a navigation reads as broken on a phone — the
  // destination renders underneath it until the reader thinks to dismiss it
  // by hand. Closing it the moment the route changes is what a tap on a
  // link is expected to do everywhere else.
  useEffect(() => {
    close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const navigation = buildNavigation(assetClasses, segments);
  const sections = navigation.map((section) => ({
    ...section,
    items: section.items.filter((item) => can(item.permission)),
  })).filter((section) => section.items.length > 0);

  return (
    <>
      {/* Below `lg` the sidebar is an off-canvas drawer, not part of the
          page's own flow, so something has to dim and catch a tap on the
          rest of the page while it's open — this is that, and closing it
          is the only thing it does. */}
      {open ? (
        <div
          className="fixed inset-0 z-[55] bg-black/40 lg:hidden"
          onClick={close}
          aria-hidden
        />
      ) : null}

      <aside
        className={`fixed top-0 bottom-0 left-0 z-[60] w-[255px] overflow-auto px-3 py-4 text-nav-text bg-linear-to-b from-nav to-nav-deep transition-transform duration-200 ease-out lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <Link href="/dashboard" className="block no-underline text-inherit min-w-0">
            <div className="px-3 py-1.5">
              <Image
                src="/salaam-logo.png"
                alt="Salaam Investment Bank"
                width={400}
                height={154}
                className="h-9 w-auto rounded"
                priority
              />
              <small className="block text-nav-muted text-[9px] tracking-[1.5px] font-medium mt-[6px]">
                FUND MANAGEMENT
              </small>
            </div>
          </Link>
          <button
            type="button"
            className="lg:hidden shrink-0 mr-2 text-nav-text/80 hover:text-nav-text bg-transparent border-0 text-xl leading-none cursor-pointer"
            onClick={close}
            aria-label="Close navigation"
          >
            ✕
          </button>
        </div>

        <nav>
          {sections.map((section, index) => (
            <div key={section.title ?? `section-${index}`}>
              {section.title ? <div className="nav-section">{section.title}</div> : null}
              {section.items.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} />
              ))}
            </div>
          ))}

          {sections.length === 0 ? (
            <p className="px-3 mt-6 text-[11px] text-nav-muted leading-relaxed">
              Your account has no screens assigned yet. An administrator needs to give you a role —
              reload this page once that is done.
            </p>
          ) : null}
        </nav>
      </aside>
    </>
  );
}

/**
 * The phase pill's colour, grouping the guide's build order into bands the
 * eye can scan: the foundations blue, the core build green, the operating
 * cycle rose, reporting purple, and the dashboard that reads off all of it
 * neutral. The pill itself names the phase — the colour only bands it.
 */
const PHASE_TONE: Record<string, string> = {
  P1: "bg-[#2f6fd0]",
  P2: "bg-[#1f8c5c]",
  P3: "bg-[#1f8c5c]",
  P4: "bg-[#1f8c5c]",
  P5: "bg-[#c2407a]",
  P6: "bg-[#c2407a]",
  P7: "bg-[#6d55c4]",
  P8: "bg-[#3c4a63]",
};

/**
 * What a row is answerable to, at a glance: the regulation that drives it,
 * and the phase of the guide's build order that delivers it. A row with
 * neither is one of the firm's own screens, which the guide never listed —
 * see config/navigation.ts.
 */
  // function NavBadges({ item }: { item: NavItem }) {
  //   if (!item.cma && !item.phase) return null;
  //   return (
  //     <span className="ml-auto flex shrink-0 items-center gap-1">
  //       {item.cma ? (
  //         <span
  //           className="rounded bg-[#b23a63] px-1 py-px text-[8px] font-semibold tracking-wide text-white"
  //           title="Driven by a Capital Markets Authority regulation"                                      
  //         >
  //           CMA
  //         </span>
  //       ) : null}
  //       {item.phase ? (
  //         <span
  //           className={`rounded px-1 py-px text-[8px] font-semibold tracking-wide text-white ${
  //             PHASE_TONE[item.phase] ?? "bg-white/20"
  //           }`}
  //           title={`Phase ${item.phase.replace(/^P/, "")} of the guide's build order`}
  //         >
  //           {item.phase}
  //         </span>
  //       ) : null}
  //     </span>
  //   );
  // }

/** A nav row, with its own sub-dropdown when it has one — expanded by
 *  default whenever the current page is the item itself or one of its
 *  children, collapsed otherwise, and toggleable either way. */
function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
  const childActive = item.children?.some((child) => pathname === child.href) ?? false;
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const open = openOverride ?? (active || childActive);

  // A screen the guide names that is not built yet: shown so the structure
  // reads whole, but inert — a nav row that navigates to a 404 is worse than
  // one that says plainly it is coming.
  if (item.planned) {
    return (
      <span
        className="nav-link opacity-40 cursor-default select-none"
        aria-disabled
        title={`Not built yet${item.phase ? ` — scheduled in ${item.phase}` : ""}`}
      >
        <span className="w-5 inline-block" aria-hidden>
          {item.icon}
        </span>
        <span className="min-w-0 flex-1">{item.label}</span>
        {/* <NavBadges item={item} /> */}
      </span>
    );
  }

  if (!item.children?.length) {
    return (
      <Link href={item.href} className="nav-link no-underline" data-active={active}>
        <span className="w-5 inline-block" aria-hidden>
          {item.icon}
        </span>
        <span className="min-w-0 flex-1">{item.label}</span>
        {/* <NavBadges item={item} /> */}
      </Link>
    );
  }

  return (
    <div>
      <div className="flex items-stretch">
        <Link
          href={item.href}
          className="nav-link no-underline flex-1"
          data-active={active && !childActive}
        >
          <span className="w-5 inline-block" aria-hidden>
            {item.icon}
          </span>
          <span className="min-w-0 flex-1">{item.label}</span>
          {/* <NavBadges item={item} /> */}
        </Link>
        <button
          type="button"
          className="px-2 bg-transparent border-0 text-inherit opacity-70 hover:opacity-100 cursor-pointer"
          onClick={() => setOpenOverride(!open)}
          aria-expanded={open}
          aria-label={open ? `Collapse ${item.label}` : `Expand ${item.label}`}
        >
          {open ? "▾" : "▸"}
        </button>
      </div>
      {open ? (
        <div className="ml-5 border-l border-white/10 pl-2">
          {item.children.map((child) => (
            <Link
              key={child.href}
              href={child.href}
              className="nav-link no-underline !text-[12px] !py-1.5"
              data-active={pathname === child.href}
            >
              {child.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
