import { describe, it, expect } from "vitest";
import { computeCxcAging, computeCxpAlerts } from "@/lib/cxcCxpEngine";

describe("cxcCxpEngine", () => {
  const now = new Date("2026-12-28T12:00:00Z").getTime();

  describe("computeCxcAging", () => {
    it("classifies aging buckets and flags fleet credit limit overruns", () => {
      const res = computeCxcAging(
        [
          {
            ordenId: "o1",
            folio: 101,
            clienteId: "c1",
            clienteNombre: "Flotilla Express",
            vehiculoLabel: "NP300 2023",
            fechaIngreso: "2026-12-23T12:00:00Z", // 5d old, 15d credit => VIGENTE
            saldoPendiente: 6000,
            diasCreditoCliente: 15,
            limiteCreditoCliente: 10000,
            creditoHabilitado: true,
          },
          {
            ordenId: "o2",
            folio: 95,
            clienteId: "c1",
            clienteNombre: "Flotilla Express",
            vehiculoLabel: "Urvan 2022",
            fechaIngreso: "2026-11-20T12:00:00Z", // 38d old, 15d credit => +23d overdue => VENCIDO_MAS_15
            saldoPendiente: 5500,
            diasCreditoCliente: 15,
            limiteCreditoCliente: 10000,
            creditoHabilitado: true,
          },
        ],
        now
      );

      expect(res.totalPorCobrar).toBe(11500);
      expect(res.totalVigente).toBe(6000);
      expect(res.totalVencidoMas15).toBe(5500);
      expect(res.totalVencido).toBe(5500);
      expect(res.clientes).toHaveLength(1);
      expect(res.clientes[0].excedeLimite).toBe(true);
      expect(res.clientes[0].utilizacionPct).toBe(115);
    });
  });

  describe("computeCxpAlerts", () => {
    it("identifies overdue and soon-due supplier invoices sorted by urgency", () => {
      const res = computeCxpAlerts(
        [
          {
            id: "p1",
            proveedorId: "prov1",
            proveedorNombre: "AutoZone",
            folioTicket: "AZ-100",
            descripcion: "Amortiguadores",
            montoSaldoPendiente: 2400,
            fechaCompra: "2026-12-01",
            fechaLimitePago: "2026-12-24", // 4d overdue
          },
          {
            id: "p2",
            proveedorId: "prov2",
            proveedorNombre: "Llantera Mayorista",
            folioTicket: "LM-202",
            descripcion: "4 Llantas 205/55R16",
            montoSaldoPendiente: 4800,
            fechaCompra: "2026-12-15",
            fechaLimitePago: "2026-12-31", // 3d remaining => POR_VENCER
          },
          {
            id: "p3",
            proveedorId: "prov2",
            proveedorNombre: "Llantera Mayorista",
            folioTicket: "LM-205",
            descripcion: "Stock enero",
            montoSaldoPendiente: 3000,
            fechaCompra: "2026-12-27",
            fechaLimitePago: "2027-01-25", // > 5d => VIGENTE (not urgent)
          },
        ],
        now,
        5
      );

      expect(res.totalDeudaCxP).toBe(10200);
      expect(res.countVencidas).toBe(1);
      expect(res.montoVencido).toBe(2400);
      expect(res.countPorVencer).toBe(1);
      expect(res.montoPorVencer).toBe(4800);
      expect(res.alertasUrgentes).toHaveLength(2);
      expect(res.alertasUrgentes[0].severity).toBe("VENCIDA");
    });
  });
});
