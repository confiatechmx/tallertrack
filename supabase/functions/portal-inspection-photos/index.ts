import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SLOT_ORDER: Record<string, number> = {
  frente: 1,
  trasera: 2,
  lateral_izq: 3,
  lateral_der: 4,
  tablero: 5,
  adicional: 6,
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    let ordenId = new URL(req.url).searchParams.get("orden_id")?.trim() || "";
    if (!ordenId && req.method === "POST") {
      try {
        const body = await req.json();
        if (typeof body?.orden_id === "string") {
          ordenId = body.orden_id.trim();
        }
      } catch {
        // Ignore invalid JSON body; handled by UUID validation below
      }
    }

    if (!ordenId || !UUID_REGEX.test(ordenId)) {
      return new Response(
        JSON.stringify({ error: "Parámetro orden_id inválido o faltante." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Configuración de Supabase incompleta en Edge Function." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: rows, error: dbError } = await supabase
      .from("orden_fotos_inspeccion")
      .select("id, tipo_foto, etiqueta, storage_bucket, storage_path, created_at, expira_en, purgado_at, retener_indefinidamente")
      .eq("orden_servicio_id", ordenId)
      .order("created_at", { ascending: true });

    if (dbError) {
      return new Response(
        JSON.stringify({ error: dbError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const sortedRows = (rows || []).slice().sort((a, b) => {
      const rankDiff = (SLOT_ORDER[a.tipo_foto] ?? 99) - (SLOT_ORDER[b.tipo_foto] ?? 99);
      if (rankDiff !== 0) return rankDiff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });

    const activeByBucket = new Map<string, string[]>();
    for (const row of sortedRows) {
      if (!row.purgado_at && row.storage_path) {
        const bucket = row.storage_bucket || "inspecciones-vehiculos";
        const list = activeByBucket.get(bucket) || [];
        list.push(row.storage_path);
        activeByBucket.set(bucket, list);
      }
    }

    const signedUrlMap = new Map<string, string | null>();
    for (const [bucket, paths] of activeByBucket.entries()) {
      if (paths.length === 0) continue;
      const { data: signedData, error: signError } = await supabase.storage
        .from(bucket)
        .createSignedUrls(paths, 3600);

      if (!signError && signedData) {
        for (let i = 0; i < paths.length; i++) {
          signedUrlMap.set(`${bucket}:${paths[i]}`, signedData[i]?.signedUrl ?? null);
        }
      }
    }

    const photos = sortedRows.map((row) => {
      const bucket = row.storage_bucket || "inspecciones-vehiculos";
      const signedUrl = row.purgado_at
        ? null
        : signedUrlMap.get(`${bucket}:${row.storage_path}`) ?? null;

      return {
        id: row.id,
        tipo_foto: row.tipo_foto,
        etiqueta: row.etiqueta,
        created_at: row.created_at,
        expira_en: row.expira_en,
        purgado_at: row.purgado_at,
        retener_indefinidamente: row.retener_indefinidamente,
        signed_url: signedUrl,
      };
    });

    return new Response(
      JSON.stringify({ photos }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error inesperado";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
