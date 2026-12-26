export type BuyoutMarginSeverity = "saludable" | "alerta" | "critico";

export interface BuyoutMarginEvaluation {
  costoUnitario: number;
  precioUnitario: number;
  cantidad: number;
  costoTotal: number;
  ventaTotal: number;
  utilidadTotal: number;
  margenPorcentaje: number;
  severity: BuyoutMarginSeverity;
  badgeLabel: string;
  message: string;
}

export interface OrderBuyoutsHealthSummary {
  totalPartidas: number;
  partidasCriticas: number;
  partidasAlerta: number;
  partidasSaludables: number;
  costoTotalBuyouts: number;
  ventaTotalBuyouts: number;
  utilidadTotalBuyouts: number;
  margenPromedioPorcentaje: number;
  hasErosion: boolean;
  worstSeverity: BuyoutMarginSeverity;
}

export type BuyoutReturnResolution =
  | "AJUSTE_CXP"
  | "REEMBOLSO_EFECTIVO"
  | "NOTA_CREDITO";

export interface BuyoutReturnCalculationInput {
  cantidadActual: number;
  cantidadDevuelta: number;
  costoUnitario: number;
  precioUnitario: number;
  compraMontoCosto?: number;
  compraSaldoPendiente?: number;
  fuentePago?: string | null;
  resolucion: BuyoutReturnResolution;
}

export interface BuyoutReturnCalculation {
  isValid: boolean;
  validationError?: string;
  tipo: "PARCIAL" | "TOTAL";
  cantidadDevuelta: number;
  cantidadRestante: number;
  montoCostoDevuelto: number;
  montoVentaDescontado: number;
  nuevoSubtotalOrden: number;
  nuevoCostoCompra: number;
  nuevoSaldoPendienteCxP: number;
  deltaReduccionDeudaCxP: number;
  montoReintegroCaja: number;
  montoNotaCredito: number;
  nuevoEstatusCompra: "CANCELADO" | "PAGADO" | "PENDIENTE" | "PARCIAL";
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Evaluates whether a buyout part has healthy margin, margin erosion (< minHealthyMarginPct),
 * or critical loss (<= 0%).
 */
export function evaluateBuyoutMargin(
  costoUnitario: number,
  precioUnitario: number,
  cantidad = 1,
  minHealthyMarginPct = 15
): BuyoutMarginEvaluation {
  const costo = Math.max(0, Number(costoUnitario) || 0);
  const precio = Math.max(0, Number(precioUnitario) || 0);
  const qty = Math.max(0, Number(cantidad) || 0);

  const costoTotal = round2(costo * qty);
  const ventaTotal = round2(precio * qty);
  const utilidadTotal = round2(ventaTotal - costoTotal);

  let margenPorcentaje = 0;
  if (costo > 0) {
    margenPorcentaje = round2(((precio - costo) / costo) * 100);
  } else if (precio > 0) {
    margenPorcentaje = 100;
  }

  let severity: BuyoutMarginSeverity = "saludable";
  let badgeLabel = `Margen ${margenPorcentaje.toFixed(0)}%`;
  let message = `Margen saludable (+$${utilidadTotal.toLocaleString("es-MX")} MXN).`;

  if (costo > 0 && precio <= costo) {
    severity = "critico";
    badgeLabel =
      precio < costo
        ? `Pérdida ${margenPorcentaje.toFixed(0)}%`
        : "Sin margen (0%)";
    message =
      precio < costo
        ? `El costo real ($${costoTotal.toLocaleString("es-MX")}) supera al precio cobrado ($${ventaTotal.toLocaleString("es-MX")}). Estás perdiendo $${Math.abs(utilidadTotal).toLocaleString("es-MX")} MXN.`
        : "El precio de venta es igual al costo de refaccionaria (0% de utilidad).";
  } else if (costo > 0 && margenPorcentaje < minHealthyMarginPct) {
    severity = "alerta";
    badgeLabel = `Margen bajo ${margenPorcentaje.toFixed(0)}%`;
    message = `Erosión de margen: utilidad de ${margenPorcentaje.toFixed(1)}% (por debajo del umbral recomendado de ${minHealthyMarginPct}%).`;
  }

  return {
    costoUnitario: round2(costo),
    precioUnitario: round2(precio),
    cantidad: qty,
    costoTotal,
    ventaTotal,
    utilidadTotal,
    margenPorcentaje,
    severity,
    badgeLabel,
    message,
  };
}

/**
 * Evaluates all buyout/refaccion items of a work order and returns an order-level summary.
 */
export function evaluateOrderBuyoutsMargin(
  parts: Array<{
    costo_unitario?: number | null;
    precio_unitario?: number | null;
    cantidad?: number | null;
    es_cortesia?: boolean | null;
    estatus_aprobacion?: string | null;
  }>,
  minHealthyMarginPct = 15
): OrderBuyoutsHealthSummary {
  const activas = (parts || []).filter(
    (p) => !p.es_cortesia && p.estatus_aprobacion !== "RECHAZADO" && Number(p.cantidad || 0) > 0
  );

  let partidasCriticas = 0;
  let partidasAlerta = 0;
  let partidasSaludables = 0;
  let costoTotalBuyouts = 0;
  let ventaTotalBuyouts = 0;

  for (const part of activas) {
    const evalItem = evaluateBuyoutMargin(
      Number(part.costo_unitario || 0),
      Number(part.precio_unitario || 0),
      Number(part.cantidad || 1),
      minHealthyMarginPct
    );
    costoTotalBuyouts += evalItem.costoTotal;
    ventaTotalBuyouts += evalItem.ventaTotal;
    if (evalItem.severity === "critico") partidasCriticas += 1;
    else if (evalItem.severity === "alerta") partidasAlerta += 1;
    else partidasSaludables += 1;
  }

  costoTotalBuyouts = round2(costoTotalBuyouts);
  ventaTotalBuyouts = round2(ventaTotalBuyouts);
  const utilidadTotalBuyouts = round2(ventaTotalBuyouts - costoTotalBuyouts);
  const margenPromedioPorcentaje =
    costoTotalBuyouts > 0
      ? round2(((ventaTotalBuyouts - costoTotalBuyouts) / costoTotalBuyouts) * 100)
      : ventaTotalBuyouts > 0
        ? 100
        : 0;

  const worstSeverity: BuyoutMarginSeverity =
    partidasCriticas > 0
      ? "critico"
      : partidasAlerta > 0
        ? "alerta"
        : "saludable";

  return {
    totalPartidas: activas.length,
    partidasCriticas,
    partidasAlerta,
    partidasSaludables,
    costoTotalBuyouts,
    ventaTotalBuyouts,
    utilidadTotalBuyouts,
    margenPromedioPorcentaje,
    hasErosion: partidasCriticas > 0 || partidasAlerta > 0,
    worstSeverity,
  };
}

/**
 * Calculates exact accounting adjustments for a partial or total supplier buyout return
 * across the Work Order, Accounts Payable (CxP), Petty Cash (Caja Chica), or Supplier Credit Note.
 */
export function calculateBuyoutReturn(
  input: BuyoutReturnCalculationInput
): BuyoutReturnCalculation {
  const cantidadActual = Math.max(0, Number(input.cantidadActual) || 0);
  const cantidadDevuelta = Number(input.cantidadDevuelta) || 0;
  const costoUnitario = Math.max(0, Number(input.costoUnitario) || 0);
  const precioUnitario = Math.max(0, Number(input.precioUnitario) || 0);

  if (cantidadActual <= 0) {
    return {
      isValid: false,
      validationError: "La partida no tiene cantidad disponible para devolver.",
      tipo: "TOTAL",
      cantidadDevuelta: 0,
      cantidadRestante: 0,
      montoCostoDevuelto: 0,
      montoVentaDescontado: 0,
      nuevoSubtotalOrden: 0,
      nuevoCostoCompra: 0,
      nuevoSaldoPendienteCxP: 0,
      deltaReduccionDeudaCxP: 0,
      montoReintegroCaja: 0,
      montoNotaCredito: 0,
      nuevoEstatusCompra: "PENDIENTE",
    };
  }

  if (cantidadDevuelta <= 0 || cantidadDevuelta > cantidadActual) {
    return {
      isValid: false,
      validationError: `La cantidad a devolver debe ser entre 1 y ${cantidadActual}.`,
      tipo: "PARCIAL",
      cantidadDevuelta: 0,
      cantidadRestante: cantidadActual,
      montoCostoDevuelto: 0,
      montoVentaDescontado: 0,
      nuevoSubtotalOrden: round2(cantidadActual * precioUnitario),
      nuevoCostoCompra: round2(input.compraMontoCosto ?? cantidadActual * costoUnitario),
      nuevoSaldoPendienteCxP: round2(input.compraSaldoPendiente ?? 0),
      deltaReduccionDeudaCxP: 0,
      montoReintegroCaja: 0,
      montoNotaCredito: 0,
      nuevoEstatusCompra: "PENDIENTE",
    };
  }

  const cantidadRestante = round2(cantidadActual - cantidadDevuelta);
  const tipo: "PARCIAL" | "TOTAL" = cantidadRestante <= 0 ? "TOTAL" : "PARCIAL";
  const montoCostoDevuelto = round2(cantidadDevuelta * costoUnitario);
  const montoVentaDescontado = round2(cantidadDevuelta * precioUnitario);
  const nuevoSubtotalOrden = round2(cantidadRestante * precioUnitario);

  const compraCostoOriginal = round2(
    input.compraMontoCosto !== undefined
      ? input.compraMontoCosto
      : cantidadActual * costoUnitario
  );
  const compraSaldoOriginal = round2(input.compraSaldoPendiente ?? 0);
  const nuevoCostoCompra = round2(Math.max(0, compraCostoOriginal - montoCostoDevuelto));

  let nuevoSaldoPendienteCxP = compraSaldoOriginal;
  let deltaReduccionDeudaCxP = 0;
  let montoReintegroCaja = 0;
  let montoNotaCredito = 0;

  if (input.resolucion === "AJUSTE_CXP") {
    deltaReduccionDeudaCxP = round2(Math.min(compraSaldoOriginal, montoCostoDevuelto));
    nuevoSaldoPendienteCxP = round2(Math.max(0, compraSaldoOriginal - deltaReduccionDeudaCxP));
  } else if (input.resolucion === "REEMBOLSO_EFECTIVO") {
    montoReintegroCaja = montoCostoDevuelto;
    // If it had pending CxP somehow, keep it untouched unless it was cash
  } else if (input.resolucion === "NOTA_CREDITO") {
    montoNotaCredito = montoCostoDevuelto;
    if (compraSaldoOriginal > 0) {
      deltaReduccionDeudaCxP = round2(Math.min(compraSaldoOriginal, montoCostoDevuelto));
      nuevoSaldoPendienteCxP = round2(Math.max(0, compraSaldoOriginal - deltaReduccionDeudaCxP));
    }
  }

  let nuevoEstatusCompra: "CANCELADO" | "PAGADO" | "PENDIENTE" | "PARCIAL" = "PENDIENTE";
  if (nuevoCostoCompra <= 0) {
    nuevoEstatusCompra = "CANCELADO";
  } else if (nuevoSaldoPendienteCxP <= 0) {
    nuevoEstatusCompra = "PAGADO";
  } else if (nuevoSaldoPendienteCxP < nuevoCostoCompra) {
    nuevoEstatusCompra = "PARCIAL";
  } else {
    nuevoEstatusCompra = "PENDIENTE";
  }

  return {
    isValid: true,
    tipo,
    cantidadDevuelta,
    cantidadRestante,
    montoCostoDevuelto,
    montoVentaDescontado,
    nuevoSubtotalOrden,
    nuevoCostoCompra,
    nuevoSaldoPendienteCxP,
    deltaReduccionDeudaCxP,
    montoReintegroCaja,
    montoNotaCredito,
    nuevoEstatusCompra,
  };
}
