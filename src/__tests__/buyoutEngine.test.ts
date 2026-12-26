import { describe, it, expect } from "vitest";
import {
  evaluateBuyoutMargin,
  evaluateOrderBuyoutsMargin,
  calculateBuyoutReturn,
} from "@/lib/buyoutEngine";

describe("buyoutEngine", () => {
  describe("evaluateBuyoutMargin", () => {
    it("marks healthy margin (>= 15%) as saludable", () => {
      const res = evaluateBuyoutMargin(800, 1200, 2);
      expect(res.severity).toBe("saludable");
      expect(res.margenPorcentaje).toBe(50);
      expect(res.utilidadTotal).toBe(800);
    });

    it("detects margin erosion (0% < margin < 15%) as alerta", () => {
      const res = evaluateBuyoutMargin(1000, 1100, 1, 15);
      expect(res.severity).toBe("alerta");
      expect(res.margenPorcentaje).toBe(10);
      expect(res.badgeLabel).toContain("Margen bajo");
    });

    it("detects loss (precio < costo) as critico", () => {
      const res = evaluateBuyoutMargin(1300, 1200, 1);
      expect(res.severity).toBe("critico");
      expect(res.utilidadTotal).toBe(-100);
      expect(res.badgeLabel).toContain("Pérdida");
    });

    it("detects break-even (precio === costo) as critico", () => {
      const res = evaluateBuyoutMargin(500, 500, 2);
      expect(res.severity).toBe("critico");
      expect(res.margenPorcentaje).toBe(0);
      expect(res.badgeLabel).toBe("Sin margen (0%)");
    });
  });

  describe("evaluateOrderBuyoutsMargin", () => {
    it("aggregates order buyouts and ignores cortesia/rechazado items", () => {
      const summary = evaluateOrderBuyoutsMargin([
        { costo_unitario: 1000, precio_unitario: 1400, cantidad: 1 },
        { costo_unitario: 1000, precio_unitario: 1080, cantidad: 1 }, // alerta (8%)
        { costo_unitario: 500, precio_unitario: 0, cantidad: 1, es_cortesia: true }, // ignored
        { costo_unitario: 500, precio_unitario: 400, cantidad: 1, estatus_aprobacion: "RECHAZADO" }, // ignored
      ]);
      expect(summary.totalPartidas).toBe(2);
      expect(summary.partidasSaludables).toBe(1);
      expect(summary.partidasAlerta).toBe(1);
      expect(summary.partidasCriticas).toBe(0);
      expect(summary.hasErosion).toBe(true);
      expect(summary.worstSeverity).toBe("alerta");
      expect(summary.costoTotalBuyouts).toBe(2000);
      expect(summary.ventaTotalBuyouts).toBe(2480);
    });
  });

  describe("calculateBuyoutReturn", () => {
    it("calculates partial return on credit (AJUSTE_CXP)", () => {
      const res = calculateBuyoutReturn({
        cantidadActual: 2,
        cantidadDevuelta: 1,
        costoUnitario: 850,
        precioUnitario: 1200,
        compraMontoCosto: 1700,
        compraSaldoPendiente: 1700,
        fuentePago: "CREDITO_PROVEEDOR",
        resolucion: "AJUSTE_CXP",
      });

      expect(res.isValid).toBe(true);
      expect(res.tipo).toBe("PARCIAL");
      expect(res.cantidadRestante).toBe(1);
      expect(res.montoCostoDevuelto).toBe(850);
      expect(res.montoVentaDescontado).toBe(1200);
      expect(res.nuevoSubtotalOrden).toBe(1200);
      expect(res.nuevoCostoCompra).toBe(850);
      expect(res.nuevoSaldoPendienteCxP).toBe(850);
      expect(res.deltaReduccionDeudaCxP).toBe(850);
      expect(res.nuevoEstatusCompra).toBe("PENDIENTE");
    });

    it("calculates total return with cash refund to Corte Z (REEMBOLSO_EFECTIVO)", () => {
      const res = calculateBuyoutReturn({
        cantidadActual: 1,
        cantidadDevuelta: 1,
        costoUnitario: 600,
        precioUnitario: 900,
        compraMontoCosto: 600,
        compraSaldoPendiente: 0,
        fuentePago: "CAJA_CHICA",
        resolucion: "REEMBOLSO_EFECTIVO",
      });

      expect(res.isValid).toBe(true);
      expect(res.tipo).toBe("TOTAL");
      expect(res.cantidadRestante).toBe(0);
      expect(res.montoReintegroCaja).toBe(600);
      expect(res.nuevoCostoCompra).toBe(0);
      expect(res.nuevoEstatusCompra).toBe("CANCELADO");
    });

    it("calculates partial return with supplier credit note (NOTA_CREDITO)", () => {
      const res = calculateBuyoutReturn({
        cantidadActual: 4,
        cantidadDevuelta: 2,
        costoUnitario: 400,
        precioUnitario: 600,
        compraMontoCosto: 1600,
        compraSaldoPendiente: 0,
        fuentePago: "CAJA_CHICA",
        resolucion: "NOTA_CREDITO",
      });

      expect(res.isValid).toBe(true);
      expect(res.tipo).toBe("PARCIAL");
      expect(res.montoNotaCredito).toBe(800);
      expect(res.nuevoCostoCompra).toBe(800);
      expect(res.nuevoEstatusCompra).toBe("PAGADO");
    });

    it("rejects returning more than available quantity", () => {
      const res = calculateBuyoutReturn({
        cantidadActual: 2,
        cantidadDevuelta: 3,
        costoUnitario: 500,
        precioUnitario: 750,
        resolucion: "AJUSTE_CXP",
      });
      expect(res.isValid).toBe(false);
      expect(res.validationError).toBeTruthy();
    });
  });
});
