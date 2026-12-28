/**
 * Motor Facturapi V2 Multi-Tenant para TallerTrack (ConfiaTech).
 * Usa fetch nativo (0 dependencias extra) y organiza cada taller como una
 * Organización independiente con prefijo "[TT]" dentro de la cuenta ConfiaTech.
 */

import { getMexicoYearMonth } from "@/lib/dateMx";

const FACTURAPI_BASE = "https://www.facturapi.io/v2";

const SAT_RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function validateSatPreFlight(params: {
  rfc: string;
  regimenFiscal: string;
  usoCfdi: string;
  codigoPostal?: string | null;
  isGlobal?: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (params.isGlobal) return { ok: true };
  const rfc = params.rfc.trim().toUpperCase();
  if (!SAT_RFC_REGEX.test(rfc)) {
    return {
      ok: false,
      error: "RFC inválido. Debe tener 12 caracteres (Persona Moral) o 13 (Persona Física) con formato SAT.",
    };
  }
  const regimen = params.regimenFiscal.trim();
  const uso = params.usoCfdi.trim().toUpperCase();
  if (regimen === "616" && uso !== "S01" && uso !== "CP01") {
    return {
      ok: false,
      error: "El régimen 616 (Sin obligaciones fiscales) solo admite Uso CFDI S01 (Sin efectos fiscales).",
    };
  }
  if (rfc === "XAXX010101000" && uso !== "S01") {
    return {
      ok: false,
      error: "El RFC genérico XAXX010101000 requiere Uso CFDI S01 (Sin efectos fiscales).",
    };
  }
  if (params.codigoPostal && !/^\d{5}$/.test(params.codigoPostal.trim())) {
    return { ok: false, error: "El Código Postal fiscal debe ser de 5 dígitos." };
  }
  return { ok: true };
}

export type CsdAlertLevel =
  | "MISSING"
  | "EXPIRED"
  | "CRITICAL_7D"
  | "WARNING_15D"
  | "WARNING_30D"
  | "OK";

export const SAT_PRODUCT_KEYS = {
  SERVICIO_TALLER: "78181500", // Servicios de mantenimiento y reparación de vehículos
  LLANTAS: "25172504", // Neumáticos / llantas
  REFACCIONES: "25174000", // Partes y accesorios de vehículos
} as const;

export const SAT_REGIMENES_FISCALES = [
  { code: "601", label: "601 — General de Ley Personas Morales" },
  { code: "612", label: "612 — Personas Físicas con Actividades Empresariales" },
  { code: "626", label: "626 — Régimen Simplificado de Confianza (RESICO)" },
  { code: "605", label: "605 — Sueldos y Salarios" },
  { code: "606", label: "606 — Arrendamiento" },
  { code: "616", label: "616 — Sin obligaciones fiscales (Público General)" },
  { code: "621", label: "621 — Incorporación Fiscal" },
  { code: "625", label: "625 — Plataformas Tecnológicas" },
] as const;

export const SAT_USOS_CFDI = [
  { code: "G03", label: "G03 — Gastos en general" },
  { code: "G01", label: "G01 — Adquisición de mercancías" },
  { code: "I03", label: "I03 — Equipo de transporte" },
  { code: "S01", label: "S01 — Sin efectos fiscales" },
] as const;

export function getFacturapiUserKey(): string | null {
  const val = process.env.FACTURAPI_USER_KEY?.trim();
  return val || null;
}

export function computeTaxRate(ivaFrontera: boolean): number {
  return ivaFrontera ? 0.08 : 0.16;
}

export function mapPaymentMethodToSatForm(metodo: string | null | undefined): string {
  const m = String(metodo || "").toLowerCase();
  if (m.includes("efectivo")) return "01";
  if (m.includes("cheque")) return "02";
  if (m.includes("transfer") || m.includes("spei")) return "03";
  if (m.includes("credito") || m.includes("crédito")) return "04";
  if (m.includes("debito") || m.includes("débito") || m.includes("tarjeta") || m.includes("tpv")) {
    return "28";
  }
  return "99";
}

export function inferSatProductKey(descripcion: string, tipo?: string | null): string {
  const text = `${descripcion} ${tipo || ""}`.toLowerCase();
  if (text.includes("llanta") || text.includes("neumat") || /\b\d{3}\/\d{2}\s*r?\d{2}\b/i.test(text)) {
    return SAT_PRODUCT_KEYS.LLANTAS;
  }
  if (text.includes("refaccion") || text.includes("filtro") || text.includes("balata") || text.includes("aceite")) {
    return SAT_PRODUCT_KEYS.REFACCIONES;
  }
  return SAT_PRODUCT_KEYS.SERVICIO_TALLER;
}

export function computeCsdExpiryAlert(
  vigenciaHasta: string | null | undefined,
  csdCargado: boolean,
  now: Date = new Date()
): { level: CsdAlertLevel; daysLeft: number | null } {
  if (!csdCargado) return { level: "MISSING", daysLeft: null };
  if (!vigenciaHasta) return { level: "OK", daysLeft: null };

  const exp = new Date(vigenciaHasta);
  if (Number.isNaN(exp.getTime())) return { level: "OK", daysLeft: null };

  const diffMs = exp.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));

  if (daysLeft <= 0) return { level: "EXPIRED", daysLeft };
  if (daysLeft <= 7) return { level: "CRITICAL_7D", daysLeft };
  if (daysLeft <= 15) return { level: "WARNING_15D", daysLeft };
  if (daysLeft <= 30) return { level: "WARNING_30D", daysLeft };
  return { level: "OK", daysLeft };
}

export function buildCfdiInvoicePayload(params: {
  tipo: "INDIVIDUAL" | "GLOBAL";
  customer: {
    rfc: string;
    razonSocial: string;
    regimenFiscal: string;
    codigoPostal: string;
    email?: string | null;
  };
  usoCfdi: string;
  formaPago: string;
  paymentMethod?: "PUE" | "PPD";
  serie?: string;
  ivaFrontera: boolean;
  items: Array<{
    description: string;
    quantity: number;
    unitPriceWithTax: number;
    discount?: number;
    productKey?: string;
    unitKey?: string;
  }>;
  globalPeriodicity?: "day" | "week" | "fortnight" | "month";
}) {
  const taxRate = computeTaxRate(params.ivaFrontera);
  const isGlobal = params.tipo === "GLOBAL";
  const mxYm = getMexicoYearMonth();
  const paymentMethod = params.paymentMethod || (params.formaPago === "99" ? "PPD" : "PUE");

  return {
    type: "I",
    customer: isGlobal
      ? {
          legal_name: "PUBLICO EN GENERAL",
          tax_id: "XAXX010101000",
          tax_system: "616",
          address: { zip: params.customer.codigoPostal },
        }
      : {
          legal_name: params.customer.razonSocial.trim().toUpperCase(),
          tax_id: params.customer.rfc.trim().toUpperCase(),
          tax_system: params.customer.regimenFiscal.trim(),
          email: params.customer.email?.trim() || undefined,
          address: { zip: params.customer.codigoPostal.trim() },
        },
    use: isGlobal ? "S01" : params.usoCfdi.trim().toUpperCase(),
    payment_form: params.formaPago,
    payment_method: paymentMethod,
    ...(params.serie ? { series: params.serie.trim().toUpperCase() } : {}),
    ...(isGlobal
      ? {
          global: {
            periodicity: params.globalPeriodicity || "month",
            months: mxYm.month,
            year: mxYm.year,
          },
        }
      : {}),
    items: params.items.map((item) => ({
      quantity: Math.max(1, Number(item.quantity) || 1),
      ...(item.discount && item.discount > 0 ? { discount: Number(item.discount.toFixed(2)) } : {}),
      product: {
        description: item.description.slice(0, 1000),
        product_key: item.productKey || inferSatProductKey(item.description),
        unit_key: item.unitKey || "E48",
        price: Number(item.unitPriceWithTax.toFixed(2)),
        tax_included: true,
        taxes: [{ type: "IVA", rate: taxRate }],
      },
    })),
  };
}

function authHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;
}

export async function facturapiRequest<T = Record<string, unknown>>(
  apiKey: string,
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    idempotencyKey?: string;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: authHeader(apiKey),
  };
  let bodyPayload: BodyInit | undefined;
  if (options.body instanceof FormData) {
    bodyPayload = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    bodyPayload = JSON.stringify(options.body);
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  const res = await fetch(`${FACTURAPI_BASE}${path}`, {
    method: options.method || "GET",
    headers,
    body: bodyPayload,
    signal: AbortSignal.timeout(20_000),
  });

  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { message: text };
  }

  if (!res.ok) {
    const msg =
      (json as { message?: string; error?: string })?.message ||
      (json as { error?: string })?.error ||
      `Facturapi HTTP ${res.status}`;
    throw new Error(msg);
  }

  return json as T;
}

export async function ensureFacturapiOrganization(params: {
  userKey: string;
  existingOrgId?: string | null;
  nombreComercial: string;
  razonSocial: string;
  rfc: string;
  regimenFiscal: string;
  codigoPostal: string;
}): Promise<{ orgId: string; testKey: string | null; liveKey: string | null }> {
  let orgId = params.existingOrgId || "";

  if (!orgId) {
    const created = await facturapiRequest<{ id: string }>(params.userKey, "/organizations", {
      method: "POST",
      body: {
        name: `[TT] ${params.nombreComercial.trim()}`,
      },
    });
    orgId = created.id;
  }

  await facturapiRequest(params.userKey, `/organizations/${orgId}/legal`, {
    method: "PUT",
    body: {
      name: params.nombreComercial.trim(),
      legal_name: params.razonSocial.trim().toUpperCase(),
      tax_system: params.regimenFiscal.trim(),
      address: {
        zip: params.codigoPostal.trim(),
      },
    },
  });

  const testKeyRes = await facturapiRequest<{ key?: string }>(
    params.userKey,
    `/organizations/${orgId}/apikeys/test`,
    { method: "GET" }
  ).catch(() => ({ key: undefined }));

  return {
    orgId,
    testKey: typeof testKeyRes === "string" ? testKeyRes : testKeyRes?.key || null,
    liveKey: null,
  };
}
