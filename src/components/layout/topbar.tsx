"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CurrencySwitcher } from "@/components/currency/currency-switcher";
import { logout } from "@/lib/api/auth";
import { useCurrentUser } from "@/lib/auth/auth-context";
import { GlobalSearch } from "./global-search";
import { NotificationBell } from "./notification-bell";
import { useSidebar } from "./sidebar-context";

export function Topbar() {
  const user = useCurrentUser();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const { toggle } = useSidebar();

  async function onSignOut() {
    setSigningOut(true);
    try {
      await logout();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="h-[68px] bg-white border-b border-line flex items-center gap-3 justify-between px-3 sm:px-6 sticky top-0 z-[50]">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          className="lg:hidden shrink-0 bg-transparent border-0 text-2xl leading-none cursor-pointer px-1"
          onClick={toggle}
          aria-label="Open navigation"
        >
          ☰
        </button>
        <GlobalSearch />
      </div>
      <div className="flex gap-2 sm:gap-4 items-center shrink-0">
        <div className="hidden sm:block">
          <CurrencySwitcher />
        </div>
        <NotificationBell />
        <Link
          href="/account"
          className="text-right leading-tight no-underline text-inherit hidden md:block"
          title="Account & security"
        >
          <b className="block">{user.name}</b>
          <span className="muted">{user.role?.name ?? "Staff"}</span>
        </Link>
        <button type="button" className="btn-secondary" onClick={onSignOut} disabled={signingOut}>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </header>
  );
}
