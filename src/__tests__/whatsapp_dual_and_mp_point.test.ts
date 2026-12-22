import { describe, it, expect } from "vitest";
import { sanitizeMxWhatsAppPhone, buildWaMeUrl } from "@/lib/whatsappDual";
import { amountMxnToPointCents, MercadoPagoPointAdapter } from "@/lib/paymentTerminal";

describe("WhatsApp Modelo Dual & Terminal POS Mercado Pago Point", () => {
  it("sanitiza teléfonos mexicanos de 10 y 13 dígitos y genera URL wa.me limpia", () => {
    expect(sanitizeMxWhatsAppPhone("667 123 4567")).toBe("526671234567");
    expect(sanitizeMxWhatsAppPhone("+52 1 667-123-4567")).toBe("526671234567");
    expect(sanitizeMxWhatsAppPhone("")).toBe("");

    const url = buildWaMeUrl("6671234567", "Tu auto está listo");
    expect(url).toBe("https://wa.me/526671234567?text=Tu%20auto%20est%C3%A1%20listo");
    expect(buildWaMeUrl("", "Hola")).toBeNull();
  });

  it("convierte montos MXN a centavos para Mercado Pago Point y expone adaptador", () => {
    expect(amountMxnToPointCents(1500)).toBe(150000);
    expect(amountMxnToPointCents(249.5)).toBe(24950);
    expect(MercadoPagoPointAdapter.providerId).toBe("MERCADO_PAGO_POINT");
  });
});
