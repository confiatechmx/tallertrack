import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { TenantProvider } from "@/context/TenantContext";
import { OfflineSyncProvider } from "@/context/OfflineSyncContext";
import { DashboardContentWrapper } from "@/components/layout/DashboardContentWrapper";
import { BillingStatusBanner } from "@/components/layout/BillingStatusBanner";
import { TenantEnforcementGate } from "@/components/layout/TenantEnforcementGate";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { parseTenantFromHost } from "@/lib/tenantRouting";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let host = "";
  try {
    const headersList = await headers();
    host = headersList.get("host") || "";
  } catch {
    // Sin headers
  }
  const hostInfo = parseTenantFromHost(host);

  if (user) {
    const { data: perfil } = await supabase
      .from("perfiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();
    if (!perfil && !hostInfo.isHqHost) {
      redirect("/onboarding");
    }
  }

  let isImpersonating = false;
  try {
    const cookieStore = await cookies();
    isImpersonating = Boolean(cookieStore.get("tt_impersonate_empresa_id")?.value);
  } catch {
    // Sin cookies
  }

  // En admin.tallertrack.com sin impersonación activa: shell limpio exclusivo de Control Plane HQ (sin sidebar de taller)
  if (hostInfo.isHqHost && !isImpersonating) {
    return (
      <TenantProvider>
        <div className="min-h-screen w-full bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8">
          {children}
        </div>
      </TenantProvider>
    );
  }

  return (
    <TenantProvider>
      <OfflineSyncProvider>
        <TenantEnforcementGate>
          <div className="flex h-screen w-full overflow-hidden bg-background">
            <Sidebar />
            <DashboardContentWrapper topbar={<Topbar />}>
              <BillingStatusBanner />
              {children}
            </DashboardContentWrapper>
          </div>
        </TenantEnforcementGate>
      </OfflineSyncProvider>
    </TenantProvider>
  );
}
