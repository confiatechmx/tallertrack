import { describe, it, expect } from "vitest";
import {
  evaluateGarantiaPolicy,
  evaluateMaquilaMargin,
  isMaquilaOverdue,
  getNextMaquilaStatus,
} from "@/lib/garantiasMaquilaEngine";

describe("garantiasMaquilaEngine", () => {
  describe("evaluateGarantiaPolicy", () => {
    it("handles FALLA_PIEZA as $0 client, supplier claim, no mechanic penalty", () => {
      const res = evaluateGarantiaPolicy("FALLA_PIEZA", 350);
      expect(res.cobrarAlCliente).toBe(false);
      expect(res.estatusPagoInicial).toBe("Pagado");
      expect(res.reclamarAProveedor).toBe(true);
      expect(res.afectaComisionMecanico).toBe(false);
      expect(res.descuentoComisionSugerido).toBe(0);
    });

    it("handles ERROR_INSTALACION as $0 client with mechanic commission adjustment", () => {
      const res = evaluateGarantiaPolicy("ERROR_INSTALACION", 420);
      expect(res.cobrarAlCliente).toBe(false);
      expect(res.reclamarAProveedor).toBe(false);
      expect(res.afectaComisionMecanico).toBe(true);
      expect(res.descuentoComisionSugerido).toBe(420);
    });

    it("handles NO_PROCEDE as billable order", () => {
      const res = evaluateGarantiaPolicy("NO_PROCEDE", 300);
      expect(res.cobrarAlCliente).toBe(true);
      expect(res.estatusPagoInicial).toBe("Pendiente");
      expect(res.afectaComisionMecanico).toBe(false);
    });
  });

  describe("evaluateMaquilaMargin", () => {
    it("calculates healthy sublet profit", () => {
      const res = evaluateMaquilaMargin(400, 650);
      expect(res.utilidad).toBe(250);
      expect(res.hasLoss).toBe(false);
      expect(res.margenPorcentaje).toBeCloseTo(38.46, 1);
    });

    it("flags loss when client price is below sublet cost", () => {
      const res = evaluateMaquilaMargin(600, 500);
      expect(res.hasLoss).toBe(true);
      expect(res.utilidad).toBe(-100);
    });
  });

  describe("isMaquilaOverdue & getNextMaquilaStatus", () => {
    it("detects overdue active maquila and ignores received ones", () => {
      const past = "2026-12-20T12:00:00Z";
      const now = new Date("2026-12-27T12:00:00Z").getTime();
      expect(isMaquilaOverdue(past, "EN_PROCESO", now)).toBe(true);
      expect(isMaquilaOverdue(past, "RECIBIDO", now)).toBe(false);
    });

    it("progresses maquila statuses sequentially", () => {
      expect(getNextMaquilaStatus("ENVIADO")).toBe("EN_PROCESO");
      expect(getNextMaquilaStatus("EN_PROCESO")).toBe("LISTO_RECOGER");
      expect(getNextMaquilaStatus("LISTO_RECOGER")).toBe("RECIBIDO");
      expect(getNextMaquilaStatus("RECIBIDO")).toBeNull();
    });
  });
});
