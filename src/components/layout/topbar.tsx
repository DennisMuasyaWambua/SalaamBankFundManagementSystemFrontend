"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { logout } from "@/lib/api/auth";
import { useCurrentUser } from "@/lib/auth/auth-context";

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
      <div className="w-[430px] max-w-[45vw] bg-[#f6f8fa] border border-line rounded-lg px-3 py-2.5 text-[#7b8794]">
        ⌕ &nbsp; Search client, fund, ISIN, investment, transaction...
      </div>
      <div className="flex gap-4 items-center">
        <span className="pill pill-red">7 alerts</span>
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
