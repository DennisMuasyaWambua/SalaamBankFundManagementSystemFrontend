"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "@/lib/api/http";
import { assignRole } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { User } from "@/lib/types";

export function RoleSelect({ user, roles }: { user: User; roles: string[] }) {
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // The service refuses self-edits so an administrator cannot lock themselves out.
  if (user.id === currentUser.id) {
    return <span className="muted">Your account</span>;
  }

  async function onChange(role: string) {
    setError(null);
    setPending(true);
    try {
      await assignRole(user.id, role);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not change the role");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <select
        className="select w-auto"
        defaultValue={user.role?.name ?? ""}
        disabled={pending}
        onChange={(event) => onChange(event.target.value)}
        aria-label={`Role for ${user.name}`}
      >
        {roles.map((role) => (
          <option key={role}>{role}</option>
        ))}
      </select>
      {error ? <div className="text-[10px] text-negative mt-1">{error}</div> : null}
    </div>
  );
}
