import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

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
    const facturaId = req.nextUrl.searchParams.get("id")?.trim() || "";
    const format = req.nextUrl.searchParams.get("format") === "xml" ? "xml" : "pdf";
    const ordenId = req.nextUrl.searchParams.get("ordenId")?.trim() || "";
    const folio = req.nextUrl.searchParams.get("folio")?.trim() || "";

    if (!facturaId) {
      return NextResponse.json({ error: "Falta id de factura." }, { status: 400 });
    }

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json({ error: "Servicio no disponible." }, { status: 500 });
    }

    const { data: factura } = await admin
      .from("facturas_cfdi")
      .select("id, empresa_id, orden_id, facturapi_invoice_id, uuid_sat, serie, folio, modo")
      .eq("id", facturaId)
      .maybeSingle();

    if (!factura?.facturapi_invoice_id) {
      return NextResponse.json({ error: "Factura no encontrada." }, { status: 404 });
    }

    // Autorizar: o sesión autenticada de la misma empresa, o enlace público válido (ordenId + folio)
    let authorized = false;
    if (ordenId && folio && factura.orden_id === ordenId) {
      const { data: ord } = await admin
        .from("ordenes_servicio")
        .select("folio")
        .eq("id", ordenId)
        .maybeSingle();
      if (ord && String(ord.folio) === folio) {
        authorized = true;
      }
    }

    if (!authorized) {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: perfil } = await supabase
          .from("perfiles")
          .select("empresa_id, rol")
          .eq("id", user.id)
          .maybeSingle();
        const isSuperAdmin = String(perfil?.rol || "").toUpperCase() === "SUPERADMIN";
        if (isSuperAdmin || perfil?.empresa_id === factura.empresa_id) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return NextResponse.json({ error: "No autorizado para descargar este comprobante." }, { status: 403 });
    }

    const { data: fiscal } = await admin
      .from("tenant_fiscal_config")
      .select("facturapi_api_key_live, facturapi_api_key_test")
      .eq("empresa_id", factura.empresa_id)
      .maybeSingle();

    const apiKey =
      factura.modo === "LIVE" ? fiscal?.facturapi_api_key_live : fiscal?.facturapi_api_key_test;

    if (!apiKey) {
      return NextResponse.json({ error: "Llave de Facturapi no disponible para esta factura." }, { status: 503 });
    }

    const res = await fetch(
      `https://www.facturapi.io/v2/invoices/${factura.facturapi_invoice_id}/${format}`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`,
        },
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `No se pudo descargar el ${format.toUpperCase()} desde Facturapi.` },
        { status: 502 }
      );
    }

    const bytes = await res.arrayBuffer();
    const filename = `CFDI_${factura.serie || "TT"}_${factura.folio || factura.uuid_sat?.slice(0, 8) || factura.id.slice(0, 8)}.${format}`;

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": format === "xml" ? "application/xml; charset=utf-8" : "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error descargando CFDI.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
