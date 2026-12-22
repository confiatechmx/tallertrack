import { describe, it, expect } from "vitest";
import {
  computeTaxRate,
  mapPaymentMethodToSatForm,
  inferSatProductKey,
  computeCsdExpiryAlert,
  buildCfdiInvoicePayload,
  SAT_PRODUCT_KEYS,
} from "@/lib/facturapi";

describe("Motor CFDI 4.0 Facturapi & Bóveda CSD", () => {
  it("calcula IVA 16% general y 8% en Región Fronteriza", () => {
    expect(computeTaxRate(false)).toBe(0.16);
    expect(computeTaxRate(true)).toBe(0.08);
  });

  it("mapea metodos de pago POS a claves SAT oficiales", () => {
    expect(mapPaymentMethodToSatForm("Efectivo")).toBe("01");
    expect(mapPaymentMethodToSatForm("Transferencia SPEI")).toBe("03");
    expect(mapPaymentMethodToSatForm("Tarjeta Crédito")).toBe("04");
    expect(mapPaymentMethodToSatForm("TPV Débito")).toBe("28");
    expect(mapPaymentMethodToSatForm("Otro")).toBe("99");
  });

  it("infiere claves de producto SAT para llantas, refacciones y servicios", () => {
    expect(inferSatProductKey("Llanta Michelin 205/55 R16")).toBe(SAT_PRODUCT_KEYS.LLANTAS);
    expect(inferSatProductKey("Juego de balatas delanteras")).toBe(SAT_PRODUCT_KEYS.REFACCIONES);
    expect(inferSatProductKey("Alineación y balanceo 4 ruedas")).toBe(SAT_PRODUCT_KEYS.SERVICIO_TALLER);
  });

  it("calcula alertas de vigencia CSD a 30, 15, 7 dias y vencido", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(computeCsdExpiryAlert(null, false, now).level).toBe("MISSING");
    expect(computeCsdExpiryAlert("2026-11-30T00:00:00Z", true, now).level).toBe("EXPIRED");
    expect(computeCsdExpiryAlert("2026-12-05T00:00:00Z", true, now).level).toBe("CRITICAL_7D");
    expect(computeCsdExpiryAlert("2026-12-12T00:00:00Z", true, now).level).toBe("WARNING_15D");
    expect(computeCsdExpiryAlert("2026-12-25T00:00:00Z", true, now).level).toBe("WARNING_30D");
    expect(computeCsdExpiryAlert("2027-06-01T00:00:00Z", true, now).level).toBe("OK");
  });

  it("construye payload CFDI 4.0 individual y Factura Global correctamente", () => {
    const individual = buildCfdiInvoicePayload({
      tipo: "INDIVIDUAL",
      customer: {
        rfc: "abc123456789",
        razonSocial: "Taller Demo",
        regimenFiscal: "601",
        codigoPostal: "80000",
      },
      usoCfdi: "g03",
      formaPago: "03",
      serie: "tt",
      ivaFrontera: true,
      items: [{ description: "Llanta 205/55 R16", quantity: 2, unitPriceWithTax: 1800 }],
    });

    expect(individual.customer.tax_id).toBe("ABC123456789");
    expect(individual.use).toBe("G03");
    expect(individual.items[0].product.taxes[0].rate).toBe(0.08);
    expect(individual.items[0].product.product_key).toBe(SAT_PRODUCT_KEYS.LLANTAS);

    const globalInv = buildCfdiInvoicePayload({
      tipo: "GLOBAL",
      customer: {
        rfc: "XAXX010101000",
        razonSocial: "PUBLICO EN GENERAL",
        regimenFiscal: "616",
        codigoPostal: "80000",
      },
      usoCfdi: "S01",
      formaPago: "01",
      ivaFrontera: false,
      items: [{ description: "Nota #104", quantity: 1, unitPriceWithTax: 950 }],
    });

    expect(globalInv.customer.tax_id).toBe("XAXX010101000");
    expect(globalInv.use).toBe("S01");
    expect(globalInv.global?.periodicity).toBe("month");
  });
});
