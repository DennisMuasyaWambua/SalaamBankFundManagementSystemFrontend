"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { User } from "@/lib/types";

const UserContext = createContext<User | null>(null);

export function AuthProvider({ user, children }: { user: User; children: ReactNode }) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

/** Available anywhere inside the authenticated shell. */
export function useCurrentUser(): User {
  const user = useContext(UserContext);
  if (!user) throw new Error("useCurrentUser must be used inside AuthProvider");
  return user;
}
