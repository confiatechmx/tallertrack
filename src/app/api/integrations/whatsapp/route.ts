import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import {
  buildWaMeUrl,
  sendMetaWabaTemplateMessage,
  sendMetaWabaTextMessage,
} from "@/lib/whatsappDual";
import {
  assertTenantWritableServer,
  isOperationalCashierRole,
  isTenantAdminRole,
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

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa." }, { status: 403 });
    }

    const { data: integration } = await supabase
      .from("tenant_integrations")
      .select("estatus, config_publica, ultima_verificacion_at")
      .eq("empresa_id", perfil.empresa_id)
      .eq("provider", "WHATSAPP_WABA")
      .maybeSingle();

    const cfg = (integration?.config_publica || {}) as {
      mode?: string;
      phone_number_id?: string;
      waba_id?: string;
      display_phone?: string;
    };

    return NextResponse.json({
      mode: integration?.estatus === "CONECTADO" && cfg.phone_number_id ? "META_WABA_CLOUD" : "WA_ME_MANUAL",
      estatus: integration?.estatus || "NO_CONFIGURADO",
      phoneNumberId: cfg.phone_number_id || "",
      wabaId: cfg.waba_id || "",
      displayPhone: cfg.display_phone || "",
      ultimaVerificacion: integration?.ultima_verificacion_at || null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error cargando WhatsApp.";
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

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: "save_config" | "disconnect" | "send_message";
      phoneNumberId?: string;
      wabaId?: string;
      displayPhone?: string;
      accessToken?: string;
      toPhone?: string;
      text?: string;
      templateName?: string;
      templateLang?: string;
      bodyParams?: string[];
    };

    const action = body.action || "save_config";
    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Service role unavailable." }, { status: 500 });
    }

    const writeGuard = await assertTenantWritableServer(admin, perfil.empresa_id);
    if (!writeGuard.ok) {
      return NextResponse.json({ error: writeGuard.error }, { status: writeGuard.status });
    }

    if (action === "send_message") {
      if (!isOperationalCashierRole(perfil.rol) && !isTenantAdminRole(perfil.rol)) {
        return NextResponse.json(
          { error: "Permisos insuficientes para enviar mensajes de WhatsApp." },
          { status: 403 }
        );
      }

      const toPhone = String(body.toPhone || "").trim();
      const text = String(body.text || "").trim();
      const templateName = String(body.templateName || "").trim();
      const templateLang = String(body.templateLang || "es_MX").trim();
      const bodyParams = Array.isArray(body.bodyParams)
        ? body.bodyParams.map((p) => String(p ?? ""))
        : undefined;

      if (!toPhone || (!text && !templateName)) {
        return NextResponse.json(
          { error: "Teléfono y mensaje (o plantilla WABA) son obligatorios." },
          { status: 400 }
        );
      }

      const [{ data: integ }, { data: secretRow }] = await Promise.all([
        admin
          .from("tenant_integrations")
          .select("estatus, config_publica")
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "WHATSAPP_WABA")
          .maybeSingle(),
        admin
          .from("tenant_integration_secrets")
          .select("access_token")
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "WHATSAPP_WABA")
          .maybeSingle(),
      ]);

      const cfg = (integ?.config_publica || {}) as { phone_number_id?: string };
      if (integ?.estatus === "CONECTADO" && cfg.phone_number_id && secretRow?.access_token) {
        const sent = templateName
          ? await sendMetaWabaTemplateMessage({
              phoneNumberId: cfg.phone_number_id,
              accessToken: secretRow.access_token,
              toPhone,
              templateName,
              languageCode: templateLang,
              bodyParams,
            })
          : await sendMetaWabaTextMessage({
              phoneNumberId: cfg.phone_number_id,
              accessToken: secretRow.access_token,
              toPhone,
              text,
            });
        if (!sent.ok) {
          return NextResponse.json(
            {
              ok: false,
              mode: "META_WABA_CLOUD",
              error: sent.error,
              fallbackWaMeUrl: buildWaMeUrl(toPhone, text),
            },
            { status: 502 }
          );
        }
        return NextResponse.json({
          ok: true,
          mode: "META_WABA_CLOUD",
          messageId: sent.messageId || null,
        });
      }

      // Modo Starter ($0): devolver enlace wa.me listo
      return NextResponse.json({
        ok: true,
        mode: "WA_ME_MANUAL",
        waMeUrl: buildWaMeUrl(toPhone, text),
      });
    }

    // Acciones de configuración requieren Admin/Dueño/SuperAdmin
    if (!isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede configurar WhatsApp Business." },
        { status: 403 }
      );
    }

    if (action === "disconnect") {
      await Promise.all([
        admin
          .from("tenant_integration_secrets")
          .delete()
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "WHATSAPP_WABA"),
        admin.from("tenant_integrations").upsert(
          {
            empresa_id: perfil.empresa_id,
            provider: "WHATSAPP_WABA",
            estatus: "NO_CONFIGURADO",
            config_publica: { mode: "WA_ME_MANUAL" },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "empresa_id,provider" }
        ),
      ]);
      return NextResponse.json({ ok: true, mode: "WA_ME_MANUAL" });
    }

    // save_config
    const phoneNumberId = String(body.phoneNumberId || "").trim();
    const wabaId = String(body.wabaId || "").trim();
    const displayPhone = String(body.displayPhone || "").trim();
    let accessToken = String(body.accessToken || "").trim();

    if (!accessToken) {
      const { data: existingSecret } = await admin
        .from("tenant_integration_secrets")
        .select("access_token")
        .eq("empresa_id", perfil.empresa_id)
        .eq("provider", "WHATSAPP_WABA")
        .maybeSingle();
      accessToken = existingSecret?.access_token || "";
    }

    if (!phoneNumberId || !accessToken) {
      return NextResponse.json(
        { error: "Phone Number ID y Access Token de Meta Cloud API son obligatorios." },
        { status: 400 }
      );
    }

    await admin.from("tenant_integration_secrets").upsert(
      {
        empresa_id: perfil.empresa_id,
        provider: "WHATSAPP_WABA",
        access_token: accessToken,
        extra_secrets: { waba_id: wabaId || null },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );

    await admin.from("tenant_integrations").upsert(
      {
        empresa_id: perfil.empresa_id,
        provider: "WHATSAPP_WABA",
        estatus: "CONECTADO",
        config_publica: {
          mode: "META_WABA_CLOUD",
          phone_number_id: phoneNumberId,
          waba_id: wabaId || null,
          display_phone: displayPhone || null,
        },
        ultima_verificacion_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );

    return NextResponse.json({ ok: true, mode: "META_WABA_CLOUD" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error en integración WhatsApp.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
