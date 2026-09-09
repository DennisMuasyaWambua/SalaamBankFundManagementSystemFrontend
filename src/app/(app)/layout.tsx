import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { AuthProvider } from "@/lib/auth/auth-context";
import { getSession } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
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
