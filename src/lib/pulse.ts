/**
 * Sonda server-side @confiatech/pulse para TallerTrack -> N1D+
 * Garantiza 0 dependencias, timeout de 4000ms y cero excepciones hacia el flujo local.
 */

const PULSE_ENDPOINT =
  process.env.N1D_PULSE_ENDPOINT || "https://niundiamas.com/api/telemetria/pulse";

export type TallerPulseSeverity = "INFO" | "WARNING" | "CRITICAL";

export async function emitTallerTrackPulse(
  tipo_evento: string,
  nivel_severidad: TallerPulseSeverity,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const secret = process.env.CONFIATECH_PULSE_SECRET;
    if (secret) {
      headers["x-confiatech-secret"] = secret;
    }

    const res = await fetch(PULSE_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        origen: "TALLERTRACK_APP",
        venture_slug: "tallertrack",
        tipo_evento,
        nivel_severidad,
        payload,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Pulse network failure",
    };
  } finally {
    clearTimeout(timer);
  }
}
