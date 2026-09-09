"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { User } from "@/lib/types";

interface AuthValue {
  user: User;
  permissions: string[];
  /** Mirrors models.User.HasPermission on the Go side. */
  can: (permission: string) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({
  user,
  permissions,
  children,
}: {
  user: User;
  permissions: string[];
  children: ReactNode;
}) {
  const value = useMemo<AuthValue>(
    () => ({
      user,
      permissions,
      can: (permission: string) => permissions.includes(permission),
    }),
    [user, permissions],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function useCurrentUser(): User {
  return useAuth().user;
}
