import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import {
  buildCfdiInvoicePayload,
  computeTaxRate,
  facturapiRequest,
  inferSatProductKey,
  mapPaymentMethodToSatForm,
  SAT_PRODUCT_KEYS,
} from "@/lib/facturapi";
import { emitTallerTrackPulse } from "@/lib/pulse";
import {
  assertTenantWritableServer,
  getFacturapiSecretKey,
} from "@/lib/server/tenantGuard";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function computeOrderLines(orden: any) {
  const items: Array<{
    description: string;
    quantity: number;
    unitPriceWithTax: number;
    productKey: string;
  }> = [];

  for (const s of orden.orden_servicio_servicios || []) {
    if (s.estatus_aprobacion === "Diferido" || s.estatus_aprobacion === "Rechazado" || s.es_cortesia) continue;
    const qty = Math.max(1, Number(s.cantidad || 1));
    const price = Number(s.precio_cobrado || 0);
    if (price > 0) {
      items.push({
        description: s.concepto_personalizado || s.servicios_taller?.nombre || "Mano de obra automotriz",
        quantity: qty,
        unitPriceWithTax: price,
        productKey: SAT_PRODUCT_KEYS.SERVICIO_TALLER,
      });
    }
  }
  for (const r of orden.orden_servicio_refacciones || []) {
    if (r.estatus_aprobacion === "Diferido" || r.estatus_aprobacion === "Rechazado" || r.es_cortesia) continue;
    const qty = Math.max(1, Number(r.cantidad || 1));
    const sub = Number(r.subtotal ?? qty * Number(r.precio_unitario || 0));
    if (sub > 0) {
      const desc = r.nombre || "Refacción automotriz";
      items.push({
        description: desc,
        quantity: qty,
        unitPriceWithTax: Number((sub / qty).toFixed(2)),
        productKey: inferSatProductKey(desc, "refaccion"),
      });
    }
  }
  const cotList = Array.isArray(orden.cotizaciones)
    ? orden.cotizaciones
    : orden.cotizaciones
    ? [orden.cotizaciones]
    : [];
  for (const c of cotList) {
    for (const det of c.detalles_cotizacion || []) {
      if (det.estatus_aprobacion === "Diferido" || det.estatus_aprobacion === "Rechazado" || det.es_cortesia) continue;
      const qty = Math.max(1, Number(det.cantidad || 1));
      const sub = Number(det.subtotal || 0);
      if (sub > 0) {
        items.push({
          description: det.notas || "Neumático / Llanta",
          quantity: qty,
          unitPriceWithTax: Number((sub / qty).toFixed(2)),
          productKey: SAT_PRODUCT_KEYS.LLANTAS,
        });
      }
    }
  }

  const total = Number(
    items.reduce((sum, i) => sum + i.quantity * i.unitPriceWithTax, 0).toFixed(2)
  );
  return { items, total };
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
      .select(
        `id, folio, fecha_ingreso, empresa_id, estado, estatus_pago,
         orden_servicio_servicios ( cantidad, precio_cobrado, es_cortesia, concepto_personalizado, estatus_aprobacion, servicios_taller ( nombre ) ),
         orden_servicio_refacciones ( nombre, cantidad, precio_unitario, subtotal, es_cortesia, estatus_aprobacion ),
         cotizaciones ( detalles_cotizacion ( cantidad, subtotal, notas, es_cortesia, estatus_aprobacion ) )`
      )
      .eq("id", ordenId)
      .maybeSingle();

    if (!orden || String(orden.folio || "") !== folioParam) {
      return NextResponse.json(
        { error: "No encontramos una nota de servicio válida con esos datos." },
        { status: 404 }
      );
    }

    const [{ data: empresa }, { data: fiscal }, { data: existing }, { data: pagos }] =
      await Promise.all([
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
        admin
          .from("pagos_orden")
          .select("monto_total")
          .eq("orden_servicio_id", orden.id)
          .is("deleted_at", null),
      ]);

    const { total: linesTotal } = computeOrderLines(orden);
    const paidSum = (pagos || []).reduce((s, p) => s + Number(p.monto_total || 0), 0);
    const orderTotal = linesTotal > 0 ? linesTotal : paidSum;

    const diasLimite = fiscal?.autofactura_dias_limite || 30;
    const diasTranscurridos = Math.floor(
      (Date.now() - new Date(orden.fecha_ingreso).getTime()) / (24 * 60 * 60 * 1000)
    );
    const dentroDePlazo = diasTranscurridos <= diasLimite;
    const ordenPagada = orden.estatus_pago === "Pagado" && orden.estado !== "Cancelado";

    return NextResponse.json({
      taller: {
        nombre: empresa?.nombre_comercial || "Taller",
        logoUrl: empresa?.logo_url || null,
        colorPrimario: empresa?.color_primario || "#1C3EFF",
      },
      orden: {
        id: orden.id,
        folio: orden.folio,
        total: orderTotal,
        fecha: orden.fecha_ingreso,
      },
      autofacturaDisponible: Boolean(
        fiscal?.autofactura_activa && dentroDePlazo && ordenPagada && orderTotal > 0
      ),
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
      .select(
        `id, folio, fecha_ingreso, empresa_id, estado, estatus_pago, factura_global_id, descuento_efectivo_monto,
         orden_servicio_servicios ( cantidad, precio_cobrado, es_cortesia, concepto_personalizado, estatus_aprobacion, servicios_taller ( nombre ) ),
         orden_servicio_refacciones ( nombre, cantidad, precio_unitario, subtotal, es_cortesia, estatus_aprobacion ),
         cotizaciones ( detalles_cotizacion ( cantidad, subtotal, notas, es_cortesia, estatus_aprobacion ) )`
      )
      .eq("id", ordenId)
      .maybeSingle();

    if (!orden || String(orden.folio || "") !== folioParam) {
      return NextResponse.json({ error: "Nota de servicio no válida." }, { status: 404 });
    }

    if (orden.estado === "Cancelado" || orden.estatus_pago !== "Pagado") {
      return NextResponse.json(
        { error: "Solo se pueden autofacturar notas liquidadas y activas." },
        { status: 409 }
      );
    }

    if (orden.factura_global_id) {
      return NextResponse.json(
        { error: "Esta nota ya fue facturada en el cierre global del periodo. Solicita apoyo en mostrador." },
        { status: 409 }
      );
    }

    const writeGuard = await assertTenantWritableServer(admin, orden.empresa_id);
    if (!writeGuard.ok) {
      return NextResponse.json(
        { error: "La autofacturación de este taller no está disponible en este momento." },
        { status: 403 }
      );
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
        .select("proveedor_pago, metodo_detalle, monto_total")
        .eq("orden_servicio_id", orden.id)
        .is("deleted_at", null)
        .order("monto_total", { ascending: false }),
    ]);

    if (existing) {
      return NextResponse.json({ error: "Esta nota ya fue facturada previamente." }, { status: 409 });
    }

    if (!fiscal?.autofactura_activa) {
      return NextResponse.json(
        { error: "La autofacturación en línea no está habilitada para este taller." },
        { status: 403 }
      );
    }

    const diasLimite = fiscal.autofactura_dias_limite || 30;
    const diasTranscurridos = Math.floor(
      (Date.now() - new Date(orden.fecha_ingreso).getTime()) / (24 * 60 * 60 * 1000)
    );
    if (diasTranscurridos > diasLimite) {
      return NextResponse.json(
        { error: `El plazo de ${diasLimite} días para autofacturar esta nota ha vencido.` },
        { status: 403 }
      );
    }

    const apiKey = await getFacturapiSecretKey(
      admin,
      orden.empresa_id,
      fiscal.modo === "LIVE" ? "LIVE" : "TEST"
    );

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
    const extracted = computeOrderLines(orden);
    const paidSum = (pagos || []).reduce((s, p) => s + Number(p.monto_total || 0), 0);
    const totalNum = extracted.total > 0 ? extracted.total : paidSum;

    if (totalNum <= 0) {
      return NextResponse.json({ error: "La nota no tiene importe facturable." }, { status: 409 });
    }

    const items =
      extracted.items.length > 0
        ? extracted.items
        : [
            {
              description: `Servicios automotrices — Orden #${orden.folio}`,
              quantity: 1,
              unitPriceWithTax: totalNum,
              productKey: SAT_PRODUCT_KEYS.SERVICIO_TALLER,
            },
          ];

    const payload = buildCfdiInvoicePayload({
      tipo: "INDIVIDUAL",
      customer: { rfc, razonSocial, regimenFiscal, codigoPostal, email: email || null },
      usoCfdi,
      formaPago,
      serie: fiscal.serie_cfdi,
      ivaFrontera: Boolean(fiscal.iva_frontera),
      items,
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
      idempotencyKey: `tt_cfdi_${orden.empresa_id}_${orden.id}`,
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
        metadata: { source: "autofactura_qr", items_count: items.length },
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
