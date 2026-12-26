import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import { MercadoPagoPointAdapter } from "@/lib/paymentTerminal";
import {
  assertTenantWritableServer,
  isOperationalCashierRole,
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
      .select("empresa_id")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa." }, { status: 403 });
    }

    const { data: integ } = await supabase
      .from("tenant_integrations")
      .select("estatus, config_publica, ultima_verificacion_at")
      .eq("empresa_id", perfil.empresa_id)
      .eq("provider", "MERCADO_PAGO_POINT")
      .maybeSingle();

    const cfg = (integ?.config_publica || {}) as {
      device_id?: string;
      device_name?: string;
    };

    return NextResponse.json({
      provider: "MERCADO_PAGO_POINT",
      estatus: integ?.estatus || "NO_CONFIGURADO",
      deviceId: cfg.device_id || "",
      deviceName: cfg.device_name || "",
      ultimaVerificacion: integ?.ultima_verificacion_at || null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error cargando terminal POS.";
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

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Service role unavailable." }, { status: 500 });
    }

    const writeGuard = await assertTenantWritableServer(admin, perfil.empresa_id);
    if (!writeGuard.ok) {
      return NextResponse.json({ error: writeGuard.error }, { status: writeGuard.status });
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: "save_config" | "disconnect" | "list_devices" | "send_to_terminal" | "check_status" | "cancel_intent";
      accessToken?: string;
      deviceId?: string;
      deviceName?: string;
      amountMxn?: number;
      ordenId?: string;
      folio?: string;
      description?: string;
      intentId?: string;
    };

    const action = body.action || "save_config";

    // Acciones operativas en Caja POS (solo cajeros/recepción/admins — nunca mecánicos de bahía)
    if (action === "send_to_terminal" || action === "check_status" || action === "cancel_intent") {
      if (!isOperationalCashierRole(perfil.rol)) {
        return NextResponse.json(
          { error: "Tu rol no tiene permisos para operar la terminal POS." },
          { status: 403 }
        );
      }

      const [{ data: integ }, { data: secretRow }] = await Promise.all([
        admin
          .from("tenant_integrations")
          .select("estatus, config_publica")
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "MERCADO_PAGO_POINT")
          .maybeSingle(),
        admin
          .from("tenant_integration_secrets")
          .select("access_token")
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "MERCADO_PAGO_POINT")
          .maybeSingle(),
      ]);

      const cfg = (integ?.config_publica || {}) as { device_id?: string };
      const token = secretRow?.access_token;
      const targetDevice = isBillingAdminRole(perfil.rol) && body.deviceId ? body.deviceId : cfg.device_id;

      if (!token || !targetDevice) {
        return NextResponse.json(
          {
            code: "POS_TERMINAL_NOT_CONFIGURED",
            error: "Conecta primero tu terminal Mercado Pago Point en Configuración → Integraciones.",
          },
          { status: 503 }
        );
      }

      if (action === "send_to_terminal") {
        const amount = Number(body.amountMxn || 0);
        if (amount <= 0) {
          return NextResponse.json({ error: "Monto inválido." }, { status: 400 });
        }
        const res = await MercadoPagoPointAdapter.createPaymentIntent(token, {
          deviceId: targetDevice,
          amountMxn: amount,
          ordenId: String(body.ordenId || "pos"),
          folio: String(body.folio || "0"),
          description: String(body.description || `Cobro Orden #${body.folio || "POS"}`),
        });
        return NextResponse.json(res, { status: res.ok ? 200 : 502 });
      }

      if (action === "check_status") {
        if (!body.intentId) {
          return NextResponse.json({ error: "Falta intentId." }, { status: 400 });
        }
        const res = await MercadoPagoPointAdapter.getPaymentIntentStatus(token, body.intentId);
        return NextResponse.json(res, { status: res.ok ? 200 : 502 });
      }

      if (!body.intentId) {
        return NextResponse.json({ error: "Falta intentId." }, { status: 400 });
      }
      const res = await MercadoPagoPointAdapter.cancelPaymentIntent(token, targetDevice, body.intentId);
      return NextResponse.json(res, { status: res.ok ? 200 : 502 });
    }

    // Acciones de configuración requieren Admin/Dueño/SuperAdmin
    if (!isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede configurar terminales POS." },
        { status: 403 }
      );
    }

    if (action === "list_devices") {
      let token = String(body.accessToken || "").trim();
      if (!token) {
        const { data: secretRow } = await admin
          .from("tenant_integration_secrets")
          .select("access_token")
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "MERCADO_PAGO_POINT")
          .maybeSingle();
        token = secretRow?.access_token || "";
      }
      if (!token) {
        return NextResponse.json({ error: "Ingresa tu Access Token de Mercado Pago." }, { status: 400 });
      }
      const res = await MercadoPagoPointAdapter.listDevices(token);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    if (action === "disconnect") {
      await Promise.all([
        admin
          .from("tenant_integration_secrets")
          .delete()
          .eq("empresa_id", perfil.empresa_id)
          .eq("provider", "MERCADO_PAGO_POINT"),
        admin.from("tenant_integrations").upsert(
          {
            empresa_id: perfil.empresa_id,
            provider: "MERCADO_PAGO_POINT",
            estatus: "NO_CONFIGURADO",
            config_publica: {},
            updated_at: new Date().toISOString(),
          },
          { onConflict: "empresa_id,provider" }
        ),
      ]);
      return NextResponse.json({ ok: true });
    }

    // save_config
    const accessToken = String(body.accessToken || "").trim();
    const deviceId = String(body.deviceId || "").trim();
    const deviceName = String(body.deviceName || "").trim();

    if (!deviceId) {
      return NextResponse.json({ error: "Selecciona o ingresa el ID de tu terminal Point." }, { status: 400 });
    }

    if (accessToken) {
      await admin.from("tenant_integration_secrets").upsert(
        {
          empresa_id: perfil.empresa_id,
          provider: "MERCADO_PAGO_POINT",
          access_token: accessToken,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "empresa_id,provider" }
      );
    }

    await admin.from("tenant_integrations").upsert(
      {
        empresa_id: perfil.empresa_id,
        provider: "MERCADO_PAGO_POINT",
        estatus: "CONECTADO",
        config_publica: {
          device_id: deviceId,
          device_name: deviceName || `Point ${deviceId.slice(-8)}`,
        },
        ultima_verificacion_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "empresa_id,provider" }
    );

    return NextResponse.json({ ok: true, deviceId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error en integración Mercado Pago Point.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
