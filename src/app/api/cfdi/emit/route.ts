import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
import {
  buildCfdiInvoicePayload,
  computeTaxRate,
  facturapiRequest,
  inferSatProductKey,
  mapPaymentMethodToSatForm,
  SAT_PRODUCT_KEYS,
  validateSatPreFlight,
} from "@/lib/facturapi";
import { emitTallerTrackPulse } from "@/lib/pulse";
import { getMexicoDateYmd, getMexicoYearMonth } from "@/lib/dateMx";
import {
  assertTenantWritableServer,
  getFacturapiSecretKey,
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

interface OrderCfdiLine {
  description: string;
  quantity: number;
  unitPriceWithTax: number;
  productKey?: string;
}

function extractOrderCfdiLines(orden: any): { items: OrderCfdiLine[]; total: number } {
  const items: OrderCfdiLine[] = [];

  for (const s of orden.orden_servicio_servicios || []) {
    if (s.estatus_aprobacion === "Diferido" || s.estatus_aprobacion === "Rechazado" || s.es_cortesia) continue;
    const qty = Math.max(1, Number(s.cantidad || 1));
    const price = Number(s.precio_cobrado || 0);
    if (price <= 0) continue;
    const name = s.concepto_personalizado || s.servicios_taller?.nombre || "Mano de obra / Servicio automotriz";
    items.push({
      description: name,
      quantity: qty,
      unitPriceWithTax: price,
      productKey: SAT_PRODUCT_KEYS.SERVICIO_TALLER,
    });
  }

  for (const r of orden.orden_servicio_refacciones || []) {
    if (r.estatus_aprobacion === "Diferido" || r.estatus_aprobacion === "Rechazado" || r.es_cortesia) continue;
    const qty = Math.max(1, Number(r.cantidad || 1));
    const unit = Number(r.precio_unitario || 0);
    const sub = Number(r.subtotal ?? qty * unit);
    if (sub <= 0) continue;
    const desc = r.nombre || "Refacción automotriz";
    items.push({
      description: desc,
      quantity: qty,
      unitPriceWithTax: Number((sub / qty).toFixed(2)),
      productKey: inferSatProductKey(desc, "refaccion"),
    });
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
      if (sub <= 0) continue;
      const desc = det.notas || "Neumático / Llanta";
      items.push({
        description: desc,
        quantity: qty,
        unitPriceWithTax: Number((sub / qty).toFixed(2)),
        productKey: SAT_PRODUCT_KEYS.LLANTAS,
      });
    }
  }

  const total = Number(
    items.reduce((sum, i) => sum + i.quantity * i.unitPriceWithTax, 0).toFixed(2)
  );
  return { items, total };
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
      tipo?: "INDIVIDUAL" | "GLOBAL";
      ordenId?: string;
      customer?: {
        rfc?: string;
        razonSocial?: string;
        regimenFiscal?: string;
        codigoPostal?: string;
        email?: string;
      };
      usoCfdi?: string;
      formaPago?: string;
      globalPeriodicity?: "day" | "week" | "fortnight" | "month";
    };

    const tipo = body.tipo === "GLOBAL" ? "GLOBAL" : "INDIVIDUAL";

    if (tipo === "GLOBAL" && !isBillingAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Solo el dueño o administrador puede emitir Factura Global." },
        { status: 403 }
      );
    }

    if (tipo === "INDIVIDUAL" && !isOperationalCashierRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Tu rol no tiene permisos para emitir CFDIs 4.0." },
        { status: 403 }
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
      .select("*")
      .eq("empresa_id", perfil.empresa_id)
      .maybeSingle();

    if (!fiscal) {
      return NextResponse.json(
        { error: "Configura primero tus datos fiscales en Configuración → Integraciones." },
        { status: 409 }
      );
    }

    const apiKey = await getFacturapiSecretKey(
      admin,
      perfil.empresa_id,
      fiscal.modo === "LIVE" ? "LIVE" : "TEST"
    );

    if (!apiKey) {
      return NextResponse.json(
        {
          code: "FACTURAPI_NOT_CONFIGURED",
          error:
            fiscal.modo === "LIVE"
              ? "Carga tus sellos CSD para activar el timbrado en Producción."
              : "Agrega FACTURAPI_USER_KEY en Vercel y guarda tus datos fiscales para timbrar en Pruebas.",
        },
        { status: 503 }
      );
    }

    let items: OrderCfdiLine[] = [];
    let formaPago = body.formaPago || "01";
    let ordenIdToLink: string | null = null;
    let globalOrderIds: string[] = [];

    if (tipo === "INDIVIDUAL") {
      if (!body.ordenId) {
        return NextResponse.json({ error: "Falta ordenId para emitir CFDI individual." }, { status: 400 });
      }
      const { data: orden, error: ordErr } = await admin
        .from("ordenes_servicio")
        .select(
          `id, folio, empresa_id, estado, estatus_pago, factura_global_id, descuento_efectivo_monto,
           orden_servicio_servicios ( cantidad, precio_cobrado, es_cortesia, concepto_personalizado, estatus_aprobacion, servicios_taller ( nombre ) ),
           orden_servicio_refacciones ( nombre, cantidad, precio_unitario, subtotal, es_cortesia, estatus_aprobacion ),
           cotizaciones ( detalles_cotizacion ( cantidad, subtotal, notas, es_cortesia, estatus_aprobacion ) )`
        )
        .eq("id", body.ordenId)
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle();

      if (ordErr || !orden) {
        return NextResponse.json({ error: "Orden no encontrada." }, { status: 404 });
      }

      if (orden.estado === "Cancelado") {
        return NextResponse.json({ error: "No se puede facturar una orden cancelada." }, { status: 409 });
      }

      if (orden.factura_global_id) {
        return NextResponse.json(
          { error: "Esta orden ya fue incluida en una Factura Global. Cancela la global antes de emitir factura individual." },
          { status: 409 }
        );
      }

      const { data: existingInvoice } = await admin
        .from("facturas_cfdi")
        .select("id, uuid_sat")
        .eq("orden_id", orden.id)
        .eq("estatus", "TIMBRADA")
        .maybeSingle();

      if (existingInvoice) {
        return NextResponse.json(
          { error: `Esta orden ya tiene un CFDI timbrado (UUID: ${existingInvoice.uuid_sat || existingInvoice.id}).` },
          { status: 409 }
        );
      }

      const { data: pagos } = await admin
        .from("pagos_orden")
        .select("proveedor_pago, metodo_detalle, monto_total")
        .eq("orden_servicio_id", orden.id)
        .is("deleted_at", null)
        .order("monto_total", { ascending: false });

      if (!body.formaPago && pagos?.[0]) {
        formaPago = mapPaymentMethodToSatForm(pagos[0].metodo_detalle || pagos[0].proveedor_pago);
      }

      ordenIdToLink = orden.id;
      const extracted = extractOrderCfdiLines(orden);
      if (extracted.items.length > 0) {
        const descEfectivo = Number(orden.descuento_efectivo_monto || 0);
        if (descEfectivo > 0 && extracted.total > 0) {
          let restante = descEfectivo;
          items = extracted.items.map((it, idx) => {
            const lineTotal = it.quantity * it.unitPriceWithTax;
            const share =
              idx === extracted.items.length - 1
                ? Math.min(restante, lineTotal)
                : Math.min(restante, Number(((lineTotal / extracted.total) * descEfectivo).toFixed(2)));
            restante = Number(Math.max(0, restante - share).toFixed(2));
            return share > 0 ? { ...it, discount: share } : it;
          });
        } else {
          items = extracted.items;
        }
      } else {
        const paidSum = (pagos || []).reduce((s, p) => s + Number(p.monto_total || 0), 0);
        if (paidSum <= 0) {
          return NextResponse.json(
            { error: "La orden no tiene partidas aprobadas ni pagos registrados para facturar." },
            { status: 409 }
          );
        }
        items = [
          {
            description: `Servicios automotrices — Orden #${orden.folio}`,
            quantity: 1,
            unitPriceWithTax: paidSum,
            productKey: SAT_PRODUCT_KEYS.SERVICIO_TALLER,
          },
        ];
      }
    } else {
      // Factura Global: agrupa ÚNICAMENTE órdenes PAGADAS y NO CANCELADAS del mes (en hora MX) sin factura individual ni global previa
      const { monthStartIso } = getMexicoYearMonth();
      const monthStart = new Date(monthStartIso);

      const [{ data: ordenesMes }, { data: facturadas }] = await Promise.all([
        admin
          .from("ordenes_servicio")
          .select(
            `id, folio, estado, estatus_pago, factura_global_id,
             orden_servicio_servicios ( cantidad, precio_cobrado, es_cortesia, concepto_personalizado, estatus_aprobacion, servicios_taller ( nombre ) ),
             orden_servicio_refacciones ( nombre, cantidad, precio_unitario, subtotal, es_cortesia, estatus_aprobacion ),
             cotizaciones ( detalles_cotizacion ( cantidad, subtotal, notas, es_cortesia, estatus_aprobacion ) )`
          )
          .eq("empresa_id", perfil.empresa_id)
          .eq("estatus_pago", "Pagado")
          .neq("estado", "Cancelado")
          .is("factura_global_id", null)
          .gte("fecha_ingreso", monthStart.toISOString())
          .limit(200),
        admin
          .from("facturas_cfdi")
          .select("orden_id")
          .eq("empresa_id", perfil.empresa_id)
          .eq("estatus", "TIMBRADA")
          .not("orden_id", "is", null),
      ]);

      const invoicedIds = new Set((facturadas || []).map((f) => f.orden_id));
      const pendingOrders = (ordenesMes || [])
        .filter((o) => !invoicedIds.has(o.id))
        .map((o) => ({ folio: o.folio, id: o.id, total: extractOrderCfdiLines(o).total }))
        .filter((o) => o.total > 0);

      if (pendingOrders.length === 0) {
        return NextResponse.json(
          { error: "No hay órdenes pagadas pendientes sin facturar en el mes actual." },
          { status: 409 }
        );
      }

      globalOrderIds = pendingOrders.map((o) => o.id);
      items = pendingOrders.map((o) => ({
        description: `Venta Público General — Nota #${o.folio}`,
        quantity: 1,
        unitPriceWithTax: o.total,
        productKey: SAT_PRODUCT_KEYS.SERVICIO_TALLER,
      }));
      formaPago = "01";
    }

    const taxRate = computeTaxRate(Boolean(fiscal.iva_frontera));
    const customer =
      tipo === "GLOBAL"
        ? {
            rfc: "XAXX010101000",
            razonSocial: "PUBLICO EN GENERAL",
            regimenFiscal: "616",
            codigoPostal: fiscal.codigo_postal || "80000",
          }
        : {
            rfc: String(body.customer?.rfc || "").trim().toUpperCase(),
            razonSocial: String(body.customer?.razonSocial || "").trim().toUpperCase(),
            regimenFiscal: String(body.customer?.regimenFiscal || "616").trim(),
            codigoPostal: String(body.customer?.codigoPostal || fiscal.codigo_postal || "").trim(),
            email: body.customer?.email || null,
          };

    if (tipo === "INDIVIDUAL" && (!customer.rfc || !customer.razonSocial || customer.codigoPostal.length !== 5)) {
      return NextResponse.json(
        { error: "RFC, Razón Social y Código Postal (5 dígitos) del receptor son obligatorios." },
        { status: 400 }
      );
    }

    const resolvedUsoCfdi = body.usoCfdi || (tipo === "GLOBAL" ? "S01" : "S01");
    const preFlight = validateSatPreFlight({
      rfc: customer.rfc,
      regimenFiscal: customer.regimenFiscal,
      usoCfdi: resolvedUsoCfdi,
      codigoPostal: customer.codigoPostal,
      isGlobal: tipo === "GLOBAL",
    });
    if (!preFlight.ok) {
      return NextResponse.json({ error: preFlight.error }, { status: 400 });
    }

    const payload = buildCfdiInvoicePayload({
      tipo,
      customer,
      usoCfdi: resolvedUsoCfdi,
      formaPago,
      paymentMethod: formaPago === "99" ? "PPD" : "PUE",
      serie: fiscal.serie_cfdi,
      ivaFrontera: Boolean(fiscal.iva_frontera),
      items,
      globalPeriodicity: body.globalPeriodicity || "month",
    });

    const idempotencyKey =
      tipo === "INDIVIDUAL" && ordenIdToLink
        ? `tt_cfdi_${perfil.empresa_id}_${ordenIdToLink}`
        : `tt_cfdi_global_${perfil.empresa_id}_${getMexicoDateYmd()}`;

    const invoice = await facturapiRequest<{
      id: string;
      uuid?: string;
      series?: string;
      folio_number?: number;
      total?: number;
      verification_url?: string;
    }>(apiKey, "/invoices", {
      method: "POST",
      body: payload,
      idempotencyKey,
    });

    const totalNum = Number(invoice.total || items.reduce((s, i) => s + i.unitPriceWithTax * i.quantity, 0));
    const subtotalNum = Number((totalNum / (1 + taxRate)).toFixed(2));
    const ivaNum = Number((totalNum - subtotalNum).toFixed(2));

    const { data: savedRow, error: insertErr } = await admin
      .from("facturas_cfdi")
      .insert({
        empresa_id: perfil.empresa_id,
        orden_id: ordenIdToLink,
        tipo,
        facturapi_invoice_id: invoice.id,
        uuid_sat: invoice.uuid || null,
        serie: invoice.series || fiscal.serie_cfdi,
        folio: invoice.folio_number ? String(invoice.folio_number) : null,
        rfc_receptor: customer.rfc,
        razon_social_receptor: customer.razonSocial,
        regimen_receptor: customer.regimenFiscal,
        cp_receptor: customer.codigoPostal,
        uso_cfdi: resolvedUsoCfdi,
        forma_pago: formaPago,
        subtotal: subtotalNum,
        iva: ivaNum,
        tasa_iva: taxRate,
        total: totalNum,
        estatus: "TIMBRADA",
        modo: fiscal.modo,
        verification_url: invoice.verification_url || null,
        metadata: {
          items_count: items.length,
          ...(globalOrderIds.length > 0 ? { order_ids: globalOrderIds } : {}),
        },
      })
      .select()
      .single();

    if (insertErr) {
      console.error("[cfdi/emit] CFDI timbrado en SAT pero falló insert local:", insertErr, {
        facturapi_invoice_id: invoice.id,
        uuid: invoice.uuid,
      });
      void emitTallerTrackPulse("ERROR_P1", "CRITICAL", {
        empresa_id: perfil.empresa_id,
        context: "cfdi_emit_db_insert_failed",
        facturapi_invoice_id: invoice.id,
        uuid_sat: invoice.uuid || null,
      });
      return NextResponse.json(
        {
          ok: false,
          error: "El CFDI se timbró ante el SAT pero ocurrió un error guardando el registro local. Contacta soporte con el UUID para evitar doble timbrado.",
          uuid_sat: invoice.uuid || null,
          facturapi_invoice_id: invoice.id,
        },
        { status: 500 }
      );
    }

    // Marcar órdenes incluidas en Factura Global para impedir doble timbrado ante el SAT
    if (tipo === "GLOBAL" && savedRow?.id && globalOrderIds.length > 0) {
      const { error: globUpdErr } = await admin
        .from("ordenes_servicio")
        .update({ factura_global_id: savedRow.id })
        .in("id", globalOrderIds)
        .eq("empresa_id", perfil.empresa_id);
      if (globUpdErr) {
        console.error("[cfdi/emit] Error marcando factura_global_id:", globUpdErr);
      }
    }

    void emitTallerTrackPulse("FACTURAPI_USAGE_UPDATE", "INFO", {
      empresa_id: perfil.empresa_id,
      tipo,
      modo: fiscal.modo,
      uuid_sat: invoice.uuid || null,
      total_mxn: totalNum,
      stamps_used: 1,
    });

    return NextResponse.json({
      ok: true,
      factura: savedRow,
      uuid: invoice.uuid || null,
      verification_url: invoice.verification_url || null,
    });
  } catch (err: unknown) {
    console.error("CFDI emit error:", err);
    const message = err instanceof Error ? err.message : "No se pudo timbrar el CFDI 4.0.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
