import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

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
      .select("rol")
      .eq("id", user.id)
      .maybeSingle();

    if (String(perfil?.rol || "").toUpperCase() !== "SUPERADMIN") {
      return NextResponse.json({ error: "Solo SuperAdmin puede precargar Demo Sandbox." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as { empresaId?: string };
    const empresaId = String(body.empresaId || "").trim();
    if (!empresaId) {
      return NextResponse.json({ error: "empresaId requerido." }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return NextResponse.json({ error: "Service role unavailable." }, { status: 500 });
    }

    const admin = createAdminClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: empresa } = await admin
      .from("empresas")
      .select("id, ambiente")
      .eq("id", empresaId)
      .maybeSingle();

    if (!empresa || empresa.ambiente !== "DEMO") {
      return NextResponse.json(
        { error: "Solo se permite precargar datos demo en empresas con ambiente DEMO." },
        { status: 409 }
      );
    }

    const { data: sucursal } = await admin
      .from("sucursales")
      .select("id")
      .eq("empresa_id", empresaId)
      .limit(1)
      .maybeSingle();

    const sucursalId = sucursal?.id || null;

    const demoTires = [
      {
        empresa_id: empresaId,
        sucursal_id: sucursalId,
        marca: "Michelin",
        modelo_llanta: "Primacy 4",
        ancho: 205,
        perfil: 55,
        rin: 16,
        indice_carga_velocidad: "91V",
        tipo_terreno: "HT",
        precio_venta: 2450,
        costo_adquisicion: 1720,
        stock_actual: 8,
        stock_minimo: 4,
        ubicacion_rack: "RACK-A1",
        dot_anio: "1225",
      },
      {
        empresa_id: empresaId,
        sucursal_id: sucursalId,
        marca: "Pirelli",
        modelo_llanta: "Cinturato P7",
        ancho: 205,
        perfil: 55,
        rin: 16,
        indice_carga_velocidad: "91W",
        tipo_terreno: "HT",
        precio_venta: 2150,
        costo_adquisicion: 1490,
        stock_actual: 6,
        stock_minimo: 4,
        ubicacion_rack: "RACK-A2",
        dot_anio: "2025",
      },
      {
        empresa_id: empresaId,
        sucursal_id: sucursalId,
        marca: "Tornel",
        modelo_llanta: "Real",
        ancho: 205,
        perfil: 55,
        rin: 16,
        indice_carga_velocidad: "91H",
        tipo_terreno: "HT",
        precio_venta: 1490,
        costo_adquisicion: 1020,
        stock_actual: 12,
        stock_minimo: 4,
        ubicacion_rack: "RACK-B1",
        dot_anio: "0825",
      },
      {
        empresa_id: empresaId,
        sucursal_id: sucursalId,
        marca: "BFGoodrich",
        modelo_llanta: "All-Terrain T/A KO2",
        ancho: 265,
        perfil: 70,
        rin: 17,
        indice_carga_velocidad: "121S",
        tipo_terreno: "AT",
        precio_venta: 5490,
        costo_adquisicion: 4100,
        stock_actual: 4,
        stock_minimo: 4,
        ubicacion_rack: "RACK-C1",
        dot_anio: "1523",
      },
    ];

    const demoClients = [
      { empresa_id: empresaId, nombre: "Roberto Mendoza (Demo)", telefono: "+526671112233", correo: "roberto.demo@ejemplo.mx" },
      { empresa_id: empresaId, nombre: "Flotilla Express Norte (Demo)", telefono: "+526674445566", correo: "flotilla.demo@ejemplo.mx" },
    ];

    const [tiresRes, clientsRes] = await Promise.all([
      admin.from("inventario_llantas_base").insert(demoTires),
      admin.from("clientes").insert(demoClients),
    ]);

    if (tiresRes.error || clientsRes.error) {
      return NextResponse.json(
        {
          error:
            tiresRes.error?.message ||
            clientsRes.error?.message ||
            "Error al insertar catálogo demo en Supabase.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      seededTires: demoTires.length,
      seededClients: demoClients.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error precargando Demo Sandbox.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
