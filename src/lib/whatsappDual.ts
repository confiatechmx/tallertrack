/**
 * Motor WhatsApp Modelo Dual ($0 costo de mensajería para TallerTrack):
 * - Starter: enlace manual `wa.me/` con sanitización MX (+52)
 * - Pro/Enterprise: Meta Cloud API (WABA propio del taller vía Embedded Signup / token propio)
 */

export type WhatsAppMode = "WA_ME_MANUAL" | "META_WABA_CLOUD";

export function sanitizeMxWhatsAppPhone(phone: string): string {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `52${digits}`;
  if (digits.startsWith("521") && digits.length === 13) return `52${digits.slice(3)}`;
  return digits;
}

export function buildWaMeUrl(phone: string, message: string): string | null {
  const clean = sanitizeMxWhatsAppPhone(phone);
  if (!clean) return null;
  const encoded = encodeURIComponent(message.trim());
  return `https://wa.me/${clean}${encoded ? `?text=${encoded}` : ""}`;
}

export async function sendMetaWabaTextMessage(params: {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const to = sanitizeMxWhatsAppPhone(params.toPhone);
  if (!to) {
    return { ok: false, error: "Teléfono destino inválido." };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { body: params.text.trim().slice(0, 4096) },
        }),
        signal: AbortSignal.timeout(8_000),
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        error: json.error?.message || `Meta Graph API HTTP ${res.status}`,
      };
    }

    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error de red con Meta Cloud API",
    };
  }
}

/**
 * Envía una plantilla aprobada por Meta (WABA Template) para recordatorios
 * proactivos fuera de la ventana de 24h de servicio al cliente.
 */
export async function sendMetaWabaTemplateMessage(params: {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  templateName: string;
  languageCode?: string;
  bodyParams?: string[];
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const to = sanitizeMxWhatsAppPhone(params.toPhone);
  if (!to) {
    return { ok: false, error: "Teléfono destino inválido." };
  }
  const templateName = String(params.templateName || "").trim();
  if (!templateName) {
    return { ok: false, error: "Nombre de plantilla WABA requerido." };
  }

  const components =
    params.bodyParams && params.bodyParams.length > 0
      ? [
          {
            type: "body",
            parameters: params.bodyParams.map((p) => ({
              type: "text",
              text: String(p || "").slice(0, 1024),
            })),
          },
        ]
      : undefined;

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name: templateName,
            language: { code: params.languageCode || "es_MX" },
            ...(components ? { components } : {}),
          },
        }),
        signal: AbortSignal.timeout(8_000),
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        error: json.error?.message || `Meta Graph API Template HTTP ${res.status}`,
      };
    }

    return { ok: true, messageId: json.messages?.[0]?.id };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error de red con Meta Cloud API",
    };
  }
}
