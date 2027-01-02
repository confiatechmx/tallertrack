import { describe, it, expect } from "vitest";
import {
  evaluateOrderLockState,
  wouldDropTotalBelowPaid,
} from "@/lib/orderLockEngine";

describe("orderLockEngine — 3 niveles de bloqueo financiero de orden", () => {
  it("mantiene OPEN y 100% editable cuando la orden no tiene pagos ni CFDI", () => {
    const state = evaluateOrderLockState({
      estado: "En Rampa",
      estatusPago: "Pendiente",
      totalPagado: 0,
      hasActiveCfdi: false,
    });
    expect(state.level).toBe("OPEN");
    expect(state.canAddItems).toBe(true);
    expect(state.canModifyOrDeleteItems).toBe(true);
    expect(state.canDeferItems).toBe(true);
    expect(state.canToggleCortesia).toBe(true);
    expect(state.canReturnBuyout).toBe(true);
    expect(state.canOpenWarranty).toBe(false);
  });

  it("activa PARTIAL_LOCK cuando existe abono parcial (permite agregar pero bloquea posponer/cortesía)", () => {
    const state = evaluateOrderLockState({
      estado: "En Rampa",
      estatusPago: "Parcial",
      totalPagado: 500,
    });
    expect(state.level).toBe("PARTIAL_LOCK");
    expect(state.canAddItems).toBe(true);
    expect(state.canModifyOrDeleteItems).toBe(false);
    expect(state.canDeferItems).toBe(false);
    expect(state.canToggleCortesia).toBe(false);
    expect(state.canReturnBuyout).toBe(false);
  });

  it("bloquea en LOCKED cuando está Pagado o Entregado y permite Reabrir solo a Admin sin CFDI", () => {
    const adminLocked = evaluateOrderLockState({
      estado: "Listo para Entrega",
      estatusPago: "Pagado",
      totalPagado: 1500,
      isAdmin: true,
    });
    expect(adminLocked.level).toBe("LOCKED");
    expect(adminLocked.canAddItems).toBe(false);
    expect(adminLocked.canDeleteTickets).toBe(false);
    expect(adminLocked.canOpenWarranty).toBe(true);
    expect(adminLocked.canAdminReopen).toBe(true);

    const cajeroLocked = evaluateOrderLockState({
      estado: "Entregado",
      estatusPago: "Pagado",
      totalPagado: 1500,
      isAdmin: false,
    });
    expect(cajeroLocked.canAdminReopen).toBe(false);
  });

  it("bloquea incluso reapertura Admin cuando existe CFDI vigente", () => {
    const cfdiLocked = evaluateOrderLockState({
      estado: "Entregado",
      estatusPago: "Pagado",
      totalPagado: 1500,
      hasActiveCfdi: true,
      isAdmin: true,
      isAdminReopened: true,
    });
    expect(cfdiLocked.level).toBe("LOCKED");
    expect(cfdiLocked.canAdminReopen).toBe(false);
    expect(cfdiLocked.canOpenWarranty).toBe(true);
  });

  it("detecta cuando una reducción dejaría el total debajo de lo ya pagado", () => {
    expect(wouldDropTotalBelowPaid(1000, 400, 700)).toBe(true);
    expect(wouldDropTotalBelowPaid(1000, 200, 700)).toBe(false);
    expect(wouldDropTotalBelowPaid(1000, 1000, 0)).toBe(false);
  });
});
