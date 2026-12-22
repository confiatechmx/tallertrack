import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { isBillingAdminRole } from "@/lib/stripe";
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

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Service role client unavailable." }, { status: 500 });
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

    const apiKey =
      fiscal.modo === "LIVE" ? fiscal.facturapi_api_key_live : fiscal.facturapi_api_key_test;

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

    let items: Array<{ description: string; quantity: number; unitPriceWithTax: number }> = [];
    let formaPago = body.formaPago || "01";
    let ordenIdToLink: string | null = null;

    if (tipo === "INDIVIDUAL") {
      if (!body.ordenId) {
        return NextResponse.json({ error: "Falta ordenId para emitir CFDI individual." }, { status: 400 });
      }
      const { data: orden } = await admin
        .from("ordenes_servicio")
        .select("id, folio, total, empresa_id, estatus")
        .eq("id", body.ordenId)
        .eq("empresa_id", perfil.empresa_id)
        .maybeSingle();

      if (!orden) {
        return NextResponse.json({ error: "Orden no encontrada." }, { status: 404 });
      }

      // Evitar doble timbrado en la misma orden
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
        .select("proveedor_pago, metodo_detalle")
        .eq("orden_id", orden.id)
        .limit(1);

      if (!body.formaPago && pagos?.[0]) {
        formaPago = mapPaymentMethodToSatForm(pagos[0].metodo_detalle || pagos[0].proveedor_pago);
      }

      ordenIdToLink = orden.id;
      items = [
        {
          description: `Servicios y refacciones automotrices — Orden #${orden.folio || orden.id.slice(0, 6)}`,
          quantity: 1,
          unitPriceWithTax: Math.max(1, Number(orden.total || 0)),
        },
      ];
    } else {
      // Factura Global: agrupa órdenes pagadas del mes en curso sin factura individual
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [{ data: ordenesMes }, { data: facturadas }] = await Promise.all([
        admin
          .from("ordenes_servicio")
          .select("id, folio, total")
          .eq("empresa_id", perfil.empresa_id)
          .gte("fecha_ingreso", monthStart.toISOString())
          .gt("total", 0)
          .limit(200),
        admin
          .from("facturas_cfdi")
          .select("orden_id")
          .eq("empresa_id", perfil.empresa_id)
          .eq("estatus", "TIMBRADA")
          .not("orden_id", "is", null),
      ]);

      const invoicedIds = new Set((facturadas || []).map((f) => f.orden_id));
      const pendingOrders = (ordenesMes || []).filter((o) => !invoicedIds.has(o.id));

      if (pendingOrders.length === 0) {
        return NextResponse.json(
          { error: "No hay órdenes pendientes sin facturar en el mes actual." },
          { status: 409 }
        );
      }

      items = pendingOrders.map((o) => ({
        description: `Venta Público General — Nota #${o.folio || o.id.slice(0, 6)}`,
        quantity: 1,
        unitPriceWithTax: Number(o.total || 0),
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

    const payload = buildCfdiInvoicePayload({
      tipo,
      customer,
      usoCfdi: body.usoCfdi || (tipo === "GLOBAL" ? "S01" : "G03"),
      formaPago,
      serie: fiscal.serie_cfdi,
      ivaFrontera: Boolean(fiscal.iva_frontera),
      items,
      globalPeriodicity: body.globalPeriodicity || "month",
    });

    const idempotencyKey =
      tipo === "INDIVIDUAL" && ordenIdToLink
        ? `tt_cfdi_${perfil.empresa_id}_${ordenIdToLink}`
        : `tt_cfdi_global_${perfil.empresa_id}_${new Date().toISOString().slice(0, 10)}`;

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

    const { data: savedRow } = await admin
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
        uso_cfdi: tipo === "GLOBAL" ? "S01" : body.usoCfdi || "G03",
        forma_pago: formaPago,
        subtotal: subtotalNum,
        iva: ivaNum,
        tasa_iva: taxRate,
        total: totalNum,
        estatus: "TIMBRADA",
        modo: fiscal.modo,
        verification_url: invoice.verification_url || null,
        metadata: { items_count: items.length },
      })
      .select()
      .single();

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
