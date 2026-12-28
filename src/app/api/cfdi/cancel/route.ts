import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import { facturapiRequest } from "@/lib/facturapi";
import { assertTenantWritableServer, getFacturapiSecretKey } from "@/lib/server/tenantGuard";

const VALID_SAT_MOTIVES = new Set(["01", "02", "03", "04"]);

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * POST /api/cfdi/cancel
 * Cancela un CFDI 4.0 ante el SAT vía Facturapi exigiendo motivo SAT (01-04).
 * - Motivo 01 requiere UUID de sustitución (`substitution`).
 * - Solo administradores/dueños del tenant; actualiza `facturas_cfdi.estatus` para desbloquear refacturación.
 */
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
      .select("empresa_id, rol, nombre")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id) {
      return NextResponse.json({ error: "Perfil sin empresa asignada." }, { status: 403 });
    }

    if (!isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede cancelar facturas CFDI 4.0 ante el SAT." },
        { status: 403 }
      );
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
      facturaId?: string;
      motive?: string;
      substitution?: string;
    };

    const facturaId = String(body.facturaId || "").trim();
    const motive = String(body.motive || "").trim();
    const substitution = String(body.substitution || "").trim();

    if (!facturaId) {
      return NextResponse.json({ error: "facturaId es obligatorio." }, { status: 400 });
    }
    if (!VALID_SAT_MOTIVES.has(motive)) {
      return NextResponse.json(
        { error: "Motivo de cancelación SAT inválido. Valores permitidos: 01, 02, 03 o 04." },
        { status: 400 }
      );
    }
    if (motive === "01" && !substitution) {
      return NextResponse.json(
        { error: "El motivo SAT 01 requiere el UUID de la factura sustituta (substitution)." },
        { status: 400 }
      );
    }

    const [{ data: factura }, { data: fiscal }] = await Promise.all([
      admin
        .from("facturas_cfdi")
        .select("*")
        .eq("id", facturaId)
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle(),
      admin
        .from("tenant_fiscal_config")
        .select("modo")
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle(),
    ]);

    if (!factura) {
      return NextResponse.json({ error: "Factura no encontrada en tu taller." }, { status: 404 });
    }
    if (factura.estatus === "CANCELADA") {
      return NextResponse.json({ ok: true, alreadyCanceled: true, factura });
    }
    if (!factura.facturapi_invoice_id) {
      return NextResponse.json({ error: "La factura no tiene ID de Facturapi asociado." }, { status: 409 });
    }

    const modo: "LIVE" | "TEST" = fiscal?.modo === "LIVE" ? "LIVE" : "TEST";
    const apiKey = await getFacturapiSecretKey(admin, perfil.empresa_id, modo);
    if (!apiKey) {
      return NextResponse.json(
        { error: "Llave de Facturapi no disponible para cancelar este comprobante." },
        { status: 409 }
      );
    }

    const qs = new URLSearchParams({ motive });
    if (motive === "01" && substitution) {
      qs.set("substitution", substitution);
    }

    const cancelRes = await facturapiRequest<{
      status?: string;
      cancellation_status?: string;
    }>(apiKey, `/invoices/${factura.facturapi_invoice_id}?${qs.toString()}`, {
      method: "DELETE",
    });

    const isPending =
      cancelRes.cancellation_status === "pending" || cancelRes.status === "pending";
    const nextStatus = isPending ? "CANCELACION_PENDIENTE" : "CANCELADA";

    const { data: updated, error: updateErr } = await admin
      .from("facturas_cfdi")
      .update({ estatus: nextStatus })
      .eq("id", factura.id)
      .eq("empresa_id", perfil.empresa_id)
      .select()
      .single();

    if (updateErr) {
      console.error("[cfdi/cancel] Error actualizando estatus local:", updateErr);
      return NextResponse.json(
        {
          error: "El CFDI se solicitó para cancelación en el SAT, pero falló la actualización local.",
          satStatus: nextStatus,
        },
        { status: 500 }
      );
    }

    // Si era Factura Global cancelada, liberar las órdenes ligadas
    if (factura.tipo === "GLOBAL" && nextStatus === "CANCELADA") {
      await admin
        .from("ordenes_servicio")
        .update({ factura_global_id: null })
        .eq("empresa_id", perfil.empresa_id)
        .eq("factura_global_id", factura.id);
    }

    try {
      await admin.from("audit_logs").insert({
        empresa_id: perfil.empresa_id,
        actor_id: user.id,
        actor_nombre: perfil.nombre || user.email || "Administrador",
        actor_rol: perfil.rol || "Administrador",
        entity_type: "facturas_cfdi",
        entity_id: factura.id,
        action: "CANCEL_CFDI",
        severity: "WARNING",
        summary: `Cancelación CFDI 4.0 (${factura.uuid_sat || factura.id}) con motivo SAT ${motive} → ${nextStatus}`,
      });
    } catch {
      // No bloquear respuesta si falla audit log
    }

    return NextResponse.json({
      ok: true,
      estatus: nextStatus,
      factura: updated,
      warning72h:
        nextStatus === "CANCELACION_PENDIENTE"
          ? "La cancelación quedó pendiente de aceptación del receptor en Buzón Tributario (plazo SAT: 72 horas)."
          : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error cancelando CFDI 4.0.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
