"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

interface SidebarContextValue {
  open: boolean;
  toggle: () => void;
  close: () => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

/**
 * The mobile sidebar drawer's own open state.
 *
 * A fixed-width sidebar sitting in the document's own flow works fine at
 * desktop widths, but below `lg` it would eat more than half a phone
 * screen, so there it becomes an off-canvas drawer instead — toggled from
 * the topbar's own hamburger button. Topbar and Sidebar are siblings under
 * the server layout, with no parent of either narrow enough to hold state
 * for both without one drilling through the other, so a small context
 * standing over both is the simpler wiring.
 */
export function SidebarProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value: SidebarContextValue = {
    open,
    toggle: () => setOpen((current) => !current),
    close: () => setOpen(false),
  };
  return <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>;
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
}
