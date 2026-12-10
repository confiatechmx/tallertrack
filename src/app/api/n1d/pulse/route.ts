import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emitTallerTrackPulse, type TallerPulseSeverity } from "@/lib/pulse";

const ALLOWED_EVENTS = new Set(["POS_CUT_CLOSED", "ERROR_P1", "SENTRY_ERROR", "CHURN_RISK"]);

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
    let userEmpresaId: string | null = body.empresa_id || null;

    // Para eventos operativos (Corte Z, Churn Risk), exigir sesión autenticada de Supabase
    if (tipo_evento !== "ERROR_P1" && tipo_evento !== "SENTRY_ERROR") {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ ok: false, error: "No autenticado" }, { status: 401 });
      }
      if (!userEmpresaId) {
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

    const payload = body.payload || {};

    // 1. Reenviar hacia N1D+
    const n1dResult = await emitTallerTrackPulse(tipo_evento, severidad, payload);

    // 2. Persistir localmente en TallerTrack HQ (`hq_telemetry_events`)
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

    return NextResponse.json(
      { ok: true, n1d_dispatched: n1dResult.ok, n1d_error: n1dResult.error },
      { status: 202 }
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 202 });
  }
}
