import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import {
  computeCsdExpiryAlert,
  ensureFacturapiOrganization,
  getFacturapiUserKey,
} from "@/lib/facturapi";
import {
  assertTenantWritableServer,
  getFacturapiSecretKey,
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

export async function GET() {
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
      return NextResponse.json({ error: "No autorizado." }, { status: 403 });
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [{ data: config }, { data: facturas }, { count: timbresMesCount }, { data: empresa }] =
      await Promise.all([
        supabase
          .from("tenant_fiscal_config")
          .select(
            "empresa_id, facturapi_org_id, modo, rfc, razon_social, regimen_fiscal, codigo_postal, serie_cfdi, iva_frontera, csd_cargado, csd_no_certificado, csd_vigencia_hasta, autofactura_activa, autofactura_dias_limite, updated_at"
          )
          .eq("empresa_id", perfil.empresa_id)
          .maybeSingle(),
        supabase
          .from("facturas_cfdi")
          .select(
            "id, orden_id, tipo, uuid_sat, serie, folio, rfc_receptor, razon_social_receptor, total, estatus, modo, pdf_url, xml_url, verification_url, created_at"
          )
          .eq("empresa_id", perfil.empresa_id)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("facturas_cfdi")
          .select("id", { count: "exact", head: true })
          .eq("empresa_id", perfil.empresa_id)
          .eq("estatus", "TIMBRADA")
          .gte("created_at", monthStart.toISOString()),
        supabase
          .from("empresas")
          .select("nombre_comercial, rfc")
          .eq("id", perfil.empresa_id)
          .maybeSingle(),
      ]);

    const timbresMes = timbresMesCount ?? 0;

    const csdAlert = computeCsdExpiryAlert(
      config?.csd_vigencia_hasta,
      Boolean(config?.csd_cargado)
    );

    return NextResponse.json({
      facturapiConfigured: Boolean(getFacturapiUserKey()),
      empresaNombre: empresa?.nombre_comercial || "",
      empresaRfc: empresa?.rfc || "",
      config: config || null,
      csdAlert,
      timbresMes,
      facturas: facturas || [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error cargando configuración fiscal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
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
        { error: "Solo el dueño o administrador puede configurar la bóveda fiscal." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      rfc?: string;
      razon_social?: string;
      regimen_fiscal?: string;
      codigo_postal?: string;
      serie_cfdi?: string;
      iva_frontera?: boolean;
      modo?: string;
      autofactura_activa?: boolean;
      autofactura_dias_limite?: number;
    };

    const rfc = String(body.rfc || "").trim().toUpperCase();
    const razonSocial = String(body.razon_social || "").trim().toUpperCase();
    const regimenFiscal = String(body.regimen_fiscal || "601").trim();
    const codigoPostal = String(body.codigo_postal || "").trim();
    const serieCfdi = String(body.serie_cfdi || "TT").trim().toUpperCase().slice(0, 10) || "TT";
    const modo = body.modo === "LIVE" ? "LIVE" : "TEST";

    if (!rfc || rfc.length < 12 || !razonSocial || !codigoPostal || codigoPostal.length !== 5) {
      return NextResponse.json(
        { error: "RFC (12-13 caracteres), Razón Social y Código Postal (5 dígitos) son obligatorios." },
        { status: 400 }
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

    const [{ data: existing }, { data: empresa }, existingTestKey] = await Promise.all([
      admin
        .from("tenant_fiscal_config")
        .select("facturapi_org_id, csd_cargado")
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle(),
      admin
        .from("empresas")
        .select("nombre_comercial")
        .eq("id", perfil.empresa_id)
        .maybeSingle(),
      getFacturapiSecretKey(admin, perfil.empresa_id, "TEST"),
    ]);

    if (modo === "LIVE" && !existing?.csd_cargado) {
      return NextResponse.json(
        { error: "Carga tus sellos digitales CSD (.cer y .key) antes de activar el modo Producción (LIVE)." },
        { status: 409 }
      );
    }

    let orgId = existing?.facturapi_org_id || null;
    let testKey = existingTestKey;
    let facturapiSynced = false;

    const userKey = getFacturapiUserKey();
    if (userKey) {
      try {
        const synced = await ensureFacturapiOrganization({
          userKey,
          existingOrgId: orgId,
          nombreComercial: empresa?.nombre_comercial || razonSocial,
          razonSocial,
          rfc,
          regimenFiscal,
          codigoPostal,
        });
        orgId = synced.orgId;
        if (synced.testKey) {
          testKey = synced.testKey;
          await saveFacturapiSecretKey(admin, perfil.empresa_id, "TEST", testKey);
        }
        facturapiSynced = true;
      } catch (err) {
        console.error("Facturapi org sync warning:", err);
      }
    }

    const { error: upsertErr } = await admin.from("tenant_fiscal_config").upsert(
      {
        empresa_id: perfil.empresa_id,
        facturapi_org_id: orgId,
        modo,
        rfc,
        razon_social: razonSocial,
        regimen_fiscal: regimenFiscal,
        codigo_postal: codigoPostal,
        serie_cfdi: serieCfdi,
        iva_frontera: Boolean(body.iva_frontera),
        autofactura_activa: body.autofactura_activa !== false,
        autofactura_dias_limite: Math.min(90, Math.max(1, Number(body.autofactura_dias_limite) || 30)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id" }
    );

    if (upsertErr) throw upsertErr;

    // Sincronizar tasa_iva en empresas para que recibos impresos (Carta/80mm) coincidan con CFDI 4.0
    await admin
      .from("empresas")
      .update({ tasa_iva: body.iva_frontera ? 8 : 16 })
      .eq("id", perfil.empresa_id);

    await admin.from("tenant_integrations").upsert(
      {
        empresa_id: perfil.empresa_id,
        provider: "CFDI_FACTURAPI",
        estatus: existing?.csd_cargado || facturapiSynced ? "CONECTADO" : "PAUSADO",
        config_publica: {
          rfc,
          modo,
          iva_frontera: Boolean(body.iva_frontera),
          csd_cargado: Boolean(existing?.csd_cargado),
        },
        ultima_verificacion_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );

    return NextResponse.json({
      ok: true,
      facturapiSynced,
      facturapiConfigured: Boolean(userKey),
      orgId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "No se pudo guardar la configuración fiscal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
