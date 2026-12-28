import { describe, it, expect } from "vitest";
import { buildCfdiInvoicePayload, validateSatPreFlight } from "@/lib/facturapi";

describe("CFDI 4.0 Pre-Flight SAT y Payload (Oleada 3)", () => {
  it("rechaza combinación inválida 616 + G03 (evita CFDI40161) y acepta 616 + S01", () => {
    const bad = validateSatPreFlight({
      rfc: "XAXX010101000",
      regimenFiscal: "616",
      usoCfdi: "G03",
      codigoPostal: "80170",
    });
    expect(bad.ok).toBe(false);

    const good = validateSatPreFlight({
      rfc: "XAXX010101000",
      regimenFiscal: "616",
      usoCfdi: "S01",
      codigoPostal: "80170",
    });
    expect(good.ok).toBe(true);
  });

  it("asigna PPD automáticamente cuando FormaPago es 99 (evita CFDI40118) e incluye discount en partidas", () => {
    const payload = buildCfdiInvoicePayload({
      tipo: "INDIVIDUAL",
      customer: {
        rfc: "AAA010101AAA",
        razonSocial: "Flotilla Demo SA de CV",
        regimenFiscal: "601",
        codigoPostal: "64000",
      },
      usoCfdi: "G03",
      formaPago: "99",
      ivaFrontera: false,
      items: [
        {
          description: "Afinación mayor",
          quantity: 1,
          unitPriceWithTax: 2500,
          discount: 125,
        },
      ],
    });

    expect(payload.payment_method).toBe("PPD");
    expect(payload.items[0].discount).toBe(125);
  });
});
