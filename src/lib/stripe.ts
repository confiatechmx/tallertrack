import Stripe from "stripe";

export type PlanKey = "STARTER" | "PRO" | "ENTERPRISE";
export type BillingInterval = "month" | "year";
export type SubscriptionStatus =
  | "TRIAL"
  | "ACTIVO"
  | "GRACIA"
  | "SOLO_LECTURA"
  | "SUSPENDIDO"
  | "CANCELADO";

export interface PlanDefinition {
  key: PlanKey;
  nombre: string;
  subtitulo: string;
  mensualMxn: number;
  anualMxn: number;
  setupFeeMxn: number;
  destacado?: boolean;
  features: string[];
  stripePriceMonthlyEnv: string;
  stripePriceAnnualEnv: string;
}

export const TALLERTRACK_PLANS: Record<PlanKey, PlanDefinition> = {
  STARTER: {
    key: "STARTER",
    nombre: "Taller Starter",
    subtitulo: "1 sucursal · Hasta 4 usuarios",
    mensualMxn: 1290,
    anualMxn: 12900,
    setupFeeMxn: 2500,
    features: [
      "Recepción <90s, Kanban y Expediente",
      "POS simple, Caja 1 Fondo y recibos 80mm/Carta",
      "Portal del cliente y WhatsApp wa.me ($0)",
      "Marca propia (logo y color)",
    ],
    stripePriceMonthlyEnv: "STRIPE_PRICE_STARTER_MONTHLY",
    stripePriceAnnualEnv: "STRIPE_PRICE_STARTER_ANNUAL",
  },
  PRO: {
    key: "PRO",
    nombre: "Centro Pro",
    subtitulo: "1 sucursal · Hasta 12 usuarios",
    mensualMxn: 2290,
    anualMxn: 22900,
    setupFeeMxn: 3500,
    destacado: true,
    features: [
      "Todo Starter + Caja Dual F1/F2 y Arqueo Ciego",
      "Inventario llantero (DOT), Buyouts y Matrix Pricing",
      "Comisiones, garantías 1→N y P&L Real",
      "WhatsApp propio (Meta Embedded Signup)",
    ],
    stripePriceMonthlyEnv: "STRIPE_PRICE_PRO_MONTHLY",
    stripePriceAnnualEnv: "STRIPE_PRICE_PRO_ANNUAL",
  },
  ENTERPRISE: {
    key: "ENTERPRISE",
    nombre: "Cadena Enterprise",
    subtitulo: "2 sucursales · Usuarios ilimitados",
    mensualMxn: 4490,
    anualMxn: 44900,
    setupFeeMxn: 7500,
    features: [
      "Todo Centro Pro + Multi-sucursal y traspasos",
      "Dominio propio White-Label (CNAME + SSL)",
      "Portal de flotillas B2B y cuentas por cobrar",
      "Onboarding y soporte prioritario",
    ],
    stripePriceMonthlyEnv: "STRIPE_PRICE_ENTERPRISE_MONTHLY",
    stripePriceAnnualEnv: "STRIPE_PRICE_ENTERPRISE_ANNUAL",
  },
};

export const CURRENT_TERMS_VERSION = "2026-12-v1";
export const CURRENT_PRIVACY_VERSION = "2026-12-v1";

let cachedStripe: Stripe | null = null;

/**
 * Cliente Stripe lazy. Retorna `null` si STRIPE_SECRET_KEY no está configurada,
 * garantizando degradación elegante sin crashear el servidor.
 */
export function getStripe(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || !secretKey.trim()) {
    return null;
  }
  if (!cachedStripe) {
    cachedStripe = new Stripe(secretKey.trim(), {
      typescript: true,
    });
  }
  return cachedStripe;
}

export function getStripePriceId(plan: PlanKey, interval: BillingInterval): string | null {
  const def = TALLERTRACK_PLANS[plan];
  const envKey = interval === "year" ? def.stripePriceAnnualEnv : def.stripePriceMonthlyEnv;
  const val = process.env[envKey];
  return val && val.trim() ? val.trim() : null;
}

export function getPlanAmountMxn(plan: PlanKey, interval: BillingInterval): number {
  const def = TALLERTRACK_PLANS[plan];
  return interval === "year" ? def.anualMxn : def.mensualMxn;
}

export function computeGraceDeadline(from: Date = new Date(), graceDays = 7): string {
  const d = new Date(from.getTime() + graceDays * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

export function isBillingConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}
