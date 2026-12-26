import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import { facturapiRequest, getFacturapiUserKey } from "@/lib/facturapi";
import {
  assertTenantWritableServer,
  saveFacturapiSecretKey,
} from "@/lib/server/tenantGuard";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { data: perfil } = await supabase
      .from("perfiles")
      .select("empresa_id, rol")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id || !isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede cargar sellos CSD." },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const cerFile = formData.get("cer");
    const keyFile = formData.get("key");
    const password = String(formData.get("password") || "").trim();

    if (!(cerFile instanceof File) || !(keyFile instanceof File) || !password) {
      return NextResponse.json(
        { error: "Adjunta el archivo .cer, el archivo .key y la contraseña del CSD." },
        { status: 400 }
      );
    }

    if (!cerFile.name.toLowerCase().endsWith(".cer") || !keyFile.name.toLowerCase().endsWith(".key")) {
      return NextResponse.json(
        { error: "Los archivos deben tener extensión .cer y .key válidos del SAT." },
        { status: 400 }
      );
    }

    const userKey = getFacturapiUserKey();
    if (!userKey) {
      return NextResponse.json(
        {
          code: "FACTURAPI_NOT_CONFIGURED",
          error:
            "FACTURAPI_USER_KEY no está configurada en Vercel todavía. Agrégala para activar la Bóveda CSD.",
        },
        { status: 503 }
      );
    }

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Service role client unavailable." }, { status: 500 });
    }

    const writeGuard = await assertTenantWritableServer(admin, perfil.empresa_id);
    if (!writeGuard.ok) {
      return NextResponse.json({ error: writeGuard.error }, { status: writeGuard.status });
    }

    const { data: fiscal } = await admin
      .from("tenant_fiscal_config")
      .select("facturapi_org_id, rfc")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    if (!fiscal?.facturapi_org_id) {
      return NextResponse.json(
        { error: "Guarda primero tus datos fiscales (RFC, Razón Social, CP) antes de subir los sellos CSD." },
        { status: 409 }
      );
    }

    // Subir CSD directamente a Facturapi (la contraseña NUNCA se guarda en Supabase)
    const uploadForm = new FormData();
    uploadForm.append("cer", cerFile, cerFile.name);
    uploadForm.append("key", keyFile, keyFile.name);
    uploadForm.append("password", password);

    const orgResp = await facturapiRequest<{
      certificate?: {
        has_certificate?: boolean;
        expires_at?: string;
        serial_number?: string;
      };
    }>(userKey, `/organizations/${fiscal.facturapi_org_id}/certificate`, {
      method: "PUT",
      body: uploadForm,
    });

    // Obtener llave LIVE de la organización tras validar el CSD
    const liveKeyRes = await facturapiRequest<{ key?: string }>(
      userKey,
      `/organizations/${fiscal.facturapi_org_id}/apikeys/live`,
      { method: "POST" }
    ).catch(() => ({ key: undefined }));

    const liveKey = typeof liveKeyRes === "string" ? liveKeyRes : liveKeyRes?.key || null;
    const expiresAt = orgResp?.certificate?.expires_at || null;
    const serialNumber = orgResp?.certificate?.serial_number || null;

    if (liveKey) {
      await saveFacturapiSecretKey(admin, perfil.empresa_id, "LIVE", liveKey);
    }

    await admin
      .from("tenant_fiscal_config")
      .update({
        csd_cargado: true,
        csd_vigencia_hasta: expiresAt,
        csd_no_certificado: serialNumber,
        updated_at: new Date().toISOString(),
      })
      .eq("empresa_id", perfil.empresa_id);

    await admin.from("tenant_integrations").upsert(
      {
        empresa_id: perfil.empresa_id,
        provider: "CFDI_FACTURAPI",
        estatus: "CONECTADO",
        config_publica: {
          rfc: fiscal.rfc,
          csd_cargado: true,
          csd_vigencia_hasta: expiresAt,
        },
        ultima_verificacion_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );

    return NextResponse.json({
      ok: true,
      csd_cargado: true,
      csd_vigencia_hasta: expiresAt,
      csd_no_certificado: serialNumber,
    });
  } catch (err: unknown) {
    console.error("CSD upload error:", err);
    const message = err instanceof Error ? err.message : "No se pudieron validar los sellos CSD.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
