import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { AuthProvider } from "@/lib/auth/auth-context";
import { getLiveSession } from "@/lib/auth/live-session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Live rather than the cookie snapshot: a role assigned after sign-in must
  // change which screens the sidebar offers without a fresh login.
  const session = await getLiveSession();
  if (!session) redirect("/login");

  return (
    <AuthProvider user={session.user} permissions={session.permissions}>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="ml-[255px] w-[calc(100%-255px)] max-lg:ml-[210px] max-lg:w-[calc(100%-210px)]">
          <Topbar />
          <div className="px-7 py-6">{children}</div>
        </main>
      </div>
    </AuthProvider>
  );
}
