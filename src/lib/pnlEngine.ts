/**
 * Motor P&L Real del Taller (Utilidad Neta sin porcentajes hardcoded):
 * Ventas - COGS Real - Comisiones TPV/MSI - Comisiones Mecánicos - Gastos Operativos = Utilidad Neta
 */

export interface PnlInput {
  ventasManoObra: number;
  ventasRefacciones: number;
  ventasLlantas: number;
  cogsRefacciones: number;
  cogsLlantas: number;
  comisionesTpv: number;
  comisionesMecanicos: number;
  gastosOperativos: number;
}

export interface PnlCategoryBreakdown {
  categoria: "Mano de Obra" | "Refacciones" | "Llantas";
  ventas: number;
  cogs: number;
  utilidadBruta: number;
  margenPct: number;
}

export interface RealPnlResult {
  ventasTotales: number;
  cogsTotal: number;
  utilidadBruta: number;
  margenBrutoPct: number;
  comisionesTpv: number;
  comisionesMecanicos: number;
  gastosOperativos: number;
  totalEgresosOperativos: number;
  utilidadNeta: number;
  margenNetoPct: number;
  categorias: PnlCategoryBreakdown[];
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function safePct(numerator: number, denominator: number): number {
  if (!denominator || denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export function computeRealPnl(input: PnlInput): RealPnlResult {
  const ventasManoObra = Math.max(0, Number(input.ventasManoObra) || 0);
  const ventasRefacciones = Math.max(0, Number(input.ventasRefacciones) || 0);
  const ventasLlantas = Math.max(0, Number(input.ventasLlantas) || 0);

  const cogsRefacciones = Math.max(0, Number(input.cogsRefacciones) || 0);
  const cogsLlantas = Math.max(0, Number(input.cogsLlantas) || 0);

  const comisionesTpv = Math.max(0, Number(input.comisionesTpv) || 0);
  const comisionesMecanicos = Math.max(0, Number(input.comisionesMecanicos) || 0);
  const gastosOperativos = Math.max(0, Number(input.gastosOperativos) || 0);

  const ventasTotales = round2(ventasManoObra + ventasRefacciones + ventasLlantas);
  const cogsTotal = round2(cogsRefacciones + cogsLlantas);
  const utilidadBruta = round2(ventasTotales - cogsTotal);
  const margenBrutoPct = safePct(utilidadBruta, ventasTotales);

  const totalEgresosOperativos = round2(comisionesTpv + comisionesMecanicos + gastosOperativos);
  const utilidadNeta = round2(utilidadBruta - totalEgresosOperativos);
  const margenNetoPct = safePct(utilidadNeta, ventasTotales);

  const categorias: PnlCategoryBreakdown[] = [
    {
      categoria: "Mano de Obra",
      ventas: round2(ventasManoObra),
      cogs: 0,
      utilidadBruta: round2(ventasManoObra),
      margenPct: safePct(ventasManoObra, ventasManoObra),
    },
    {
      categoria: "Refacciones",
      ventas: round2(ventasRefacciones),
      cogs: round2(cogsRefacciones),
      utilidadBruta: round2(ventasRefacciones - cogsRefacciones),
      margenPct: safePct(ventasRefacciones - cogsRefacciones, ventasRefacciones),
    },
    {
      categoria: "Llantas",
      ventas: round2(ventasLlantas),
      cogs: round2(cogsLlantas),
      utilidadBruta: round2(ventasLlantas - cogsLlantas),
      margenPct: safePct(ventasLlantas - cogsLlantas, ventasLlantas),
    },
  ];

  return {
    ventasTotales,
    cogsTotal,
    utilidadBruta,
    margenBrutoPct,
    comisionesTpv,
    comisionesMecanicos,
    gastosOperativos,
    totalEgresosOperativos,
    utilidadNeta,
    margenNetoPct,
    categorias,
  };
}
