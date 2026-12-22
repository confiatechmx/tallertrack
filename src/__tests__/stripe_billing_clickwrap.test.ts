import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  TALLERTRACK_PLANS,
  getPlanAmountMxn,
  getStripe,
  isBillingConfigured,
  computeGraceDeadline,
  classifyPlanTransition,
  resolvePlanFromPrice,
  checkPlanUsageLimits,
  isBillingAdminRole,
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION,
} from "@/lib/stripe";

describe("Stripe Billing MX & Clickwrap SaaS", () => {
  const originalKey = process.env.STRIPE_SECRET_KEY;
  const originalStarterMonthly = process.env.STRIPE_PRICE_STARTER_MONTHLY;
  const originalProAnnual = process.env.STRIPE_PRICE_PRO_ANNUAL;

  beforeEach(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_STARTER_MONTHLY;
    delete process.env.STRIPE_PRICE_PRO_ANNUAL;
  });

  afterEach(() => {
    if (originalKey) process.env.STRIPE_SECRET_KEY = originalKey;
    else delete process.env.STRIPE_SECRET_KEY;

    if (originalStarterMonthly) process.env.STRIPE_PRICE_STARTER_MONTHLY = originalStarterMonthly;
    else delete process.env.STRIPE_PRICE_STARTER_MONTHLY;

    if (originalProAnnual) process.env.STRIPE_PRICE_PRO_ANNUAL = originalProAnnual;
    else delete process.env.STRIPE_PRICE_PRO_ANNUAL;
  });

  it("define los 3 planes oficiales MXN con precios mensuales y anuales (2 meses gratis)", () => {
    expect(TALLERTRACK_PLANS.STARTER.mensualMxn).toBe(1300);
    expect(TALLERTRACK_PLANS.STARTER.anualMxn).toBe(13000);
    expect(TALLERTRACK_PLANS.PRO.mensualMxn).toBe(2300);
    expect(TALLERTRACK_PLANS.PRO.anualMxn).toBe(23000);
    expect(TALLERTRACK_PLANS.ENTERPRISE.mensualMxn).toBe(4500);
    expect(TALLERTRACK_PLANS.ENTERPRISE.anualMxn).toBe(45000);
    expect(getPlanAmountMxn("PRO", "month")).toBe(2300);
    expect(getPlanAmountMxn("PRO", "year")).toBe(23000);
  });

  it("degrada elegantemente cuando STRIPE_SECRET_KEY no esta configurada", () => {
    expect(isBillingConfigured()).toBe(false);
    expect(getStripe()).toBeNull();
  });

  it("calcula el periodo de gracia de 7 dias para dunning", () => {
    const base = new Date("2026-12-01T12:00:00.000Z");
    const deadline = new Date(computeGraceDeadline(base, 7));
    expect(deadline.toISOString()).toBe("2026-12-08T12:00:00.000Z");
  });

  it("clasifica correctamente toda la matriz de transiciones de plan y ciclo", () => {
    expect(classifyPlanTransition("PRO", "month", "PRO", "month")).toBe("NOOP");
    expect(classifyPlanTransition("STARTER", "month", "PRO", "month")).toBe("IMMEDIATE_PRORATE");
    expect(classifyPlanTransition("PRO", "month", "ENTERPRISE", "month")).toBe("IMMEDIATE_PRORATE");
    expect(classifyPlanTransition("STARTER", "month", "STARTER", "year")).toBe("IMMEDIATE_PRORATE");
    expect(classifyPlanTransition("STARTER", "month", "PRO", "year")).toBe("IMMEDIATE_PRORATE");
    expect(classifyPlanTransition("PRO", "month", "STARTER", "month")).toBe("SCHEDULE_PERIOD_END");
    expect(classifyPlanTransition("ENTERPRISE", "year", "PRO", "year")).toBe("SCHEDULE_PERIOD_END");
    expect(classifyPlanTransition("PRO", "year", "PRO", "month")).toBe("SCHEDULE_PERIOD_END");
    expect(classifyPlanTransition("PRO", "year", "ENTERPRISE", "month")).toBe("SCHEDULE_PERIOD_END");
  });

  it("resuelve plan e intervalo real por price.id y con fallback por monto MXN", () => {
    process.env.STRIPE_PRICE_STARTER_MONTHLY = "price_starter_m";
    process.env.STRIPE_PRICE_PRO_ANNUAL = "price_pro_y";

    expect(
      resolvePlanFromPrice({ priceId: "price_starter_m", metadataPlan: "ENTERPRISE" })
    ).toEqual({ plan: "STARTER", interval: "month" });

    expect(resolvePlanFromPrice({ priceId: "price_pro_y" })).toEqual({
      plan: "PRO",
      interval: "year",
    });

    expect(
      resolvePlanFromPrice({ unitAmount: 450000, interval: "month" })
    ).toEqual({ plan: "ENTERPRISE", interval: "month" });
  });

  it("valida limites reales de usuarios y sucursales por plan", () => {
    expect(checkPlanUsageLimits("STARTER", 4, 1).ok).toBe(true);
    expect(checkPlanUsageLimits("STARTER", 5, 1).ok).toBe(false);
    expect(checkPlanUsageLimits("PRO", 12, 2).ok).toBe(false);
    expect(checkPlanUsageLimits("ENTERPRISE", 80, 10).ok).toBe(true);
  });

  it("valida roles autorizados para administrar billing", () => {
    expect(isBillingAdminRole("Admin")).toBe(true);
    expect(isBillingAdminRole("DUEÑO")).toBe(true);
    expect(isBillingAdminRole("SuperAdmin")).toBe(true);
    expect(isBillingAdminRole("Mecanico")).toBe(false);
    expect(isBillingAdminRole("Cajero")).toBe(false);
  });

  it("expone versiones vigentes de Terminos y Aviso de Privacidad", () => {
    expect(CURRENT_TERMS_VERSION).toBe("2026-12-v1");
    expect(CURRENT_PRIVACY_VERSION).toBe("2026-12-v1");
  });
});
