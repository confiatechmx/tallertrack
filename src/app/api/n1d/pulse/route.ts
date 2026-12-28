import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emitTallerTrackPulse, type TallerPulseSeverity } from "@/lib/pulse";
import { isOperationalCashierRole } from "@/lib/server/tenantGuard";

const ALLOWED_EVENTS = new Set(["POS_CUT_CLOSED", "ERROR_P1", "SENTRY_ERROR", "CHURN_RISK"]);

// Rate limit ligero en memoria (por instancia serverless) para eventos anónimos de error
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 10;
const anonHits = new Map<string, { count: number; resetAt: number }>();

function checkAnonRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = anonHits.get(key);
  if (!entry || now > entry.resetAt) {
    anonHits.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

/**
 * Puente server-side para que flujos de TallerTrack:
 * 1) Persistan telemetría en `hq_telemetry_events` (visible en admin.tallertrack.com)
 * 2) Reenvíen el pulso hacia N1D+ sin exponer CONFIATECH_PULSE_SECRET en el navegador.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      tipo_evento?: string;
      nivel_severidad?: TallerPulseSeverity;
      empresa_id?: string | null;
      payload?: Record<string, unknown>;
    };

    const tipo_evento = body.tipo_evento || "";
    if (!ALLOWED_EVENTS.has(tipo_evento)) {
      return NextResponse.json({ ok: false, error: "Evento no permitido" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let userEmpresaId: string | null = null;

    // Para eventos operativos (Corte Z, Churn Risk), exigir sesión autenticada y pertenencia real
    if (tipo_evento !== "ERROR_P1" && tipo_evento !== "SENTRY_ERROR") {
      if (!user) {
        return NextResponse.json({ ok: false, error: "No autenticado" }, { status: 401 });
      }
      const { data: perfil } = await supabase
        .from("perfiles")
        .select("empresa_id, rol")
        .eq("id", user.id)
        .maybeSingle();

      const rolUpper = String(perfil?.rol || "").toUpperCase();
      const isSuperAdmin = rolUpper === "SUPERADMIN";

      if (tipo_evento === "CHURN_RISK" && !isSuperAdmin) {
        return NextResponse.json({ ok: false, error: "Solo SuperAdmin puede emitir CHURN_RISK" }, { status: 403 });
      }
      if (tipo_evento === "POS_CUT_CLOSED" && !isOperationalCashierRole(perfil?.rol)) {
        return NextResponse.json({ ok: false, error: "Permisos insuficientes para reportar corte de caja" }, { status: 403 });
      }

      if (body.empresa_id && !isSuperAdmin && body.empresa_id !== perfil?.empresa_id) {
        return NextResponse.json({ ok: false, error: "Empresa no autorizada" }, { status: 403 });
      }
      userEmpresaId = isSuperAdmin ? body.empresa_id || perfil?.empresa_id || null : perfil?.empresa_id || null;
    } else {
      // Eventos de error anónimos: aplicar rate limit por IP y no confiar en body.empresa_id sin sesión
      if (!user) {
        const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        if (!checkAnonRateLimit(ip)) {
          return NextResponse.json({ ok: false, error: "Rate limit exceeded" }, { status: 429 });
        }
      } else {
        const { data: perfil } = await supabase
          .from("perfiles")
          .select("empresa_id")
          .eq("id", user.id)
          .maybeSingle();
        userEmpresaId = perfil?.empresa_id || null;
      }
    }

    const severidad: TallerPulseSeverity =
      body.nivel_severidad ||
      (tipo_evento === "ERROR_P1" || tipo_evento === "SENTRY_ERROR" ? "CRITICAL" : "INFO");

    const rawPayload = body.payload && typeof body.payload === "object" ? body.payload : {};
    const payload: Record<string, unknown> = {
      ...rawPayload,
      ...(userEmpresaId ? { empresa_id: userEmpresaId } : {}),
    };

    // 1. Reenviar hacia N1D+
    const n1dResult = await emitTallerTrackPulse(tipo_evento, severidad, payload);

    // 2. Persistir localmente en TallerTrack HQ (`hq_telemetry_events`)
    if (user) {
      try {
        await supabase.from("hq_telemetry_events").insert({
          empresa_id: userEmpresaId,
          tipo_evento,
          nivel_severidad: severidad,
          origen: "TALLERTRACK_APP",
          payload,
          n1d_dispatched: Boolean(n1dResult.ok),
        });
      } catch {
        // No bloquear respuesta del pulso si falla persistencia local
      }
    }

    return NextResponse.json(
      { ok: true, n1d_dispatched: n1dResult.ok, n1d_error: n1dResult.error },
      { status: 202 }
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 202 });
  }
}
