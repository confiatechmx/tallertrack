export interface ShopSuppliesConfig {
  enabled: boolean;
  pct: number;
  maxMxn: number;
  label?: string;
}

export interface ShopSuppliesChargeResult {
  applicable: boolean;
  amount: number;
  capped: boolean;
  label: string;
}

export interface DrumFractionSummary {
  stockActual: number;
  contenidoEnvase: number;
  unidadMedida: string;
  envasesEquivalentes: number;
  porcentajeEnvaseActual: number;
  isLowStock: boolean;
  isBulk: boolean;
}

export interface KitItemLike {
  tipo: "SERVICIO" | "INSUMO" | "REFACCION_LIBRE" | string;
  cantidad: number;
  precio_unitario: number;
  costo_unitario: number;
}

export interface KitTotalsSummary {
  totalVenta: number;
  totalCosto: number;
  utilidadEstimada: number;
  margenPorcentaje: number;
  totalManoObra: number;
  totalRefaccionesInsumos: number;
  itemCount: number;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Calculates configurable Shop Supplies charge based on labor subtotal,
 * respecting enabled flag, percentage, and max MXN cap.
 */
export function calculateShopSuppliesCharge(
  laborSubtotal: number,
  config: ShopSuppliesConfig
): ShopSuppliesChargeResult {
  const label = config.label?.trim() || "Insumos de taller (Shop Supplies)";
  const base = Math.max(0, Number(laborSubtotal) || 0);
  const pct = Math.max(0, Number(config.pct) || 0);
  const maxMxn = Math.max(0, Number(config.maxMxn) || 0);

  if (!config.enabled || base <= 0 || pct <= 0) {
    return { applicable: false, amount: 0, capped: false, label };
  }

  const raw = round2(base * (pct / 100));
  if (maxMxn > 0 && raw > maxMxn) {
    return { applicable: true, amount: round2(maxMxn), capped: true, label };
  }

  return { applicable: true, amount: raw, capped: false, label };
}

/**
 * Computes fractional bulk container/drum metrics (e.g., 200L oil drum dispensed by liter).
 */
export function calculateDrumFractions(
  stockActual: number,
  stockMinimo: number,
  contenidoEnvase: number,
  unidadMedida: string
): DrumFractionSummary {
  const stock = Math.max(0, Number(stockActual) || 0);
  const min = Math.max(0, Number(stockMinimo) || 0);
  const envase = Math.max(0.001, Number(contenidoEnvase) || 1);
  const isBulk = envase > 1 || unidadMedida === "L" || unidadMedida === "ML" || unidadMedida === "KG";
  const envasesEquivalentes = round2(stock / envase);
  const remainder = stock > 0 ? stock % envase : 0;
  const porcentajeEnvaseActual =
    stock <= 0
      ? 0
      : remainder === 0
        ? 100
        : Math.min(100, Math.round((remainder / envase) * 100));

  return {
    stockActual: Math.round(stock * 1000) / 1000,
    contenidoEnvase: envase,
    unidadMedida,
    envasesEquivalentes,
    porcentajeEnvaseActual,
    isLowStock: stock <= min,
    isBulk,
  };
}

/**
 * Computes total sale price, real cost, and gross margin for a Canned Job / Kit de Servicio.
 */
export function calculateKitTotals(
  items: KitItemLike[],
  precioPaqueteSugerido?: number | null
): KitTotalsSummary {
  let totalManoObra = 0;
  let totalRefaccionesInsumos = 0;
  let totalCosto = 0;

  for (const item of items || []) {
    const qty = Math.max(0, Number(item.cantidad) || 0);
    const sale = round2(qty * Math.max(0, Number(item.precio_unitario) || 0));
    const cost = round2(qty * Math.max(0, Number(item.costo_unitario) || 0));

    if (item.tipo === "SERVICIO") {
      totalManoObra += sale;
    } else {
      totalRefaccionesInsumos += sale;
    }
    totalCosto += cost;
  }

  totalManoObra = round2(totalManoObra);
  totalRefaccionesInsumos = round2(totalRefaccionesInsumos);
  totalCosto = round2(totalCosto);

  const sumaPartidas = round2(totalManoObra + totalRefaccionesInsumos);
  const totalVenta =
    precioPaqueteSugerido != null && Number(precioPaqueteSugerido) > 0
      ? round2(Number(precioPaqueteSugerido))
      : sumaPartidas;

  const utilidadEstimada = round2(totalVenta - totalCosto);
  const margenPorcentaje =
    totalVenta > 0 ? round2((utilidadEstimada / totalVenta) * 100) : 0;

  return {
    totalVenta,
    totalCosto,
    utilidadEstimada,
    margenPorcentaje,
    totalManoObra,
    totalRefaccionesInsumos,
    itemCount: (items || []).length,
  };
}

/**
 * Validates a 4 to 6 digit numeric PIN for warehouse dispatch vales.
 */
export function validateWarehousePin(pin: string): boolean {
  return /^\d{4,6}$/.test(String(pin || "").trim());
}

/**
 * Prorates kit item unit prices when `precioPaqueteSugerido` overrides the sum of items,
 * ensuring the sum of inserted order items matches the advertised package price.
 */
export function prorateKitItemPrices<T extends KitItemLike>(
  items: T[],
  precioPaqueteSugerido?: number | null
): Array<T & { precio_unitario_final: number; subtotal_final: number }> {
  const list = items || [];
  const rawTotals = list.map((it) =>
    round2(Math.max(0.01, Number(it.cantidad) || 1) * Math.max(0, Number(it.precio_unitario) || 0))
  );
  const rawSum = round2(rawTotals.reduce((a, b) => a + b, 0));
  const target =
    precioPaqueteSugerido != null && Number(precioPaqueteSugerido) > 0
      ? round2(Number(precioPaqueteSugerido))
      : rawSum;

  if (list.length === 0 || rawSum <= 0 || Math.abs(target - rawSum) < 0.01) {
    return list.map((it, idx) => ({
      ...it,
      precio_unitario_final: round2(Number(it.precio_unitario) || 0),
      subtotal_final: rawTotals[idx] ?? 0,
    }));
  }

  const ratio = target / rawSum;
  let runningSum = 0;

  return list.map((it, idx) => {
    const qty = Math.max(0.01, Number(it.cantidad) || 1);
    const isLast = idx === list.length - 1;
    const sub = isLast
      ? round2(Math.max(0, target - runningSum))
      : round2(rawTotals[idx] * ratio);
    runningSum = round2(runningSum + sub);
    return {
      ...it,
      precio_unitario_final: round2(sub / qty),
      subtotal_final: sub,
    };
  });
}
