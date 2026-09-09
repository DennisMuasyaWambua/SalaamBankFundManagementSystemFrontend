"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAVIGATION } from "@/config/navigation";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed top-0 bottom-0 left-0 w-[255px] overflow-auto px-3 py-4 text-[#dce9e7] bg-linear-to-b from-nav to-nav-deep max-lg:w-[210px]">
      <Link href="/dashboard" className="block no-underline text-inherit">
        <div className="px-3 py-1.5">
          <div className="font-extrabold text-xl tracking-[2px]">SALAAM</div>
          <small className="block text-[#c7d1cf] text-[9px] tracking-[1.5px] font-medium mt-[3px]">
            INVESTMENT BANK • FUND MANAGEMENT
          </small>
        </div>
      </Link>

      <nav>
        {NAVIGATION.map((section, index) => (
          <div key={section.title ?? `section-${index}`}>
            {section.title ? <div className="nav-section">{section.title}</div> : null}
            {section.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="nav-link no-underline"
                data-active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
              >
                <span className="w-5 inline-block" aria-hidden>
                  {item.icon}
                </span>
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
