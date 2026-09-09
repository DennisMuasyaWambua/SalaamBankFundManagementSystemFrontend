import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { DataSourceNote, MenuCard } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { ADMIN_CARDS, SYSTEM_ROLES } from "@/lib/demo/reporting";

export const metadata: Metadata = { title: "Administration | Salaam Fund Management" };

export default function AdminPage() {
  return (
    <>
      <PageHeader
        title="Administration"
        description="System configuration, roles, workflows, documents, integrations and data controls."
        actions={<DataSourceNote endpoint="GET /api/admin/users" />}
      />

      <Card title="Roles seeded by the platform" className="mb-3.5">
        <div className="flex flex-wrap gap-2">
          {SYSTEM_ROLES.map((role) => (
            <Pill key={role} tone={role === "DEFAULT USER" ? "grey" : "blue"}>
              {role}
            </Pill>
          ))}
        </div>
        <p className="muted mt-3 mb-0">
          Every new registration starts on DEFAULT USER until an administrator reassigns the role.
        </p>
      </Card>

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {ADMIN_CARDS.map((card) => (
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
