import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  isOperationalCashierRole,
  isTenantAdminRole,
} from "@/lib/server/tenantGuard";
import { runRemindersForTenant } from "@/lib/server/remindersRunner";

export const maxDuration = 60;

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function timingSafeBearerMatch(authHeader: string | null, secret: string): boolean {
  if (!authHeader || !secret) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * GET /api/cron/reminders
 * Invocado diariamente por Vercel Cron con `Authorization: Bearer <CRON_SECRET>`.
 * Evalúa todos los tenants activos (omitiendo SUSPENDIDO / SOLO_LECTURA).
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET no configurado en el servidor." },
      { status: 500 }
    );
  }

  if (!timingSafeBearerMatch(req.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { error: "Service role no disponible." },
      { status: 500 }
    );
  }

  try {
    const { data: empresas, error } = await admin
      .from("empresas")
      .select("id")
      .eq("activo", true);

    if (error) throw error;

    const results = [];
    for (const emp of empresas || []) {
      try {
        const r = await runRemindersForTenant(admin, emp.id, {
          dryRun: false,
          dispatchWaba: true,
        });
        results.push(r);
      } catch (tenantErr: unknown) {
        const msg =
          tenantErr instanceof Error ? tenantErr.message : "Error inesperado";
        console.error(`[CRON reminders] Error en tenant ${emp.id}:`, tenantErr);
        results.push({
          empresaId: emp.id,
          skipped: true,
          skipReason: msg,
          mode: "WA_ME_MANUAL" as const,
          evaluated: 0,
          enqueued: 0,
          sentWaba: 0,
          failedWaba: 0,
        });
      }
    }

    const totals = results.reduce(
      (acc, r) => ({
        tenantsEvaluated: acc.tenantsEvaluated + (r.skipped ? 0 : 1),
        tenantsSkipped: acc.tenantsSkipped + (r.skipped ? 1 : 0),
        evaluated: acc.evaluated + r.evaluated,
        enqueued: acc.enqueued + r.enqueued,
        sentWaba: acc.sentWaba + r.sentWaba,
        failedWaba: acc.failedWaba + r.failedWaba,
      }),
      {
        tenantsEvaluated: 0,
        tenantsSkipped: 0,
        evaluated: 0,
        enqueued: 0,
        sentWaba: 0,
        failedWaba: 0,
      }
    );

    return NextResponse.json({ ok: true, totals, results });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Error ejecutando cron de recordatorios.";
    console.error("[CRON reminders]", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/cron/reminders
 * Permite a un usuario autenticado del taller disparar la evaluación inmediata
 * (o vista previa `dryRun: true`) exclusivamente para su propio tenant.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();
    if (authErr || !user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const { data: perfil } = await supabase
      .from("perfiles")
      .select("empresa_id, rol")
      .eq("id", user.id)
      .maybeSingle();

    if (!perfil?.empresa_id) {
      return NextResponse.json(
        { error: "Perfil sin empresa asignada." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      dryRun?: boolean;
      dispatchWaba?: boolean;
    };

    const dryRun = body.dryRun === true;
    if (!isOperationalCashierRole(perfil.rol) && !isTenantAdminRole(perfil.rol)) {
      return NextResponse.json(
        { error: "Permisos insuficientes para ejecutar o consultar recordatorios." },
        { status: 403 }
      );
    }

    const admin = getAdminSupabase();
    if (!admin) {
      return NextResponse.json(
        { error: "Service role no disponible." },
        { status: 500 }
      );
    }

    const result = await runRemindersForTenant(admin, perfil.empresa_id, {
      dryRun,
      dispatchWaba: body.dispatchWaba !== false,
    });

    if (result.skipped) {
      return NextResponse.json(
        { error: result.skipReason || "Cuenta restringida." },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, result });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Error evaluando recordatorios.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
