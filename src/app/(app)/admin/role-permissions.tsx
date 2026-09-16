"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FormError } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { setRolePermissions } from "@/lib/api/operations";
import { useAuth } from "@/lib/auth/auth-context";
import type { Permission, Role } from "@/lib/types";

/**
 * One card per role. An administrator ticks and unticks grants and saves the
 * whole set in one call; every holder of the role picks the change up on
 * their next request, since permissions are read per call rather than carried
 * in the token.
 *
 * ADMIN and DEFAULT USER come back from the service flagged fixed and are
 * shown read-only: the first always holds everything, the second nothing.
 */
export function RolePermissionsEditor({
  roles,
  catalogue,
}: {
  roles: Role[];
  catalogue: Permission[];
}) {
  const { can } = useAuth();
  const editable = can(PERMISSIONS.adminRoles);

  return (
    <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
      {roles.map((role) => {
        const held = (role.permissions ?? []).map((permission) => permission.name).sort();
        return (
          // Keyed on the saved grants so the card's draft resets once a save
          // has round-tripped through the server and the page re-rendered.
          <RoleCard
            key={`${role.id}:${held.join(",")}`}
            role={role}
            held={held}
            catalogue={catalogue}
            editable={editable && !role.permissions_fixed}
          />
        );
      })}
    </div>
  );
}

function RoleCard({
  role,
  held,
  catalogue,
  editable,
}: {
  role: Role;
  held: string[];
  catalogue: Permission[];
  editable: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(() => new Set(held));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const groups = useMemo(() => groupByResource(catalogue), [catalogue]);
  const dirty = selected.size !== held.length || held.some((name) => !selected.has(name));

  function toggle(name: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function discard() {
    setSelected(new Set(held));
    setError(null);
  }

  async function save() {
    setError(null);
    setPending(true);
    try {
      await setRolePermissions(role.id, Array.from(selected));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save the permissions");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="border border-line rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <b>{role.name}</b>
        <span className="muted">
          {selected.size} of {catalogue.length} permissions
          {dirty ? <span className="text-warn"> · unsaved</span> : null}
        </span>
      </div>

      {editable ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2">
            {groups.map((group) => (
              <div key={group.resource}>
                <div className="label mb-1">{group.resource}</div>
                {group.permissions.map((permission) => (
                  <label
                    key={permission.name}
                    className="flex items-center gap-1.5 py-0.5 text-[11px] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="accent-gold"
                      checked={selected.has(permission.name)}
                      disabled={pending}
                      onChange={() => toggle(permission.name)}
                    />
                    <span className="font-mono">{permission.name}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>

          <FormError message={error} />

          {dirty ? (
            <div className="flex justify-end gap-2 mt-3">
              <button type="button" className="btn-secondary" onClick={discard} disabled={pending}>
                Discard
              </button>
              <button type="button" className="btn-primary" onClick={save} disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {held.length === 0 ? (
              <span className="muted">No access granted</span>
            ) : (
              held.map((name) => (
                <Pill key={name} tone="grey">
                  {name}
                </Pill>
              ))
            )}
          </div>
          {role.permissions_fixed ? (
            <p className="muted mt-2 mb-0">{fixedRoleNote(role.name)}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Groups "resource:action" names under their resource, in catalogue order. */
function groupByResource(catalogue: Permission[]) {
  const groups: { resource: string; permissions: Permission[] }[] = [];
  for (const permission of catalogue) {
    const resource = permission.name.split(":")[0];
    const group = groups.find((entry) => entry.resource === resource);
    if (group) group.permissions.push(permission);
    else groups.push({ resource, permissions: [permission] });
  }
  return groups;
}

function fixedRoleNote(name: string): string {
  if (name === "ADMIN") {
    return "Administrators always hold every permission, so this screen can never be locked away from them.";
  }
  return "New sign-ups land here with no access until an administrator assigns them a working role. This role cannot be granted permissions.";
}
