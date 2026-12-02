import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const BATCH_LIMIT = 100;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200 });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Configuración de Supabase incompleta." }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const authHeader = req.headers.get("authorization") || "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const cronSecret = req.headers.get("x-cron-secret")?.trim() || "";

    let isAuthorized = bearerToken !== "" && bearerToken === serviceRoleKey;

    if (!isAuthorized && cronSecret) {
      const { data: verified, error: verifyErr } = await supabase.rpc(
        "fn_verify_inspection_purge_secret",
        { p_token: cronSecret }
      );
      if (!verifyErr && verified === true) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    }

    const nowIso = new Date().toISOString();
    const { data: expiredRows, error: fetchErr } = await supabase
      .from("orden_fotos_inspeccion")
      .select("id, storage_bucket, storage_path")
      .lte("expira_en", nowIso)
      .is("purgado_at", null)
      .eq("retener_indefinidamente", false)
      .order("expira_en", { ascending: true })
      .limit(BATCH_LIMIT);

    if (fetchErr) {
      return new Response(
        JSON.stringify({ error: fetchErr.message }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    if (!expiredRows || expiredRows.length === 0) {
      return new Response(
        JSON.stringify({
          purgedCount: 0,
          batchSize: 0,
          message: "No expired photos",
          timestamp: nowIso,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const byBucket = new Map<string, Array<{ id: string; path: string }>>();
    for (const row of expiredRows) {
      const bucket = row.storage_bucket || "inspecciones-vehiculos";
      const list = byBucket.get(bucket) || [];
      list.push({ id: row.id, path: row.storage_path });
      byBucket.set(bucket, list);
    }

    const purgedIds: string[] = [];
    const storageErrors: string[] = [];

    for (const [bucket, items] of byBucket.entries()) {
      const paths = items.map((item) => item.path).filter(Boolean);
      if (paths.length > 0) {
        const { error: removeErr } = await supabase.storage.from(bucket).remove(paths);
        if (removeErr) {
          storageErrors.push(`${bucket}: ${removeErr.message}`);
          continue;
        }
      }
      purgedIds.push(...items.map((item) => item.id));
    }

    if (purgedIds.length > 0) {
      const purgedAtIso = new Date().toISOString();
      const { error: updateErr } = await supabase
        .from("orden_fotos_inspeccion")
        .update({ purgado_at: purgedAtIso })
        .in("id", purgedIds);

      if (updateErr) {
        return new Response(
          JSON.stringify({
            error: updateErr.message,
            purgedCount: 0,
            storageErrors,
          }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }
    }

    return new Response(
      JSON.stringify({
        purgedCount: purgedIds.length,
        batchSize: expiredRows.length,
        storageErrors: storageErrors.length > 0 ? storageErrors : undefined,
        timestamp: new Date().toISOString(),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error inesperado en purga";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
