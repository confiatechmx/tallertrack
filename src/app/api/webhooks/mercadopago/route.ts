import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { emitTallerTrackPulse } from "@/lib/pulse";
import { getTenantIntegrationSecret } from "@/lib/server/tenantGuard";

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

  // Protección anti-replay: ventana máxima ±5 minutos
  const tsNum = Number(ts);
  const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
    return NextResponse.json({ ok: false, error: "Stale webhook timestamp" }, { status: 401 });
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
  // Solo conciliar cuando el evento incluye referencia a una orden TallerTrack (`TT-<uuid>` o `<uuid>`)
  if (mpRefId && extRef) {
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
        // Verificar estado y monto REAL contra la API de Mercado Pago usando el token cifrado del tenant
        let verifiedApproved = statusUpper === "FINISHED" || statusUpper === "APPROVED";
        let amountMxn = 0;

        try {
          const mpToken = await getTenantIntegrationSecret(admin, orden.empresa_id, "MERCADO_PAGO_POINT");
          if (mpToken) {
            const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpRefId)}`, {
              headers: { Authorization: `Bearer ${mpToken}` },
              signal: AbortSignal.timeout(10_000),
            });
            if (mpRes.ok) {
              const mpPayment = (await mpRes.json()) as {
                status?: string;
                transaction_amount?: number;
              };
              verifiedApproved = String(mpPayment.status || "").toLowerCase() === "approved";
              amountMxn = Number(mpPayment.transaction_amount || 0);
            }
          }
        } catch (mpErr) {
          console.error("[webhooks/mercadopago] Error verificando pago en API MP:", mpErr);
        }

        if (verifiedApproved && amountMxn > 0) {
          const { data: existingPago } = await admin
            .from("pagos_orden")
            .select("id")
            .eq("empresa_id", orden.empresa_id)
            .eq("external_transaction_id", mpRefId)
            .is("deleted_at", null)
            .maybeSingle();

          if (!existingPago) {
            const { data: rpcRes, error: rpcErr } = await admin.rpc("fn_registrar_pagos_orden_multi", {
              p_orden_id: orden.id,
              p_sucursal_id: orden.sucursal_id,
              p_pagos: [
                {
                  metodo: "Mercado Pago",
                  proveedor_pago: "Mercado Pago",
                  monto_total: amountMxn,
                  metodo_detalle: "Terminal Mercado Pago Point",
                  referencia: mpRefId,
                },
              ],
            });
            if (rpcErr || !(rpcRes as { success?: boolean } | null)?.success) {
              console.error("[webhooks/mercadopago] Error registrando pago conciliado:", rpcErr || rpcRes);
              return NextResponse.json({ ok: false, error: "Reconciliation failed" }, { status: 500 });
            }
            // Guardar external_transaction_id para idempotencia estricta
            await admin
              .from("pagos_orden")
              .update({ external_transaction_id: mpRefId })
              .eq("orden_servicio_id", orden.id)
              .eq("referencia", mpRefId)
              .is("external_transaction_id", null);

            reconciledOrderId = orden.id;
          }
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
