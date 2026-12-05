import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emitTallerTrackPulse, type TallerPulseSeverity } from "@/lib/pulse";

const ALLOWED_EVENTS = new Set(["POS_CUT_CLOSED", "ERROR_P1", "SENTRY_ERROR", "CHURN_RISK"]);

/**
 * Puente server-side para que flujos de TallerTrack emitan telemetría hacia N1D+
 * sin exponer CONFIATECH_PULSE_SECRET en el navegador.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      tipo_evento?: string;
      nivel_severidad?: TallerPulseSeverity;
      payload?: Record<string, unknown>;
    };

    const tipo_evento = body.tipo_evento || "";
    if (!ALLOWED_EVENTS.has(tipo_evento)) {
      return NextResponse.json({ ok: false, error: "Evento no permitido" }, { status: 400 });
    }

    // Para eventos operativos (Corte Z), exigir sesión autenticada de Supabase
    if (tipo_evento !== "ERROR_P1") {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ ok: false, error: "No autenticado" }, { status: 401 });
      }
    }

    const result = await emitTallerTrackPulse(
      tipo_evento,
      body.nivel_severidad || (tipo_evento === "ERROR_P1" ? "CRITICAL" : "INFO"),
      body.payload || {}
    );

    return NextResponse.json(result, { status: 202 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 202 });
  }
}
