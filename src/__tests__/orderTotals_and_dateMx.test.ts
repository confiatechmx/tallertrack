import { describe, it, expect } from "vitest";
import { calcularTotalesOrden } from "@/lib/orderTotals";
import { getMexicoDateYmd, getMexicoYearMonth, parseDateOnlyLocal, toMexicoDayBoundsIso } from "@/lib/dateMx";

describe("orderTotals — Fuente única de verdad para totales de orden", () => {
  it("multiplica cantidad en servicios y excluye Diferido, Rechazado y cortesía", () => {
    const res = calcularTotalesOrden({
      servicios: [
        { precio_cobrado: 150, cantidad: 4, estatus_aprobacion: "Aprobado" }, // 600
        { precio_cobrado: 300, cantidad: 1, estatus_aprobacion: "Rechazado" }, // excluido
        { precio_cobrado: 200, cantidad: 1, estatus_aprobacion: "Diferido" }, // excluido
        { precio_cobrado: 500, cantidad: 1, es_cortesia: true }, // excluido
      ],
      refacciones: [
        { cantidad: 2, precio_unitario: 450, subtotal: 900, estatus_aprobacion: "Aprobado" }, // 900
        { cantidad: 1, precio_unitario: 1200, subtotal: 1200, estatus_aprobacion: "Rechazado" }, // excluido
      ],
      llantas: [
        { cantidad: 2, precio_unitario: 1500, subtotal: 3000, estatus_aprobacion: "Aprobado" }, // 3000
      ],
      descuentoEfectivo: 100,
    });

    expect(res.serviciosTotal).toBe(600);
    expect(res.refaccionesTotal).toBe(900);
    expect(res.llantasTotal).toBe(3000);
    expect(res.subtotalBruto).toBe(4500);
    expect(res.descuentoEfectivo).toBe(100);
    expect(res.granTotal).toBe(4400);
  });

  it("nunca retorna granTotal negativo si el descuento excede el subtotal", () => {
    const res = calcularTotalesOrden({
      servicios: [{ precio_cobrado: 100, cantidad: 1 }],
      descuentoEfectivo: 500,
    });
    expect(res.granTotal).toBe(0);
  });
});

describe("dateMx — Zona horaria America/Mexico_City (evita salto UTC a las 18:00 MX)", () => {
  it("mantiene el día de México a las 20:30 hora centro (02:30 UTC del día siguiente)", () => {
    // 2026-12-29T02:30:00Z es 2026-12-28 20:30 en America/Mexico_City (UTC-6)
    const lateMxEvening = new Date("2026-12-29T02:30:00.000Z");
    expect(getMexicoDateYmd(lateMxEvening)).toBe("2026-12-28");
    const ym = getMexicoYearMonth(lateMxEvening);
    expect(ym.year).toBe(2026);
    expect(ym.month).toBe("12");
  });

  it("parsea YYYY-MM-DD como medianoche local sin desfase UTC y genera límites con offset -06:00", () => {
    const d = parseDateOnlyLocal("2026-12-28");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(28);

    const bounds = toMexicoDayBoundsIso("2026-12-28");
    expect(bounds.startIso).toBe("2026-12-28T00:00:00-06:00");
    expect(bounds.endIso).toBe("2026-12-28T23:59:59.999-06:00");
  });
});
