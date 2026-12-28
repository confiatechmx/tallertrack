export interface PendingServiceCommissionItem {
  servicioRowId: string;
  ordenId: string;
  folio: number;
  descripcion: string;
  montoManoObra: number;
  porcentajeComision: number;
  comisionMxn: number;
}

export interface PendingGarantiaDeductionItem {
  ordenGarantiaId: string;
  folio: number;
  motivo: string;
  descuentoMxn: number;
}

export interface MechanicSettlementCalculation {
  serviciosIncluidos: PendingServiceCommissionItem[];
  garantiasIncluidas: PendingGarantiaDeductionItem[];
  totalManoObra: number;
  totalComisionBruta: number;
  totalDescuentosGarantia: number;
  totalBonosExtra: number;
  totalNetoPagar: number;
  saldoPendienteArrastre: number;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Computes weekly/biweekly settlement for a mechanic or advisor,
 * excluding already-settled services and warranty comebacks,
 * and applying warranty comeback deductions + optional bonus.
 */
export function calculateMechanicSettlement(params: {
  servicios: PendingServiceCommissionItem[];
  garantias: PendingGarantiaDeductionItem[];
  alreadySettledServiceIds?: Set<string>;
  alreadySettledGarantiaOrderIds?: Set<string>;
  bonoExtraMxn?: number;
}): MechanicSettlementCalculation {
  const settledSrv = params.alreadySettledServiceIds || new Set<string>();
  const settledGar = params.alreadySettledGarantiaOrderIds || new Set<string>();

  const serviciosIncluidos = (params.servicios || []).filter(
    (s) => !settledSrv.has(s.servicioRowId) && Number(s.comisionMxn) > 0
  );
  const garantiasIncluidas = (params.garantias || []).filter(
    (g) => !settledGar.has(g.ordenGarantiaId) && Number(g.descuentoMxn) > 0
  );

  const totalManoObra = round2(
    serviciosIncluidos.reduce((acc, s) => acc + Math.max(0, Number(s.montoManoObra) || 0), 0)
  );
  const totalComisionBruta = round2(
    serviciosIncluidos.reduce((acc, s) => acc + Math.max(0, Number(s.comisionMxn) || 0), 0)
  );
  const totalDescuentosGarantia = round2(
    garantiasIncluidas.reduce((acc, g) => acc + Math.max(0, Number(g.descuentoMxn) || 0), 0)
  );
  const totalBonosExtra = round2(Math.max(0, Number(params.bonoExtraMxn) || 0));

  const rawNet = round2(totalComisionBruta - totalDescuentosGarantia + totalBonosExtra);
  const totalNetoPagar = Math.max(0, rawNet);
  const saldoPendienteArrastre = rawNet < 0 ? Math.abs(rawNet) : 0;

  return {
    serviciosIncluidos,
    garantiasIncluidas,
    totalManoObra,
    totalComisionBruta,
    totalDescuentosGarantia,
    totalBonosExtra,
    totalNetoPagar,
    saldoPendienteArrastre,
  };
}

/**
 * Returns the current Monday-to-Sunday ISO date range (YYYY-MM-DD).
 */
export function getDefaultWeeklyPeriod(referenceDate = new Date()): {
  inicio: string;
  fin: string;
} {
  const d = new Date(referenceDate);
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

  return { inicio: fmt(mon), fin: fmt(sun) };
}
