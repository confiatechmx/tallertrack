/**
 * Abstracción PaymentTerminalProvider para Terminales POS físicas en México.
 * Adaptador #1: Mercado Pago Point (Etapa 3A).
 * Preparado para Clip / Getnet / BBVA en Etapa 4 sin modificar Caja POS.
 */

export type TerminalProviderId = "MERCADO_PAGO_POINT";

export interface TerminalDevice {
  id: string;
  name: string;
  operatingMode: string;
  posId?: number | null;
  storeId?: string | null;
}

export interface TerminalPaymentIntentRequest {
  deviceId: string;
  amountMxn: number;
  ordenId: string;
  folio: string;
  description: string;
}

export interface TerminalPaymentIntentResponse {
  ok: boolean;
  intentId?: string;
  status?: string;
  paymentId?: string | null;
  error?: string;
}

export interface PaymentTerminalProvider {
  readonly providerId: TerminalProviderId;
  listDevices(accessToken: string): Promise<{ ok: boolean; devices: TerminalDevice[]; error?: string }>;
  createPaymentIntent(
    accessToken: string,
    req: TerminalPaymentIntentRequest
  ): Promise<TerminalPaymentIntentResponse>;
  getPaymentIntentStatus(
    accessToken: string,
    intentId: string
  ): Promise<TerminalPaymentIntentResponse>;
  cancelPaymentIntent(
    accessToken: string,
    deviceId: string,
    intentId: string
  ): Promise<{ ok: boolean; error?: string }>;
}

const MP_API_BASE = "https://api.mercadopago.com";

export function amountMxnToPointCents(amountMxn: number): number {
  return Math.max(100, Math.round(Number(amountMxn || 0) * 100));
}

export const MercadoPagoPointAdapter: PaymentTerminalProvider = {
  providerId: "MERCADO_PAGO_POINT",

  async listDevices(accessToken: string) {
    try {
      const res = await fetch(`${MP_API_BASE}/point/integration-api/devices`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as {
        devices?: Array<{
          id: string;
          operating_mode?: string;
          pos_id?: number;
          store_id?: string;
        }>;
        message?: string;
      };

      if (!res.ok) {
        return {
          ok: false,
          devices: [],
          error: json.message || `Mercado Pago HTTP ${res.status}`,
        };
      }

      const devices: TerminalDevice[] = (json.devices || []).map((d) => ({
        id: d.id,
        name: `Point ${d.id.slice(-8)}`,
        operatingMode: d.operating_mode || "PDV",
        posId: d.pos_id ?? null,
        storeId: d.store_id ?? null,
      }));

      return { ok: true, devices };
    } catch (err: unknown) {
      return {
        ok: false,
        devices: [],
        error: err instanceof Error ? err.message : "Error de red con Mercado Pago",
      };
    }
  },

  async createPaymentIntent(accessToken: string, req: TerminalPaymentIntentRequest) {
    try {
      const amountCents = amountMxnToPointCents(req.amountMxn);
      const res = await fetch(
        `${MP_API_BASE}/point/integration-api/devices/${encodeURIComponent(req.deviceId)}/payment-intents`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: amountCents,
            description: req.description.slice(0, 120),
            additional_info: {
              external_reference: `TT-${req.ordenId}-${req.folio}`,
              print_on_terminal: true,
            },
          }),
          signal: AbortSignal.timeout(10_000),
        }
      );

      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        state?: string;
        message?: string;
      };

      if (!res.ok || !json.id) {
        return {
          ok: false,
          error: json.message || `Mercado Pago Point HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        intentId: json.id,
        status: json.state || "OPEN",
      };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "No se pudo enviar el cobro a la terminal.",
      };
    }
  },

  async getPaymentIntentStatus(accessToken: string, intentId: string) {
    try {
      const res = await fetch(
        `${MP_API_BASE}/point/integration-api/payment-intents/${encodeURIComponent(intentId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10_000),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        id?: string;
        state?: string;
        payment?: { id?: string | number };
        message?: string;
      };

      if (!res.ok) {
        return { ok: false, error: json.message || `Mercado Pago HTTP ${res.status}` };
      }

      return {
        ok: true,
        intentId: json.id || intentId,
        status: json.state || "UNKNOWN",
        paymentId: json.payment?.id ? String(json.payment.id) : null,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Error consultando estado de la terminal.",
      };
    }
  },

  async cancelPaymentIntent(accessToken: string, deviceId: string, intentId: string) {
    try {
      const res = await fetch(
        `${MP_API_BASE}/point/integration-api/devices/${encodeURIComponent(deviceId)}/payment-intents/${encodeURIComponent(intentId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: `Mercado Pago HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Error cancelando cobro en terminal.",
      };
    }
  },
};
