import { describe, it, expect } from "vitest";
import {
  calculateMechanicSettlement,
  getDefaultWeeklyPeriod,
} from "@/lib/comisionesEngine";

describe("comisionesEngine", () => {
  it("computes net weekly settlement with warranty comeback deduction and bonus", () => {
    const res = calculateMechanicSettlement({
      servicios: [
        {
          servicioRowId: "srv-1",
          ordenId: "ord-1",
          folio: 101,
          descripcion: "Afinación Mayor",
          montoManoObra: 1200,
          porcentajeComision: 25,
          comisionMxn: 300,
        },
        {
          servicioRowId: "srv-2",
          ordenId: "ord-2",
          folio: 102,
          descripcion: "Cambio Balatas",
          montoManoObra: 800,
          porcentajeComision: 25,
          comisionMxn: 200,
        },
      ],
      garantias: [
        {
          ordenGarantiaId: "gar-1",
          folio: 105,
          motivo: "Fuga por mal apriete",
          descuentoMxn: 150,
        },
      ],
      bonoExtraMxn: 100,
    });

    expect(res.totalManoObra).toBe(2000);
    expect(res.totalComisionBruta).toBe(500);
    expect(res.totalDescuentosGarantia).toBe(150);
    expect(res.totalBonosExtra).toBe(100);
    expect(res.totalNetoPagar).toBe(450);
    expect(res.saldoPendienteArrastre).toBe(0);
  });

  it("prevents double-paying already settled services and warranty deductions", () => {
    const res = calculateMechanicSettlement({
      servicios: [
        {
          servicioRowId: "srv-paid",
          ordenId: "ord-1",
          folio: 101,
          descripcion: "Ya pagado",
          montoManoObra: 1000,
          porcentajeComision: 25,
          comisionMxn: 250,
        },
        {
          servicioRowId: "srv-new",
          ordenId: "ord-2",
          folio: 102,
          descripcion: "Nuevo",
          montoManoObra: 1000,
          porcentajeComision: 25,
          comisionMxn: 250,
        },
      ],
      garantias: [
        {
          ordenGarantiaId: "gar-applied",
          folio: 103,
          motivo: "Ya descontada",
          descuentoMxn: 200,
        },
      ],
      alreadySettledServiceIds: new Set(["srv-paid"]),
      alreadySettledGarantiaOrderIds: new Set(["gar-applied"]),
    });

    expect(res.serviciosIncluidos).toHaveLength(1);
    expect(res.garantiasIncluidas).toHaveLength(0);
    expect(res.totalNetoPagar).toBe(250);
  });

  it("caps net payable at 0 and tracks negative carry-over when deductions exceed gross", () => {
    const res = calculateMechanicSettlement({
      servicios: [
        {
          servicioRowId: "srv-1",
          ordenId: "ord-1",
          folio: 101,
          descripcion: "Servicio menor",
          montoManoObra: 400,
          porcentajeComision: 25,
          comisionMxn: 100,
        },
      ],
      garantias: [
        {
          ordenGarantiaId: "gar-1",
          folio: 102,
          motivo: "Retrabajo mayor",
          descuentoMxn: 250,
        },
      ],
    });

    expect(res.totalNetoPagar).toBe(0);
    expect(res.saldoPendienteArrastre).toBe(150);
  });

  it("returns Monday to Sunday range for getDefaultWeeklyPeriod", () => {
    // 2026-12-28 is a Monday
    const { inicio, fin } = getDefaultWeeklyPeriod(new Date(2026, 11, 30));
    expect(inicio).toBe("2026-12-28");
    expect(fin).toBe("2027-01-03");
  });
});
