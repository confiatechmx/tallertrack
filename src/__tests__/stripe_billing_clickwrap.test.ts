import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  TALLERTRACK_PLANS,
  getPlanAmountMxn,
  getStripe,
  isBillingConfigured,
  computeGraceDeadline,
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION,
} from "@/lib/stripe";

describe("Stripe Billing MX & Clickwrap SaaS", () => {
  const originalKey = process.env.STRIPE_SECRET_KEY;

  beforeEach(() => {
    delete process.env.STRIPE_SECRET_KEY;
  });

  afterEach(() => {
    if (originalKey) {
      process.env.STRIPE_SECRET_KEY = originalKey;
    } else {
      delete process.env.STRIPE_SECRET_KEY;
    }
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

  it("expone versiones vigentes de Terminos y Aviso de Privacidad", () => {
    expect(CURRENT_TERMS_VERSION).toBe("2026-12-v1");
    expect(CURRENT_PRIVACY_VERSION).toBe("2026-12-v1");
  });
});
