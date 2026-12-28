import { describe, it, expect } from "vitest";
import {
  calculateShopSuppliesCharge,
  calculateDrumFractions,
  calculateKitTotals,
  validateWarehousePin,
  prorateKitItemPrices,
} from "@/lib/insumosKitsEngine";

describe("insumosKitsEngine", () => {
  describe("calculateShopSuppliesCharge", () => {
    it("returns 0 when disabled", () => {
      const res = calculateShopSuppliesCharge(2000, {
        enabled: false,
        pct: 5,
        maxMxn: 250,
      });
      expect(res.applicable).toBe(false);
      expect(res.amount).toBe(0);
    });

    it("calculates percentage below cap", () => {
      const res = calculateShopSuppliesCharge(1800, {
        enabled: true,
        pct: 5,
        maxMxn: 250,
      });
      expect(res.applicable).toBe(true);
      expect(res.amount).toBe(90);
      expect(res.capped).toBe(false);
    });

    it("enforces maxMxn cap on large labor orders", () => {
      const res = calculateShopSuppliesCharge(10000, {
        enabled: true,
        pct: 5,
        maxMxn: 250,
      });
      expect(res.applicable).toBe(true);
      expect(res.amount).toBe(250);
      expect(res.capped).toBe(true);
    });
  });

  describe("calculateDrumFractions", () => {
    it("computes remaining percentage on a 200L oil drum", () => {
      const res = calculateDrumFractions(150, 20, 200, "L");
      expect(res.isBulk).toBe(true);
      expect(res.envasesEquivalentes).toBe(0.75);
      expect(res.porcentajeEnvaseActual).toBe(75);
      expect(res.isLowStock).toBe(false);
    });

    it("flags low stock when below or equal to minimum", () => {
      const res = calculateDrumFractions(18.5, 20, 200, "L");
      expect(res.isLowStock).toBe(true);
    });
  });

  describe("calculateKitTotals", () => {
    it("sums labor, fractional oil, and filters with real margin", () => {
      const res = calculateKitTotals([
        { tipo: "SERVICIO", cantidad: 1, precio_unitario: 650, costo_unitario: 0 },
        { tipo: "INSUMO", cantidad: 4.5, precio_unitario: 220, costo_unitario: 120 },
        { tipo: "INSUMO", cantidad: 1, precio_unitario: 180, costo_unitario: 95 },
      ]);
      expect(res.totalManoObra).toBe(650);
      expect(res.totalRefaccionesInsumos).toBe(1170);
      expect(res.totalVenta).toBe(1820);
      expect(res.totalCosto).toBe(635);
      expect(res.utilidadEstimada).toBe(1185);
      expect(res.margenPorcentaje).toBeCloseTo(65.11, 1);
    });

    it("honors suggested package price override", () => {
      const res = calculateKitTotals(
        [{ tipo: "SERVICIO", cantidad: 1, precio_unitario: 1000, costo_unitario: 200 }],
        899
      );
      expect(res.totalVenta).toBe(899);
      expect(res.utilidadEstimada).toBe(699);
    });
  });

  describe("validateWarehousePin", () => {
    it("accepts 4 to 6 numeric digits only", () => {
      expect(validateWarehousePin("1234")).toBe(true);
      expect(validateWarehousePin("482910")).toBe(true);
      expect(validateWarehousePin("123")).toBe(false);
      expect(validateWarehousePin("12ab")).toBe(false);
    });
  });

  describe("prorateKitItemPrices", () => {
    it("proportionally adjusts item subtotals to match package override exactly", () => {
      const items = [
        { tipo: "SERVICIO", cantidad: 1, precio_unitario: 1000, costo_unitario: 0 },
        { tipo: "INSUMO", cantidad: 4, precio_unitario: 250, costo_unitario: 120 },
      ];
      const prorated = prorateKitItemPrices(items, 1500);
      const sum = prorated.reduce((a, b) => a + b.subtotal_final, 0);
      expect(sum).toBe(1500);
      expect(prorated[0].subtotal_final).toBe(750);
      expect(prorated[1].subtotal_final).toBe(750);
    });
  });
});
