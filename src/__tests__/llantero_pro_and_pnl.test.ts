import { describe, it, expect } from "vitest";
import {
  matchesNormalizedTireQuery,
  parseDotAgeMonths,
  computeTireOuterDiameterMm,
  findEquivalentTires,
} from "@/lib/llanteroPro";
import { computeRealPnl } from "@/lib/pnlEngine";

describe("Inventario Llantero Pro & Tablero P&L Real", () => {
  it("soporta busqueda normalizada de medidas (2055516 -> 205/55 R16)", () => {
    const tire = {
      ancho: 205,
      perfil: 55,
      rin: 16,
      marca: "Michelin",
      modelo_llanta: "Primacy 4",
      ubicacion_rack: "RACK-B2",
    };

    expect(matchesNormalizedTireQuery(tire, "2055516")).toBe(true);
    expect(matchesNormalizedTireQuery(tire, "205/55 R16")).toBe(true);
    expect(matchesNormalizedTireQuery(tire, "205-55-16")).toBe(true);
    expect(matchesNormalizedTireQuery(tire, "rack-b2")).toBe(true);
    expect(matchesNormalizedTireQuery(tire, "2256517")).toBe(false);
  });

  it("calcula antiguedad DOT WWYY y dispara alertas >24m, >36m y >60m", () => {
    const now = new Date(2026, 11, 1); // Dic 2026
    expect(parseDotAgeMonths("4025", now).alert).toBe("OK");
    expect(parseDotAgeMonths("2024", now).alert).toBe("WARNING_24M");
    expect(parseDotAgeMonths("0123", now).alert).toBe("OLD_36M");
    expect(parseDotAgeMonths("0121", now).alert).toBe("EXPIRED_60M");
    expect(parseDotAgeMonths("", now).alert).toBe("UNKNOWN");
  });

  it("calcula equivalencias dentro de ±3% de diametro exterior", () => {
    const baseDiameter = computeTireOuterDiameterMm(205, 55, 16);
    expect(baseDiameter).toBeCloseTo(631.9, 1);

    const catalog = [
      { id: "1", marca: "Michelin", modelo_llanta: "A", ancho: 205, perfil: 55, rin: 16, stock_actual: 4, precio_venta: 2400 },
      { id: "2", marca: "Pirelli", modelo_llanta: "B", ancho: 215, perfil: 55, rin: 16, stock_actual: 4, precio_venta: 2200 },
      { id: "3", marca: "BFGoodrich", modelo_llanta: "C", ancho: 265, perfil: 70, rin: 17, stock_actual: 4, precio_venta: 4200 },
    ];

    const matches = findEquivalentTires({ ancho: 205, perfil: 55, rin: 16 }, catalog, 3);
    expect(matches.map((m) => m.tire.id)).toEqual(["1", "2"]);
    expect(Math.abs(matches[1].diffPct)).toBeLessThanOrEqual(3);
  });

  it("calcula P&L Real sin porcentajes hardcoded", () => {
    const pnl = computeRealPnl({
      ventasManoObra: 10000,
      ventasRefacciones: 15000,
      ventasLlantas: 25000,
      cogsRefacciones: 9500,
      cogsLlantas: 18500,
      comisionesTpv: 850,
      comisionesMecanicos: 2500,
      gastosOperativos: 3200,
    });

    expect(pnl.ventasTotales).toBe(50000);
    expect(pnl.cogsTotal).toBe(28000);
    expect(pnl.utilidadBruta).toBe(22000);
    expect(pnl.margenBrutoPct).toBe(44);
    expect(pnl.utilidadNeta).toBe(15450);
    expect(pnl.margenNetoPct).toBe(30.9);
  });
});
