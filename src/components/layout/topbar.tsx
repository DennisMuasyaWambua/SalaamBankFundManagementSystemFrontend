"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CurrencySwitcher } from "@/components/currency/currency-switcher";
import { logout } from "@/lib/api/auth";
import { useCurrentUser } from "@/lib/auth/auth-context";
import { GlobalSearch } from "./global-search";
import { NotificationBell } from "./notification-bell";

export function Topbar() {
  const user = useCurrentUser();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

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
    <header className="h-[68px] bg-white border-b border-line flex items-center justify-between px-6 sticky top-0 z-5">
      <GlobalSearch />
      <div className="flex gap-4 items-center">
        <CurrencySwitcher />
        <NotificationBell />
        <Link href="/account" className="text-right leading-tight no-underline text-inherit" title="Account & security">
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
