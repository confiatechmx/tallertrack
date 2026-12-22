import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { emitTallerTrackPulse } from "@/lib/pulse";

/**
 * Webhook de Mercado Pago Point (verificación HMAC SHA-256 fail-closed).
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
    data?: { id?: string };
  };

  void emitTallerTrackPulse("MP_POINT_WEBHOOK", "INFO", {
    type: body.type || null,
    action: body.action || null,
    data_id: body.data?.id || dataId || null,
  });

  return NextResponse.json({ ok: true, received: true });
}
