export type CausaGarantia = "FALLA_PIEZA" | "ERROR_INSTALACION" | "NO_PROCEDE";
export type MaquilaEstatus =
  | "ENVIADO"
  | "EN_PROCESO"
  | "LISTO_RECOGER"
  | "RECIBIDO"
  | "CANCELADO";

export interface GarantiaPolicyDecision {
  causa: CausaGarantia;
  label: string;
  cobrarAlCliente: boolean;
  estatusPagoInicial: "Pagado" | "Pendiente";
  reclamarAProveedor: boolean;
  afectaComisionMecanico: boolean;
  descuentoComisionSugerido: number;
  guidance: string;
}

export interface MaquilaMarginSummary {
  costoMaquila: number;
  precioCliente: number;
  utilidad: number;
  margenPorcentaje: number;
  hasLoss: boolean;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Evaluates financial, supplier, and mechanic commission rules for a warranty comeback.
 */
export function evaluateGarantiaPolicy(
  causa: CausaGarantia,
  comisionOriginalMxn = 0
): GarantiaPolicyDecision {
  const comision = Math.max(0, round2(comisionOriginalMxn));

  if (causa === "FALLA_PIEZA") {
    return {
      causa,
      label: "Falla de Pieza / Defecto de Fabricante",
      cobrarAlCliente: false,
      estatusPagoInicial: "Pagado",
      reclamarAProveedor: true,
      afectaComisionMecanico: false,
      descuentoComisionSugerido: 0,
      guidance:
        "Orden en $0 para el cliente. Se marca la compra del proveedor EN_RECLAMACION y no se penaliza al mecánico.",
    };
  }

  if (causa === "ERROR_INSTALACION") {
    return {
      causa,
      label: "Error de Instalación / Retrabajo de Mano de Obra",
      cobrarAlCliente: false,
      estatusPagoInicial: "Pagado",
      reclamarAProveedor: false,
      afectaComisionMecanico: true,
      descuentoComisionSugerido: comision,
      guidance:
        "Orden en $0 para el cliente. Queda ligada al mecánico responsable para ajuste en la liquidación semanal de comisiones.",
    };
  }

  return {
    causa: "NO_PROCEDE",
    label: "Garantía No Procede (Mal uso / Daño externo)",
    cobrarAlCliente: true,
    estatusPagoInicial: "Pendiente",
    reclamarAProveedor: false,
    afectaComisionMecanico: false,
    descuentoComisionSugerido: 0,
    guidance:
      "Se abre como orden cotizable y cobrable normal ligada al historial del vehículo.",
  };
}

/**
 * Computes external sublet (torno/rectificadora) profit margin.
 */
export function evaluateMaquilaMargin(
  costoMaquila: number,
  precioCliente: number
): MaquilaMarginSummary {
  const costo = Math.max(0, round2(costoMaquila));
  const precio = Math.max(0, round2(precioCliente));
  const utilidad = round2(precio - costo);
  const margenPorcentaje =
    precio > 0 ? round2((utilidad / precio) * 100) : costo > 0 ? -100 : 0;

  return {
    costoMaquila: costo,
    precioCliente: precio,
    utilidad,
    margenPorcentaje,
    hasLoss: precio < costo,
  };
}

/**
 * Returns true when a sublet piece is still out and past its promised return date.
 */
export function isMaquilaOverdue(
  fechaPromesa?: string | null,
  estatus?: string | null,
  nowMs = Date.now()
): boolean {
  if (!fechaPromesa) return false;
  if (estatus === "RECIBIDO" || estatus === "CANCELADO") return false;
  const target = new Date(fechaPromesa).getTime();
  if (Number.isNaN(target)) return false;
  return nowMs > target;
}

export function getNextMaquilaStatus(current: MaquilaEstatus): MaquilaEstatus | null {
  switch (current) {
    case "ENVIADO":
      return "EN_PROCESO";
    case "EN_PROCESO":
      return "LISTO_RECOGER";
    case "LISTO_RECOGER":
      return "RECIBIDO";
    default:
      return null;
  }
}
