import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  buildCfdiInvoicePayload,
  computeTaxRate,
  facturapiRequest,
  mapPaymentMethodToSatForm,
} from "@/lib/facturapi";
import { emitTallerTrackPulse } from "@/lib/pulse";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(req: NextRequest) {
  try {
    const ordenId = req.nextUrl.searchParams.get("ordenId")?.trim() || "";
    const folioParam = req.nextUrl.searchParams.get("folio")?.trim() || "";

    if (!ordenId || !folioParam) {
      return NextResponse.json(
        { error: "Escanea el código QR completo de tu recibo para autofacturar." },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Servicio no disponible." }, { status: 500 });
    }

    const { data: orden } = await admin
      .from("ordenes_servicio")
      .select("id, folio, total, fecha_ingreso, empresa_id")
      .eq("id", ordenId)
      .maybeSingle();

    if (!orden || String(orden.folio || "") !== folioParam) {
      return NextResponse.json(
        { error: "No encontramos una nota de servicio válida con esos datos." },
        { status: 404 }
      );
    }

    const [{ data: empresa }, { data: fiscal }, { data: existing }] = await Promise.all([
      admin
        .from("empresas")
        .select("nombre_comercial, logo_url, color_primario")
        .eq("id", orden.empresa_id)
        .maybeSingle(),
      admin
        .from("tenant_fiscal_config")
        .select("autofactura_activa, autofactura_dias_limite, iva_frontera, modo, csd_cargado")
        .eq("empresa_id", orden.empresa_id)
        .maybeSingle(),
      admin
        .from("facturas_cfdi")
        .select("id, uuid_sat, serie, folio, rfc_receptor, total, verification_url, created_at")
        .eq("orden_id", orden.id)
        .eq("estatus", "TIMBRADA")
        .maybeSingle(),
    ]);

    const diasLimite = fiscal?.autofactura_dias_limite || 30;
    const diasTranscurridos = Math.floor(
      (Date.now() - new Date(orden.fecha_ingreso).getTime()) / (24 * 60 * 60 * 1000)
    );
    const dentroDePlazo = diasTranscurridos <= diasLimite;

    return NextResponse.json({
      taller: {
        nombre: empresa?.nombre_comercial || "Taller",
        logoUrl: empresa?.logo_url || null,
        colorPrimario: empresa?.color_primario || "#1C3EFF",
      },
      orden: {
        id: orden.id,
        folio: orden.folio,
        total: Number(orden.total || 0),
        fecha: orden.fecha_ingreso,
      },
      autofacturaDisponible: Boolean(fiscal?.autofactura_activa && dentroDePlazo),
      dentroDePlazo,
      diasLimite,
      ivaFrontera: Boolean(fiscal?.iva_frontera),
      facturaExistente: existing || null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error consultando orden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      ordenId?: string;
      folio?: string;
      rfc?: string;
      razonSocial?: string;
      regimenFiscal?: string;
      codigoPostal?: string;
      usoCfdi?: string;
      email?: string;
    };

    const ordenId = String(body.ordenId || "").trim();
    const folioParam = String(body.folio || "").trim();
    const rfc = String(body.rfc || "").trim().toUpperCase();
    const razonSocial = String(body.razonSocial || "").trim().toUpperCase();
    const regimenFiscal = String(body.regimenFiscal || "616").trim();
    const codigoPostal = String(body.codigoPostal || "").trim();
    const usoCfdi = String(body.usoCfdi || "G03").trim().toUpperCase();
    const email = String(body.email || "").trim();

    if (!ordenId || !folioParam || rfc.length < 12 || !razonSocial || codigoPostal.length !== 5) {
      return NextResponse.json(
        { error: "Completa RFC (12-13 caracteres), Razón Social y Código Postal (5 dígitos)." },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Servicio no disponible." }, { status: 500 });
    }

    const { data: orden } = await admin
      .from("ordenes_servicio")
      .select("id, folio, total, fecha_ingreso, empresa_id")
      .eq("id", ordenId)
      .maybeSingle();

    if (!orden || String(orden.folio || "") !== folioParam) {
      return NextResponse.json({ error: "Nota de servicio no válida." }, { status: 404 });
    }

    const [{ data: fiscal }, { data: existing }, { data: pagos }] = await Promise.all([
      admin.from("tenant_fiscal_config").select("*").eq("empresa_id", orden.empresa_id).maybeSingle(),
      admin
        .from("facturas_cfdi")
        .select("id, uuid_sat")
        .eq("orden_id", orden.id)
        .eq("estatus", "TIMBRADA")
        .maybeSingle(),
      admin
        .from("pagos_orden")
        .select("proveedor_pago, metodo_detalle")
        .eq("orden_id", orden.id)
        .limit(1),
    ]);

    if (existing) {
      return NextResponse.json(
        { error: "Esta nota ya fue facturada previamente." },
        { status: 409 }
      );
    }

    if (!fiscal?.autofactura_activa) {
      return NextResponse.json(
        { error: "La autofacturación en línea no está habilitada para este taller." },
        { status: 403 }
      );
    }

    const apiKey =
      fiscal.modo === "LIVE" ? fiscal.facturapi_api_key_live : fiscal.facturapi_api_key_test;

    if (!apiKey) {
      return NextResponse.json(
        {
          code: "FACTURAPI_NOT_CONFIGURED",
          error:
            "El taller aún está completando la activación de sus sellos fiscales. Solicita tu factura directamente en mostrador.",
        },
        { status: 503 }
      );
    }

    const formaPago = pagos?.[0]
      ? mapPaymentMethodToSatForm(pagos[0].metodo_detalle || pagos[0].proveedor_pago)
      : "01";
    const taxRate = computeTaxRate(Boolean(fiscal.iva_frontera));
    const totalNum = Math.max(1, Number(orden.total || 0));

    const payload = buildCfdiInvoicePayload({
      tipo: "INDIVIDUAL",
      customer: { rfc, razonSocial, regimenFiscal, codigoPostal, email: email || null },
      usoCfdi,
      formaPago,
      serie: fiscal.serie_cfdi,
      ivaFrontera: Boolean(fiscal.iva_frontera),
      items: [
        {
          description: `Servicios y refacciones automotrices — Orden #${orden.folio || orden.id.slice(0, 6)}`,
          quantity: 1,
          unitPriceWithTax: totalNum,
        },
      ],
    });

    const invoice = await facturapiRequest<{
      id: string;
      uuid?: string;
      series?: string;
      folio_number?: number;
      verification_url?: string;
    }>(apiKey, "/invoices", {
      method: "POST",
      body: payload,
      idempotencyKey: `tt_autofactura_${orden.empresa_id}_${orden.id}`,
    });

    const subtotalNum = Number((totalNum / (1 + taxRate)).toFixed(2));
    const ivaNum = Number((totalNum - subtotalNum).toFixed(2));

    const { data: saved } = await admin
      .from("facturas_cfdi")
      .insert({
        empresa_id: orden.empresa_id,
        orden_id: orden.id,
        tipo: "INDIVIDUAL",
        facturapi_invoice_id: invoice.id,
        uuid_sat: invoice.uuid || null,
        serie: invoice.series || fiscal.serie_cfdi,
        folio: invoice.folio_number ? String(invoice.folio_number) : null,
        rfc_receptor: rfc,
        razon_social_receptor: razonSocial,
        regimen_receptor: regimenFiscal,
        cp_receptor: codigoPostal,
        uso_cfdi: usoCfdi,
        forma_pago: formaPago,
        subtotal: subtotalNum,
        iva: ivaNum,
        tasa_iva: taxRate,
        total: totalNum,
        estatus: "TIMBRADA",
        modo: fiscal.modo,
        verification_url: invoice.verification_url || null,
        metadata: { source: "autofactura_qr" },
      })
      .select()
      .single();

    void emitTallerTrackPulse("FACTURAPI_USAGE_UPDATE", "INFO", {
      empresa_id: orden.empresa_id,
      tipo: "AUTOFACTURA_QR",
      modo: fiscal.modo,
      uuid_sat: invoice.uuid || null,
      total_mxn: totalNum,
      stamps_used: 1,
    });

    return NextResponse.json({
      ok: true,
      factura: saved,
      uuid: invoice.uuid || null,
      verification_url: invoice.verification_url || null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "No se pudo emitir la factura.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
