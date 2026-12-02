import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { SidebarProvider } from "@/components/layout/sidebar-context";
import { Topbar } from "@/components/layout/topbar";
import { CurrencyProvider } from "@/components/currency/currency-context";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { AuthProvider } from "@/lib/auth/auth-context";
import { getLiveSession } from "@/lib/auth/live-session";
import type { AssetClassRegister, ExchangeRateSet } from "@/lib/types";

/** Every screen offers the same display currencies; the API tracks more. */
const DISPLAY_CURRENCIES = ["KES"];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Live rather than the cookie snapshot: a role assigned after sign-in must
  // change which screens the sidebar offers without a fresh login.
  const session = await getLiveSession();
  if (!session) redirect("/login");

  // Fetched once here rather than per page, so every screen shares one
  // currency switcher in the topbar instead of each needing its own. A
  // failure to reach CBK costs the switcher, never the page underneath it.
  const fx = await getFromBackend<ExchangeRateSet>(BACKEND_ROUTES.fx.rates);

  // Likewise the Investment Universe dropdown: fetched here so it lists
  // exactly what the asset-classes register holds, active classes only, and
  // a failure to reach it costs the dropdown its children, never the app.
  // The same response carries the universe's non-class segments — Cash
  // Control — so those are never a second list kept in step by hand.
  const assetClasses = await getFromBackend<AssetClassRegister>(BACKEND_ROUTES.assetClasses.list);

  return (
    <AuthProvider user={session.user} permissions={session.permissions}>
      <CurrencyProvider rateSet={fx.data} offer={DISPLAY_CURRENCIES}>
        <SidebarProvider>
          <div className="flex min-h-screen">
            <Sidebar
              assetClasses={assetClasses.data?.asset_classes ?? []}
              segments={assetClasses.data?.segments ?? []}
            />
            <main className="w-full lg:ml-[255px] lg:w-[calc(100%-255px)]">
              <Topbar />
              <div className="px-4 py-5 sm:px-7 sm:py-6">{children}</div>
            </main>
          </div>
        </SidebarProvider>
      </CurrencyProvider>
    </AuthProvider>
  );
}
