import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { emitTallerTrackPulse } from "@/lib/pulse";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Webhook de Mercado Pago Point (verificación HMAC SHA-256 fail-closed + conciliación idempotente).
 * Si MERCADO_PAGO_WEBHOOK_SECRET no está configurada, responde 503 sin aprobar pagos.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      {
        ok: false,
        error: "WEBHOOK_NOT_CONFIGURED",
        message: "Configura MERCADO_PAGO_WEBHOOK_SECRET para activar la conciliación automática Point.",
      },
      { status: 503 }
    );
  }

  const xSignature = req.headers.get("x-signature") || "";
  const xRequestId = req.headers.get("x-request-id") || "";
  const dataId = req.nextUrl.searchParams.get("data.id") || "";

  const parts = Object.fromEntries(
    xSignature.split(",").map((kv) => {
      const [k, v] = kv.trim().split("=");
      return [k, v];
    })
  );

  const ts = parts.ts;
  const v1 = parts.v1;

  if (!ts || !v1) {
    return NextResponse.json({ ok: false, error: "Missing x-signature components" }, { status: 400 });
  }

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");

  const valid =
    expected.length === v1.length &&
    crypto.timingSafeEqual(Buffer.from(expected, "utf8"), Buffer.from(v1, "utf8"));

  if (!valid) {
    return NextResponse.json({ ok: false, error: "Invalid HMAC signature" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    type?: string;
    action?: string;
    data?: {
      id?: string;
      status?: string;
      amount?: number;
      external_reference?: string;
      additional_info?: { external_reference?: string };
    };
  };

  const mpRefId = String(body.data?.id || dataId || "").trim();
  const extRef = String(
    body.data?.external_reference || body.data?.additional_info?.external_reference || ""
  ).trim();
  const statusUpper = String(body.data?.status || body.action || "").toUpperCase();

  let reconciledOrderId: string | null = null;
  const isApproved =
    statusUpper.includes("FINISHED") ||
    statusUpper.includes("APPROVED") ||
    statusUpper.includes("PAYMENT.CREATED") ||
    statusUpper.includes("PAYMENT.UPDATED");

  // Conciliación idempotente cuando el evento incluye referencia a una orden TallerTrack (`tt_<uuid>` o `<uuid>`)
  if (isApproved && mpRefId && extRef) {
    const uuidMatch = extRef.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const ordenId = uuidMatch ? uuidMatch[0] : null;
    const admin = getAdminSupabase();

    if (ordenId && admin) {
      const { data: orden } = await admin
        .from("ordenes_servicio")
        .select("id, empresa_id, sucursal_id")
        .eq("id", ordenId)
        .maybeSingle();

      if (orden) {
        const { data: existingPago } = await admin
          .from("pagos_orden")
          .select("id")
          .eq("orden_servicio_id", orden.id)
          .eq("referencia_externa", mpRefId)
          .is("deleted_at", null)
          .maybeSingle();

        const rawAmount = Number(body.data?.amount || 0);
        const amountMxn = rawAmount > 0 ? (rawAmount >= 100 && Number.isInteger(rawAmount) ? rawAmount / 100 : rawAmount) : 0;

        if (!existingPago && amountMxn > 0) {
          await admin.from("pagos_orden").insert({
            empresa_id: orden.empresa_id,
            sucursal_id: orden.sucursal_id,
            orden_servicio_id: orden.id,
            monto_total: amountMxn,
            proveedor_pago: "Mercado Pago",
            metodo_detalle: "Terminal Mercado Pago Point",
            referencia_externa: mpRefId,
            estatus: "Aprobado",
            fecha_pago: new Date().toISOString(),
          });
          reconciledOrderId = orden.id;
        }
      }
    }
  }

  void emitTallerTrackPulse("MP_POINT_WEBHOOK", "INFO", {
    type: body.type || null,
    action: body.action || null,
    data_id: mpRefId || null,
    reconciled_order_id: reconciledOrderId,
  });

  return NextResponse.json({
    ok: true,
    received: true,
    reconciledOrderId,
  });
}
