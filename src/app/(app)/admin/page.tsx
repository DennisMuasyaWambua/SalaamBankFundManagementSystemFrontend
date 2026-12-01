import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote, MenuCard } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { formatDate } from "@/lib/format";
import { ADMIN_CARDS } from "@/lib/demo/reporting";
import type { Permission, Role, User } from "@/lib/types";
import { RolePermissionsEditor } from "./role-permissions";
import { RoleSelect } from "./role-select";
import { UserActions } from "./user-actions";
import { SystemControls } from "./system-controls";

export const metadata: Metadata = { title: "Administration | Salaam Fund Management" };

export default async function AdminPage() {
  const [users, roles, permissions] = await Promise.all([
    getFromBackend<User[]>(BACKEND_ROUTES.admin.users),
    getFromBackend<Role[]>(BACKEND_ROUTES.admin.roles),
    getFromBackend<Permission[]>(BACKEND_ROUTES.admin.permissions),
  ]);

  if (users.forbidden) {
    return (
      <>
        <PageHeader title="Administration" description="User accounts and role management." />
        <ApiErrorPanel error={users.error} forbidden />
      </>
    );
  }

  const roleNames = (roles.data ?? []).map((role) => role.name);

  const columns: Column<User>[] = [
    { header: "Name", cell: (row) => row.name },
    { header: "Email", cell: (row) => row.email },
    {
      header: "Sign-in",
      cell: (row) => (
        <Pill tone={row.provider === "MICROSOFT" ? "blue" : "grey"}>
          {row.provider === "MICROSOFT" ? "Microsoft" : "Password"}
        </Pill>
      ),
    },
    { header: "Last seen", cell: (row) => formatDate(row.last_login_at) },
    {
      header: "Status",
      cell: (row) =>
        row.suspended_at ? (
          <Pill tone="red">Suspended {formatDate(row.suspended_at)}</Pill>
        ) : (
          <Pill tone="green">Active</Pill>
        ),
    },
    {
      header: "Role",
      cell: (row) =>
        roleNames.length > 0 ? (
          <RoleSelect user={row} roles={roleNames} />
        ) : (
          (row.role?.name ?? "—")
        ),
    },
    { header: "Account", cell: (row) => <UserActions user={row} /> },
  ];

  return (
    <>
      <PageHeader
        title="Administration"
        description="User accounts, roles, workflows, documents, integrations and data controls."
        actions={<DataSourceNote live endpoint="GET /api/admin/users" />}
      />

      <SystemControls />
      <Card title="Users and roles" className="mb-3.5">
        <p className="muted mt-0 mb-3">
          Suspending an account locks it out on its next request and can be undone. Deleting is
          permanent, and is refused for anyone the business records still refer to.
        </p>
        <ApiErrorPanel error={users.error} />
        <DataTable
          columns={columns}
          rows={users.data ?? []}
          rowKey={(row) => String(row.id)}
          empty="No users found."
        />
      </Card>

      {roles.data && roles.data.length > 0 ? (
        <Card title="Role permissions" className="mb-3.5">
          <p className="muted mt-0 mb-3">
            Tick or untick what a role may do and save. The change reaches everyone on that role
            on their next request — no sign-out needed. ADMIN and DEFAULT USER are fixed.
          </p>
          <ApiErrorPanel error={permissions.error} />
          <RolePermissionsEditor
            roles={roles.data}
            catalogue={permissions.data ?? catalogueFrom(roles.data)}
          />
        </Card>
      ) : null}

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {ADMIN_CARDS.filter((card) => card.title !== "User Management").map((card) => (
          <MenuCard
            key={card.title}
            title={card.title}
            description={card.description}
            action={
              <button type="button" className="btn-secondary" disabled>
                {card.action}
              </button>
            }
          />
        ))}
      </div>
    </>
  );
}

/** Every permission any role holds — a stand-in if the catalogue call fails. */
function catalogueFrom(roles: Role[]): Permission[] {
  const seen = new Map<string, Permission>();
  for (const role of roles) {
    for (const permission of role.permissions ?? []) {
      seen.set(permission.name, permission);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
}
