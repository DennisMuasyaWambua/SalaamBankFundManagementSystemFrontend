import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { getSession } from "@/lib/auth/session";
import { ChangePasswordCard } from "./change-password-card";

export const metadata: Metadata = { title: "Account | Salaam Fund Management" };

export default async function AccountPage() {
  const session = await getSession();
  const isLocal = session?.user.provider === "LOCAL";

  return (
    <>
      <PageHeader
        title="Account & security"
        description="Manage the password you use to sign in."
      />
      {isLocal ? (
        <ChangePasswordCard />
      ) : (
        <div className="card max-w-[520px]">
          <h2 className="text-base font-semibold m-0">Single sign-on account</h2>
          <p className="muted mt-2 mb-0">
            You sign in with Microsoft, so there is no password to change here. Manage your
            credentials through your Microsoft account.
          </p>
        </div>
      )}
    </>
  );
}
