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

export type PlanTransitionType = "NOOP" | "IMMEDIATE_PRORATE" | "SCHEDULE_PERIOD_END";

export interface PlanDefinition {
  key: PlanKey;
  nombre: string;
  subtitulo: string;
  mensualMxn: number;
  anualMxn: number;
  setupFeeMxn: number;
  tierOrder: number;
  /** null = ilimitado */
  maxUsers: number | null;
  /** null = ilimitado */
  maxBranches: number | null;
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
    mensualMxn: 1300,
    anualMxn: 13000,
    setupFeeMxn: 2500,
    tierOrder: 1,
    maxUsers: 4,
    maxBranches: 1,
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
    mensualMxn: 2300,
    anualMxn: 23000,
    setupFeeMxn: 3500,
    tierOrder: 2,
    maxUsers: 12,
    maxBranches: 1,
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
    subtitulo: "Multi-sucursal · Usuarios ilimitados",
    mensualMxn: 4500,
    anualMxn: 45000,
    setupFeeMxn: 7500,
    tierOrder: 3,
    maxUsers: null,
    maxBranches: null,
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
      timeout: 15_000,
      maxNetworkRetries: 1,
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

export function isBillingAdminRole(rol: string | null | undefined): boolean {
  const rolUpper = String(rol || "").toUpperCase();
  return (
    rolUpper === "ADMIN" ||
    rolUpper === "ADMINISTRADOR" ||
    rolUpper === "DUENO" ||
    rolUpper === "DUEÑO" ||
    rolUpper === "OWNER" ||
    rolUpper === "SUPERADMIN"
  );
}

/**
 * Clasifica la transición entre plan/intervalo actual y destino:
 * - NOOP: mismo plan e intervalo
 * - SCHEDULE_PERIOD_END: downgrade de plan O paso de anual → mensual (al fin del periodo pagado)
 * - IMMEDIATE_PRORATE: upgrade de plan (mismo intervalo) O paso de mensual → anual (prorrateado hoy)
 */
export function classifyPlanTransition(
  currentPlan: PlanKey,
  currentInterval: BillingInterval,
  targetPlan: PlanKey,
  targetInterval: BillingInterval
): PlanTransitionType {
  if (currentPlan === targetPlan && currentInterval === targetInterval) {
    return "NOOP";
  }

  // Anual → Mensual siempre se programa al final del año ya pagado
  if (currentInterval === "year" && targetInterval === "month") {
    return "SCHEDULE_PERIOD_END";
  }

  const currentTier = TALLERTRACK_PLANS[currentPlan].tierOrder;
  const targetTier = TALLERTRACK_PLANS[targetPlan].tierOrder;

  // Downgrade de plan siempre se programa al final del periodo ya pagado
  if (targetTier < currentTier) {
    return "SCHEDULE_PERIOD_END";
  }

  // Upgrades de plan o Mensual → Anual (mismo plan o upgrade) cobran prorrateo inmediato
  return "IMMEDIATE_PRORATE";
}

/**
 * Resuelve el PlanKey e intervalo reales a partir del price.id configurado en Stripe,
 * con fallback por monto en centavos o metadata para cambios hechos desde Portal/API.
 */
export function resolvePlanFromPrice(params: {
  priceId?: string | null;
  unitAmount?: number | null;
  interval?: string | null;
  metadataPlan?: string | null;
}): { plan?: PlanKey; interval?: BillingInterval } {
  const { priceId, unitAmount, interval, metadataPlan } = params;

  if (priceId) {
    for (const key of Object.keys(TALLERTRACK_PLANS) as PlanKey[]) {
      const monthly = getStripePriceId(key, "month");
      if (monthly && monthly === priceId) {
        return { plan: key, interval: "month" };
      }
      const annual = getStripePriceId(key, "year");
      if (annual && annual === priceId) {
        return { plan: key, interval: "year" };
      }
    }
  }

  const normalizedInterval: BillingInterval | undefined =
    interval === "year" ? "year" : interval === "month" ? "month" : undefined;

  if (typeof unitAmount === "number" && unitAmount > 0) {
    const mxn = unitAmount / 100;
    for (const key of Object.keys(TALLERTRACK_PLANS) as PlanKey[]) {
      const def = TALLERTRACK_PLANS[key];
      if (mxn === def.mensualMxn && (!normalizedInterval || normalizedInterval === "month")) {
        return { plan: key, interval: "month" };
      }
      if (mxn === def.anualMxn && (!normalizedInterval || normalizedInterval === "year")) {
        return { plan: key, interval: "year" };
      }
    }
  }

  const metaUpper = String(metadataPlan || "").toUpperCase();
  const planFromMeta: PlanKey | undefined =
    metaUpper === "STARTER" || metaUpper === "PRO" || metaUpper === "ENTERPRISE"
      ? metaUpper
      : undefined;

  return { plan: planFromMeta, interval: normalizedInterval };
}

export function checkPlanUsageLimits(
  plan: PlanKey,
  activeUsers: number,
  activeBranches: number
): { ok: boolean; reasons: string[] } {
  const def = TALLERTRACK_PLANS[plan];
  const reasons: string[] = [];

  if (def.maxUsers !== null && activeUsers > def.maxUsers) {
    reasons.push(
      `Tienes ${activeUsers} usuarios activos y ${def.nombre} permite hasta ${def.maxUsers}.`
    );
  }
  if (def.maxBranches !== null && activeBranches > def.maxBranches) {
    reasons.push(
      `Tienes ${activeBranches} sucursales activas y ${def.nombre} permite hasta ${def.maxBranches}.`
    );
  }

  return { ok: reasons.length === 0, reasons };
}

export const TRUSTED_BILLING_RETURN_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://www.tallertrack.com";

export function resolveSafeBillingOrigin(rawOrigin: string | null): string {
  if (!rawOrigin) return TRUSTED_BILLING_RETURN_ORIGIN;
  try {
    const parsed = new URL(rawOrigin);
    const host = parsed.hostname.toLowerCase();
    const vercelHost = process.env.VERCEL_URL?.trim().toLowerCase();
    const isAllowedPreview =
      (process.env.NODE_ENV !== "production" && host.endsWith(".vercel.app")) ||
      (vercelHost && host === vercelHost);
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "tallertrack.com" ||
      host.endsWith(".tallertrack.com") ||
      isAllowedPreview
    ) {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return TRUSTED_BILLING_RETURN_ORIGIN;
}
