import type { SupabaseClient } from "@supabase/supabase-js";

export type TenantWriteGuardResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

const ADMIN_ROLES = new Set([
  "admin",
  "administrador",
  "owner",
  "dueño",
  "dueno",
  "gerente",
  "superadmin",
  "super_admin",
]);

const OPERATIONAL_CASHIER_ROLES = new Set([
  ...ADMIN_ROLES,
  "recepcion",
  "recepción",
  "asesor",
  "cajero",
  "caja",
  "ventas",
]);

export function isTenantAdminRole(rol?: string | null): boolean {
  return ADMIN_ROLES.has(String(rol || "").trim().toLowerCase());
}

export function isOperationalCashierRole(rol?: string | null): boolean {
  return OPERATIONAL_CASHIER_ROLES.has(String(rol || "").trim().toLowerCase());
}

/**
 * Enforces `SUSPENDIDO` / `SOLO_LECTURA` / `empresas.activo = false` inside
 * `service_role` API routes (which bypass DB RLS triggers because auth.uid() IS NULL).
 */
export async function assertTenantWritableServer(
  admin: SupabaseClient,
  empresaId: string
): Promise<TenantWriteGuardResult> {
  if (!empresaId) {
    return { ok: false, status: 400, error: "empresa_id requerido." };
  }

  const [{ data: emp }, { data: sub }] = await Promise.all([
    admin
      .from("empresas")
      .select("activo, custom_metadata")
      .eq("id", empresaId)
      .maybeSingle(),
    admin
      .from("tenant_subscriptions")
      .select("estatus")
      .eq("empresa_id", empresaId)
      .maybeSingle(),
  ]);

  if (!emp || emp.activo === false) {
    return {
      ok: false,
      status: 403,
      error: "Cuenta suspendida o inactiva. Contacta a soporte de TallerTrack.",
    };
  }

  const meta = (emp.custom_metadata || {}) as { suscripcion?: { estatus?: string } };
  const estatusMeta = String(meta?.suscripcion?.estatus || "").toUpperCase();
  const estatusSub = String(sub?.estatus || "").toUpperCase();

  if (
    estatusMeta === "SUSPENDIDO" ||
    estatusSub === "SUSPENDIDO" ||
    estatusSub === "CANCELADO" ||
    estatusSub === "CANCELADA"
  ) {
    return {
      ok: false,
      status: 403,
      error: "Suscripción suspendida. Regulariza tu pago en Configuración → Suscripción.",
    };
  }

  if (estatusMeta === "SOLO_LECTURA" || estatusSub === "SOLO_LECTURA") {
    return {
      ok: false,
      status: 403,
      error: "Cuenta en modo Solo Lectura por suscripción vencida. Actualiza tu método de pago para reactivar esta operación.",
    };
  }

  return { ok: true };
}

/**
 * Retrieves a tenant's Facturapi API key from server-only `tenant_integration_secrets`.
 */
export async function getFacturapiSecretKey(
  admin: SupabaseClient,
  empresaId: string,
  modo: "LIVE" | "TEST"
): Promise<string | null> {
  const provider = modo === "LIVE" ? "FACTURAPI_LIVE" : "FACTURAPI_TEST";
  const { data } = await admin
    .from("tenant_integration_secrets")
    .select("access_token")
    .eq("empresa_id", empresaId)
    .eq("provider", provider)
    .maybeSingle();

  return data?.access_token ? String(data.access_token) : null;
}

/**
 * Stores a tenant's Facturapi API key into server-only `tenant_integration_secrets`.
 */
export async function saveFacturapiSecretKey(
  admin: SupabaseClient,
  empresaId: string,
  modo: "LIVE" | "TEST",
  apiKey: string
): Promise<void> {
  const provider = modo === "LIVE" ? "FACTURAPI_LIVE" : "FACTURAPI_TEST";
  const { error } = await admin
    .from("tenant_integration_secrets")
    .upsert(
      {
        empresa_id: empresaId,
        provider,
        access_token: apiKey,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );
  if (error) throw error;
}
